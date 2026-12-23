-- « Retrouver mon ticket » : le voyageur donne son numéro et la référence de sa commande.
begin;

-- Essais ratés, pour bloquer les devinettes. Fermée à tous : seule la fonction y écrit.
create table public.lookup_failures (
  phone text not null,
  at timestamptz not null default now()
);
create index lookup_failures_phone on public.lookup_failures (phone, at);
alter table public.lookup_failures enable row level security;
revoke all on public.lookup_failures from public, anon, authenticated;

-- Renvoie {ok:false} au lieu d'une erreur : une erreur annulerait le compteur d'essais.
create function public.find_order(p_phone text, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_phone text; v_ref text; v_token uuid;
begin
  v_phone := regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^(00)?226([0-9]{8})$', '\2');
  if v_phone !~ '^[0-9]{8}$' then return jsonb_build_object('ok', false, 'message', 'Numéro de téléphone invalide (8 chiffres)'); end if;
  -- Le voyageur peut oublier « KT- » ou taper la lettre O à la place du zéro.
  v_ref := translate(regexp_replace(regexp_replace(upper(coalesce(p_reference, '')), '[^A-Z0-9]', '', 'g'), '^KT', ''), 'OIL', '011');
  if length(v_ref) <> 8 then return jsonb_build_object('ok', false, 'message', 'Référence incomplète. Exemple : KT-1A2B3C4D'); end if;
  perform pg_advisory_xact_lock(hashtext('lookup' || v_phone));
  if (select count(*) from public.lookup_failures where phone = v_phone and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'message', 'Trop d''essais pour ce numéro. Réessayez dans une heure.');
  end if;
  select token into v_token from public.orders
    where phone = v_phone and translate(substr(upper(reference), 4), 'OIL', '011') = v_ref;
  if v_token is null then
    delete from public.lookup_failures where at < now() - interval '1 day';
    insert into public.lookup_failures (phone) values (v_phone);
    return jsonb_build_object('ok', false, 'message', 'Aucune commande avec ce numéro et cette référence');
  end if;
  return jsonb_build_object('ok', true, 'token', v_token);
end $$;
create index orders_phone on public.orders (phone);

-- La référence ouvre maintenant la commande et son code : l'agent, qui voit déjà le numéro, ne la reçoit plus.
create or replace function public.agent_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; d public.agent_days;
begin
  p := public.require_role('agent');
  select * into d from public.agent_days where agent_id = p.id order by opened_at desc limit 1;
  return jsonb_build_object(
    'day', case when d.id is not null then jsonb_build_object('status', d.status, 'opened_at', d.opened_at, 'closed_at', d.closed_at,
      'distance_m', d.open_distance_m, 'accuracy_m', d.open_accuracy_m, 'spent', public.day_spent(d.id),
      'tickets', (select count(*) from public.orders o where o.agent_day_id = d.id)) end,
    'orders', case when d.status = 'open' then (
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'schedule_id', o.schedule_id, 'status', o.status,
        'name', o.passenger_name, 'phone', o.phone, 'to', sc.destination, 'date', o.travel_date,
        'time', to_char(sc.departure_time, 'HH24:MI'), 'price', o.price, 'paid_at', o.paid_at, 'delivered_at', o.delivered_at,
        'ticket_number', o.ticket_number, 'seat', o.seat, 'locked', o.pickup_attempts >= 5)
        order by o.travel_date, sc.departure_time, o.paid_at), '[]')
      from public.orders o join public.schedules sc on sc.id = o.schedule_id
      where o.station_id = p.station_id and ((o.status in ('paid', 'confirmed') and o.travel_date >= public.local_now()::date - 1)
        or (o.status = 'delivered' and o.delivered_at >= d.opened_at))) else '[]'::jsonb end);
end $$;

create or replace function public.agent_history(p_month date, p_kind text default null, p_search text default '', p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; v_from timestamptz; v_to timestamptz; v_rows jsonb;
begin
  p := public.require_role('agent');
  if p_month is null then raise exception 'Mois requis'; end if;
  v_from := date_trunc('month', p_month::timestamp) at time zone 'Africa/Ouagadougou';
  v_to := (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'Africa/Ouagadougou';
  select coalesce(jsonb_agg(x order by (x->>'id')::bigint desc), '[]') into v_rows from (
    select jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'name', o.passenger_name,
      'price', o.price, 'ticket_number', o.ticket_number, 'seat', o.seat, 'status', o.status, 'to', sc.destination,
      'time', to_char(sc.departure_time, 'HH24:MI'), 'date', coalesce(o.travel_date::text, l.details->>'date')) as x
    from public.audit_log l left join public.orders o on o.id = l.target
      join public.schedules sc on sc.id = coalesce(o.schedule_id, l.target)
    where l.actor = p.id and l.at >= v_from and l.at < v_to and l.action in ('ticket_achete', 'ticket_remis', 'car_complet')
      and (p_kind is null or l.action = p_kind) and (p_before is null or l.id < p_before)
      and strpos(public.flat(concat_ws(' ', o.passenger_name, o.ticket_number, sc.destination)), public.flat(trim(p_search))) > 0
    order by l.id desc limit 51) q;
  return jsonb_build_object(
    'rows', case when jsonb_array_length(v_rows) > 50 then v_rows - 50 else v_rows end, 'more', jsonb_array_length(v_rows) > 50,
    'since', (select min(at) from public.audit_log where actor = p.id),
    'delivered', (select count(*) from public.audit_log where actor = p.id and action = 'ticket_remis' and at >= v_from and at < v_to),
    -- Achats par jour : ce que l'agent a payé au guichet.
    'days', (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'tickets', n, 'spent', s) order by d desc), '[]') from (
      select (l.at at time zone 'Africa/Ouagadougou')::date d, count(*) n, sum(o.price) s
      from public.audit_log l join public.orders o on o.id = l.target
      where l.actor = p.id and l.action = 'ticket_achete' and l.at >= v_from and l.at < v_to group by 1) t));
end $$;

-- Supabase ouvre toute nouvelle fonction à tous par défaut : on referme, puis on ouvre ce qui est public.
revoke execute on function public.find_order(text, text) from public, anon, authenticated;
grant execute on function public.find_order(text, text) to anon, authenticated;

commit;
