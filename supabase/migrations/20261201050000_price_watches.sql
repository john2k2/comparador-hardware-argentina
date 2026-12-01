-- Alertas de precio sin cuenta, por email o Telegram (01/12/2026).
--
-- price_alerts exige una cuenta (auth.users) y no tiene interfaz: 0 alertas con 5 cuentas. Estas
-- suscripciones no piden cuenta: email con doble confirmación o Telegram con un enlace al bot. Cada
-- una guarda el precio al suscribirse; avisa cuando el mejor precio comparable baja del objetivo (o,
-- sin objetivo, al menos 5 % del precio de referencia) y no repite el aviso en 24 h salvo otra baja
-- de 3 %. El token sirve para confirmar, vincular Telegram y darse de baja.
-- Sólo el servidor la usa (service_role); RLS sin políticas.
-- Revertir: drop table public.price_watches cascade; drop function public.price_watches_due(integer);
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create table public.price_watches (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on update cascade on delete cascade,
  channel text not null check (channel in ('email','telegram')),
  -- Email en minúsculas o chat_id de Telegram; null hasta que el bot recibe /start.
  destination text check (destination is null or length(destination) between 3 and 254),
  target_price numeric(14,2) check (target_price is null or target_price > 0),
  baseline_price numeric(14,2) check (baseline_price is null or baseline_price > 0),
  token uuid not null default gen_random_uuid() unique,
  confirmed_at timestamptz,
  last_notified_at timestamptz,
  last_notified_price numeric(14,2),
  created_at timestamptz not null default now(),
  check (channel <> 'email' or destination is not null)
);
create unique index price_watches_unique_destination on public.price_watches(channel, destination, product_id) where destination is not null;
create index price_watches_confirmed on public.price_watches(product_id) where confirmed_at is not null;
alter table public.price_watches enable row level security;
revoke all on public.price_watches from public, anon, authenticated;
grant select, insert, update, delete on public.price_watches to service_role;

-- Suscripciones confirmadas que deben avisar ahora, con el mejor precio comparable actual.
create or replace function public.price_watches_due(p_limit integer default 200)
returns table(id uuid, channel text, destination text, token uuid, product_id text, product_name text,
  current_price numeric, target_price numeric, baseline_price numeric)
language sql stable security definer set search_path=pg_catalog,public as $$
  with current as (
    select s.product_id, (s.comparable_stats->>'lowest')::numeric as lowest
    from public.catalog_price_summaries s
    where s.comparable_latest_observed_at >= now() - interval '24 hours'
      and s.comparable_stats is not null and now() < s.comparable_valid_until
  )
  select w.id, w.channel, w.destination, w.token, w.product_id, p.name, c.lowest, w.target_price, w.baseline_price
  from public.price_watches w
  join current c on c.product_id = w.product_id
  join public.products p on p.id = w.product_id
  where w.confirmed_at is not null and w.destination is not null and c.lowest > 0
    and (case when w.target_price is not null then c.lowest <= w.target_price
              else w.baseline_price is not null and c.lowest <= w.baseline_price * 0.95 end)
    and (w.last_notified_at is null or w.last_notified_at < now() - interval '24 hours'
         or c.lowest <= w.last_notified_price * 0.97)
  order by w.last_notified_at nulls first, w.created_at
  limit greatest(1, least(p_limit, 500));
$$;
revoke all on function public.price_watches_due(integer) from public, anon, authenticated;
grant execute on function public.price_watches_due(integer) to service_role;
commit;
