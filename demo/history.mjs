// Six mois d'activité inventée, pour que la démo ressemble à une journée de travail.
export async function seedHistory(db) {
  await db.exec(`
    select setseed(0.42);
    insert into auth.users (id, email, password) values
      ('d0000000-0000-4000-8000-000000000006', 'agent-est@demo.test', 'demo1234'),
      ('d0000000-0000-4000-8000-000000000007', 'agent-bobo@demo.test', 'demo1234');
    insert into public.profiles (id, full_name, role, station_id) values
      ('d0000000-0000-4000-8000-000000000006', 'Agent Est (fictif)', 'agent', 'a0000000-0000-4000-8000-000000000002'),
      ('d0000000-0000-4000-8000-000000000007', 'Agent Bobo (fictif)', 'agent', 'a0000000-0000-4000-8000-000000000003');
    insert into public.agent_days (agent_id, station_id, status, opened_at, open_lat, open_lng, open_accuracy_m, open_distance_m, closed_at, close_distance_m) values
      ('d0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', 'open', now() - interval '1 minute', 12.3801, -1.4901, 12, 18, null, null),
      ('d0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000003', 'pending', now() - interval '1 minute', 11.1905, -4.2979, 25, 1490, null, null),
      ('d0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', 'closed', now() - interval '25 hours', 12.3801, -1.4901, 9, 22, now() - interval '15 hours', 30),
      ('d0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000003', 'closed', now() - interval '26 hours', 11.1772, -4.2980, 8, 14, now() - interval '16 hours', 20);
    insert into public.orders (reference, schedule_id, station_id, travel_date, passenger_name, phone, price, service_fee, company_commission, status, created_at, paid_at, confirmed_at, delivered_at, ticket_number, pickup_code, refund_reason, refund_reference)
      select 'KT-' || upper(substr(md5(x.id::text || x.g || x.n), 1, 8)), x.id, x.station_id, (x.t at time zone 'UTC')::date,
        (array['Awa Ouédraogo','Issa Sawadogo','Mariam Traoré','Adama Kaboré','Fatou Zongo','Salif Compaoré','Aminata Ilboudo'])[1 + floor(random() * 7)::int],
        '70' || lpad(floor(random() * 1000000)::text, 6, '0'), x.price, 250, 250,
        case when x.r < 0.04 then 'refunded' else 'delivered' end, x.t - interval '20 minutes', x.t - interval '15 minutes',
        case when x.r >= 0.04 then x.t end, case when x.r >= 0.04 then x.t + interval '1 minute' end,
        case when x.r >= 0.04 then 'T' || lpad(floor(random() * 100000)::text, 5, '0') end, case when x.r >= 0.04 then '4827' end,
        case when x.r < 0.04 then 'Car complet' end, case when x.r < 0.04 then 'DEMO-' || x.g end
      from (select sc.id, sc.station_id, sc.price, g, n, random() r,
          case when g = 0 then now() - random() * interval '10 minutes' else date_trunc('day', now()) - g * interval '1 day' + interval '6 hours' + random() * interval '14 hours' end t
        from generate_series(0, 179) g cross join generate_series(1, 2) n cross join public.schedules sc
        where (hashtext(sc.id::text || '-' || g || '-' || n) & 1023) / 1024.0 < (0.14 + 0.24 * (180 - g) / 180.0) * case when extract(dow from now() - g * interval '1 day') in (5, 6, 0) then 1.45 else 0.85 end) x;
    -- Ce qui attend une décision aujourd'hui.
    with last as (select id, row_number() over (order by confirmed_at desc) k from public.orders where station_id = 'a0000000-0000-4000-8000-000000000002' and status = 'delivered')
      update public.orders o set
        status = case when k <= 2 then 'paid' when k = 3 then 'refund_due' else 'confirmed' end,
        paid_at = case when k <= 2 then now() - k * interval '16 minutes' else paid_at end,
        confirmed_at = case when k > 3 then confirmed_at end, delivered_at = null,
        ticket_number = case when k > 3 then ticket_number end, pickup_code = case when k > 3 then pickup_code end,
        pickup_attempts = case when k = 4 then 5 else 0 end, refund_reason = case when k = 3 then 'Car complet' end,
        ticket_photo_path = case when k > 3 then 'demo/ticket.jpg' end
      from last where last.id = o.id and k <= 5;
    update public.orders o set agent_day_id = d.id from public.agent_days d
      where d.station_id = o.station_id and o.confirmed_at between d.opened_at and coalesce(d.closed_at, now());
    insert into storage.objects (bucket_id, name) values ('preuves', 'demo/ticket.jpg');
    -- Du travail pour « Agent Démo », dont la gare est encore fermée.
    insert into public.orders (reference, schedule_id, station_id, travel_date, passenger_name, phone, price, service_fee, company_commission, status, paid_at, confirmed_at, ticket_number, seat, pickup_code)
      select v.ref, sc.id, sc.station_id, public.local_now()::date + 1, v.name, v.phone, sc.price, 250, 250, v.status, now() - interval '3 minutes',
        case when v.status = 'confirmed' then now() end, v.ticket, v.seat, case when v.status = 'confirmed' then '482731' end
      from (values ('KT-DEMO0001', '07:00', 'Awa Ouédraogo', '70000011', 'paid', null, null), ('KT-DEMO0002', '07:00', 'Issa Sawadogo', '70000012', 'paid', null, null),
        ('KT-DEMO0003', '10:00', 'Mariam Traoré', '70000013', 'paid', null, null), ('KT-DEMO0004', '07:00', 'Salif Compaoré', '70000014', 'confirmed', 'T80412', '14')) v(ref, t, name, phone, status, ticket, seat)
      join public.schedules sc on sc.station_id = 'a0000000-0000-4000-8000-000000000001' and sc.destination = 'Bobo-Dioulasso' and sc.departure_time = v.t::time;
    insert into public.audit_log (at, actor, action, target, details)
      select x.at, ('d0000000-0000-4000-8000-00000000000' || case right(o.station_id::text, 1) when '1' then '1' when '2' then '6' else '7' end)::uuid,
        x.action, o.id, case when x.action = 'ticket_achete' then jsonb_build_object('ticket', o.ticket_number) else '{}' end
      from public.orders o cross join lateral (values (o.confirmed_at, 'ticket_achete'), (o.delivered_at, 'ticket_remis')) x(at, action)
      where x.at > now() - interval '75 days' order by x.at;
  `);
}
