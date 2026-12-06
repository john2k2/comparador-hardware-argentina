-- Bajas de precio: «típico» con el último precio de cada tienda arrastrado (06/12/2026).
--
-- price_history guarda una fila sólo cuando cambia el precio de una oferta. catalog_price_drops tomaba
-- el mínimo de cada día con las filas de ese día: los días en que sólo cambiaba una tienda cara, el
-- «mínimo» era ese precio caro. Ejemplo (/ofertas, 06/12): Ryzen 7 9700X en SCP a $ 504.395 se mostraba
-- -35 % contra un típico de $ 770.790; el 03/12 figuraba $ 984.570 aunque Mexx estaba a $ 614.369.
-- Con el arrastre, típico $ 624.762 y baja de 19 %, que es lo que muestra el mercado ese día.
--
-- Cambios:
--   1. Mínimo diario = mínimo entre tiendas del último precio conocido de cada una, arrastrado hasta
--      7 días (una oferta que no cambió sigue valiendo; más de 7 días sin noticias no cuenta).
--   2. Al menos 2 tiendas con oferta fresca (24 h) y con stock: con una sola, el «típico» sale de un
--      precio viejo de la misma tienda (repuestos de servidor y outlets daban 60-76 %).
--   3. Fuera outlet, usado y reacondicionado.
--   4. TEMPORAL: fuera las fichas cuyo nombre lleva variante (OEM, tray, box, sin/con cooler). El nombre
--      guardado de la ficha decide qué ofertas pasan la prueba exacta; si cambia de miembro, cambia el
--      mínimo y aparece una «baja» que es otra variante (el 9700X de SCP). Sacar esta regla cuando entre
--      el nombre canónico de CPU con clave por variante (PR de Scrapers).
-- Medido en producción (solo lectura, 06/12): 216 bajas hasta 50 % (el tope que aplica TS) contra 91
-- antes, menos 5 de fichas con variante en el nombre; la regla 2 deja afuera 410 de una sola tienda. Misma firma y mismos permisos (CREATE OR REPLACE).
-- Revertir: recrear la definición de 20261201030000.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create or replace function public.catalog_price_drops(p_min_drop numeric default 0.05, p_min_days integer default 5, p_limit integer default 120)
returns table(product_id text, lowest numeric, typical numeric, min30 numeric, days integer, drop_pct numeric)
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public'
set statement_timeout to '8s'
as $function$
begin
  if p_min_drop is null or p_min_drop <= 0 or p_min_drop >= 0.9 or p_min_days is null or p_min_days not between 3 and 30
    or p_limit is null or p_limit not between 1 and 300 then
    raise exception 'PRICE_DROPS_INVALID_REQUEST';
  end if;
  return query
  with cur as (
    select s.product_id, (s.comparable_stats->>'lowest')::numeric as lowest
    from public.catalog_price_summaries s
    where s.comparable_latest_observed_at >= now() - interval '24 hours'
      and s.comparable_stats is not null and now() < s.comparable_valid_until
  ), stores_today as (
    select pp.product_id, count(distinct pp.store_id) as n
    from public.product_prices pp join cur c on c.product_id = pp.product_id
    where pp.stock in ('in-stock','low-stock') and pp.last_updated > now() - interval '24 hours' and pp.price > 0
    group by 1
  ), store_day as (
    select h.product_id, h.store_id, date_trunc('day', h.recorded_at) as d,
      (array_agg(h.price order by h.recorded_at desc))[1] as price,
      (array_agg(h.stock order by h.recorded_at desc))[1] as stock
    from public.price_history h join cur c on c.product_id = h.product_id
    where h.recorded_at >= now() - interval '37 days' and h.recorded_at < now() - interval '1 day'
    group by 1, 2, 3
  ), calendar as (
    select generate_series(date_trunc('day', now() - interval '30 days'), date_trunc('day', now() - interval '2 days'), interval '1 day') as d
  ), carried as (
    select distinct on (sd.product_id, sd.store_id, cal.d) sd.product_id, cal.d, sd.price, sd.stock
    from calendar cal join store_day sd on sd.d between cal.d - interval '7 days' and cal.d
    order by sd.product_id, sd.store_id, cal.d, sd.d desc
  ), daily as (
    select carried.product_id, carried.d, min(carried.price) as p
    from carried where carried.stock in ('in-stock','low-stock') and carried.price > 0
    group by 1, 2
  ), ref as (
    select daily.product_id, (percentile_cont(0.5) within group (order by daily.p))::numeric as median,
      min(daily.p) as min30, count(*)::integer as days
    from daily group by daily.product_id having count(*) >= p_min_days
  ), drops as (
    select c.product_id, c.lowest, round(r.median) as typical, r.min30, r.days,
      round(1 - c.lowest / r.median, 4) as drop_pct,
      coalesce(p.canonical_product_key, p.id) as identity
    from cur c join ref r on r.product_id = c.product_id join public.products p on p.id = c.product_id
    join stores_today st on st.product_id = c.product_id
    where p.catalog_component and c.lowest > 0 and c.lowest <= r.median * (1 - p_min_drop)
      and st.n >= 2 and p.name !~* '\m(outlet|usado|reacondicionado)\M'
      -- TEMPORAL (regla 4): sacar cuando entre el nombre canónico de CPU con clave por variante.
      and p.name !~* '\m(oem|tray|box)\M|(\msin|\ms/|\mcon|\mc/) ?(cooler|disipador)'
  ), ranked as (
    select d.*, row_number() over (partition by d.identity order by d.drop_pct desc, d.product_id) as rank
    from drops d
  )
  select ranked.product_id, ranked.lowest, ranked.typical, ranked.min30, ranked.days, ranked.drop_pct
  from ranked where ranked.rank = 1
  order by ranked.drop_pct desc, ranked.product_id
  limit p_limit;
end $function$;
commit;
