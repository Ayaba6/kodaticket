-- Journée de l'agent : la position suffit. Plus de selfie, de fonds de caisse ni de comptage.
-- Les anciennes colonnes restent, vides pour les nouvelles journées : aucune donnée n'est effacée.
begin;

alter table public.agent_days alter column selfie_path drop not null, alter column opening_cash drop not null;

drop function public.open_day(float8, float8, float8, integer, text);
create function public.open_day(p_lat float8, p_lng float8, p_accuracy float8) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.profiles; st public.stations; dist int; v_status text; v_id uuid;
begin
  p := public.require_role('agent');
  if p_lat is null or p_lng is null or p_accuracy is null then raise exception 'Position GPS requise'; end if;
  if exists (select 1 from public.agent_days where agent_id = p.id and status in ('pending', 'open')) then
    raise exception 'Une journée est déjà ouverte';
  end if;
  select * into st from public.stations where id = p.station_id;
  dist := public.distance_m(p_lat, p_lng, st.lat, st.lng);
  -- Loin de la gare ou position trop imprécise : le superviseur décide.
  v_status := case when dist <= st.radius_m and p_accuracy <= 200 then 'open' else 'pending' end;
  insert into public.agent_days (agent_id, station_id, status, open_lat, open_lng, open_accuracy_m, open_distance_m)
  values (p.id, st.id, v_status, p_lat, p_lng, round(p_accuracy)::int, dist) returning id into v_id;
  perform public.log_action('ouverture', v_id, jsonb_build_object('distance_m', dist, 'precision_m', round(p_accuracy), 'statut', v_status));
  return v_status;
end $$;

drop function public.close_day(float8, float8, integer);
create function public.close_day(p_lat float8, p_lng float8) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.agent_days; st public.stations; dist int; v_tickets int;
begin
  d := public.require_open_day();
  if p_lat is null or p_lng is null then raise exception 'Position GPS requise'; end if;
  select * into st from public.stations where id = d.station_id;
  dist := public.distance_m(p_lat, p_lng, st.lat, st.lng);
  select count(*) into v_tickets from public.orders where agent_day_id = d.id;
  update public.agent_days set status = 'closed', closed_at = now(), close_distance_m = dist where id = d.id;
  perform public.log_action('fermeture', d.id, jsonb_build_object('tickets', v_tickets, 'depense', public.day_spent(d.id), 'distance_m', dist));
end $$;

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
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'schedule_id', o.schedule_id, 'reference', o.reference, 'status', o.status,
        'name', o.passenger_name, 'phone', o.phone, 'to', sc.destination, 'date', o.travel_date,
        'time', to_char(sc.departure_time, 'HH24:MI'), 'price', o.price, 'paid_at', o.paid_at, 'delivered_at', o.delivered_at,
        'ticket_number', o.ticket_number, 'seat', o.seat, 'locked', o.pickup_attempts >= 5)
        order by o.travel_date, sc.departure_time, o.paid_at), '[]')
      from public.orders o join public.schedules sc on sc.id = o.schedule_id
      where o.station_id = p.station_id and ((o.status in ('paid', 'confirmed') and o.travel_date >= public.local_now()::date - 1)
        or (o.status = 'delivered' and o.delivered_at >= d.opened_at))) else '[]'::jsonb end);
end $$;

create or replace function public.supervisor_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_role('supervisor', 'admin');
  return jsonb_build_object(
    'days', (select coalesce(jsonb_agg(x order by x->>'opened_at' desc), '[]') from (
      select jsonb_build_object('id', d.id, 'agent', p.full_name, 'station', st.name, 'city', st.city, 'status', d.status,
        'opened_at', d.opened_at, 'closed_at', d.closed_at, 'distance_m', d.open_distance_m,
        'accuracy_m', d.open_accuracy_m, 'radius_m', st.radius_m, 'lat', d.open_lat, 'lng', d.open_lng,
        'close_distance_m', d.close_distance_m, 'spent', public.day_spent(d.id),
        'tickets', (select count(*) from public.orders o where o.agent_day_id = d.id)) as x
      from public.agent_days d join public.profiles p on p.id = d.agent_id join public.stations st on st.id = d.station_id
      where d.opened_at > now() - interval '3 days' or d.status in ('pending', 'open')) q),
    'orders', (select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]') from (
      select jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status, 'name', o.passenger_name,
        'phone', o.phone, 'from', st.city, 'to', sc.destination, 'company', c.name, 'date', o.travel_date,
        'time', to_char(sc.departure_time, 'HH24:MI'), 'total', o.price + o.service_fee, 'created_at', o.created_at,
        'ticket_number', o.ticket_number, 'photo_path', o.ticket_photo_path, 'reason', o.refund_reason,
        'far', coalesce(o.confirm_distance_m > st.radius_m, false), 'locked', o.pickup_attempts >= 5,
        'late', o.status = 'paid' and o.paid_at < now() - interval '15 minutes'
          and (o.travel_date = public.local_now()::date or public.station_is_open(o.station_id))) as x
      from public.orders o join public.schedules sc on sc.id = o.schedule_id
        join public.stations st on st.id = o.station_id join public.companies c on c.id = st.company_id
      where o.paid_at is not null and (o.status in ('paid', 'refund_due') or o.paid_at > now() - interval '7 days')
      order by o.created_at desc limit 200) q),
    'today', (select jsonb_build_object('tickets', count(*), 'collected', coalesce(sum(o.price + o.service_fee), 0),
        'margin', coalesce(sum(o.service_fee + o.company_commission), 0))
      from public.orders o where o.status in ('confirmed', 'delivered')
        and (o.confirmed_at at time zone 'Africa/Ouagadougou')::date = public.local_now()::date));
end $$;

create index orders_agent_day on public.orders (agent_day_id) where agent_day_id is not null;

-- Supabase ouvre toute nouvelle fonction à tous par défaut : on referme.
revoke execute on function public.open_day(float8, float8, float8), public.close_day(float8, float8) from public, anon, authenticated;
grant execute on function public.open_day(float8, float8, float8), public.close_day(float8, float8) to authenticated;

commit;
