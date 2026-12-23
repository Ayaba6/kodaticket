-- Tableau de bord du super administrateur : évolution, compagnies, trajets, gares et journal.
-- Lecture seule : aucune donnée existante n'est modifiée.
begin;

create index orders_confirmed_at on public.orders (confirmed_at) where confirmed_at is not null;

-- Un ticket compte le jour où l'agent l'a acheté, comme dans le suivi du jour.
create function public.admin_overview(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_today date := public.local_now()::date; v_first date; v jsonb;
begin
  perform public.require_role('admin');
  if p_days is null or p_days not in (7, 30, 90) then raise exception 'Période non disponible'; end if;
  v_first := v_today - (p_days - 1);
  with sold as (
    select (o.confirmed_at at time zone 'Africa/Ouagadougou')::date as d, o.station_id, o.schedule_id,
      o.price + o.service_fee as collected, o.service_fee + o.company_commission as margin
    from public.orders o
    where o.status in ('confirmed', 'delivered')
      and o.confirmed_at >= (v_first - p_days)::timestamp at time zone 'Africa/Ouagadougou'
  ), cur as (select * from sold where d between v_first and v_today)
  select jsonb_build_object(
    'series', (select jsonb_agg(jsonb_build_object('date', g.d::date, 'tickets', t.n, 'collected', t.collected, 'margin', t.margin) order by g.d)
      from generate_series(v_first::timestamp, v_today::timestamp, interval '1 day') g(d)
      cross join lateral (select count(*) n, coalesce(sum(c.collected), 0) collected, coalesce(sum(c.margin), 0) margin
        from cur c where c.d = g.d::date) t),
    'previous', (select jsonb_build_object('tickets', count(*), 'collected', coalesce(sum(s.collected), 0), 'margin', coalesce(sum(s.margin), 0))
      from sold s where s.d < v_first),
    'companies', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'tickets', x.n, 'collected', x.collected, 'margin', x.margin) order by x.n desc, x.name), '[]')
      from (select co.id, co.name, count(c.d) n, coalesce(sum(c.collected), 0) collected, coalesce(sum(c.margin), 0) margin
        from public.companies co left join public.stations st on st.company_id = co.id left join cur c on c.station_id = st.id
        group by co.id, co.name) x),
    'routes', (select coalesce(jsonb_agg(jsonb_build_object('from', x.city, 'to', x.destination, 'tickets', x.n) order by x.n desc, x.city, x.destination), '[]')
      from (select st.city, sc.destination, count(*) n from cur c join public.schedules sc on sc.id = c.schedule_id
        join public.stations st on st.id = c.station_id group by st.city, sc.destination order by n desc, 1, 2 limit 5) x),
    'service', (select jsonb_build_object('paid', count(*), 'refunds', count(*) filter (where o.status in ('refund_due', 'refunded')))
      from public.orders o where o.paid_at >= v_first::timestamp at time zone 'Africa/Ouagadougou'),
    'stations', (select coalesce(jsonb_agg(jsonb_build_object('id', st.id, 'city', st.city, 'name', st.name, 'company', co.name,
        'open', public.station_is_open(st.id), 'agents', (select count(*) from public.profiles p where p.station_id = st.id and p.role = 'agent' and p.active),
        'tickets', (select count(*) from cur c where c.station_id = st.id and c.d = v_today),
        'waiting', (select count(*) from public.orders o where o.station_id = st.id and o.status = 'paid')) order by st.city, co.name, st.name), '[]')
      from public.stations st join public.companies co on co.id = st.company_id where st.active and co.active)
  ) into v;
  return v;
end $$;

create function public.admin_journal() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role('admin');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'details', l.details,
      'actor', a.full_name, 'target', coalesce(o.reference, sc_st.city || ' – ' || sc.destination || ' ' || to_char(sc.departure_time, 'HH24:MI'),
        c.name, st.city || ', ' || st.name, p.full_name, dp.full_name)) order by l.id desc), '[]')
    from (select * from public.audit_log order by id desc limit 200) l
      left join public.profiles a on a.id = l.actor
      left join public.orders o on o.id = l.target
      left join public.schedules sc on sc.id = l.target left join public.stations sc_st on sc_st.id = sc.station_id
      left join public.companies c on c.id = l.target
      left join public.stations st on st.id = l.target
      left join public.profiles p on p.id = l.target
      left join public.agent_days d on d.id = l.target left join public.profiles dp on dp.id = d.agent_id);
end $$;

-- Supabase ouvre toute nouvelle fonction à tous par défaut : on referme.
revoke execute on function public.admin_overview(integer), public.admin_journal() from public, anon, authenticated;
grant execute on function public.admin_overview(integer), public.admin_journal() to authenticated;

commit;
