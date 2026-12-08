-- Una sola oferta por publicación de tienda (08/12/2026).
--
-- Evidencia (copia del catálogo en Supabase Cloud del 21/10/2026, última antes del corte al VPS):
-- 13.607 publicaciones (tienda + URL) estaban guardadas en 37.468 ofertas de fichas distintas,
-- casi siempre `agrupado-<categoría>-…` creadas una vez por cada categoría en la que se buscó
-- ("Combo Actualización Nº418 … i5 14400" en agrupado-almacenamiento, -memoria-ram y
-- -perifericos). Las copias nuevas pararon en octubre (982 en marzo, 7.273 en agosto, 2 en
-- octubre), pero las viejas siguen:
--   * las 23.861 copias sobrantes estaban todas en la cola y 16.416 se intentaron en la última
--     semana: la misma URL se pedía hasta seis veces y se comía el cupo de la cola;
--   * en 2.690 publicaciones las copias mostraban precios distintos en más de 5 % (257 en más de
--     30 %), porque cada una se había observado en otro momento;
--   * la cobertura contaba cada copia como una oferta aparte;
--   * el inventario no enlaza una publicación con varias fichas (inventory-discovery.ts deja
--     product_id nulo), así que esas publicaciones nunca se unían a su ficha.
--
-- Regla: por cada publicación (tienda + URL normalizada como product_prices_inventory_reference_idx)
-- se conserva una oferta, en este orden de preferencia:
--   1. la de una ficha `agrupado-` (las listas, la búsqueda y el armador sólo leen esas);
--   1b. la de una ficha que no redirige a otra (canonical_redirect_id de 20261206030000, PR #135;
--       se lee con to_jsonb para que la migración funcione con o sin esa columna);
--   2. la de una ficha con alerta de precio, favorito o seguimiento;
--   3. la de una ficha cuya clave canónica tiene el prefijo de su categoría (clave al día);
--   4. la de la ficha con más tiendas (la comparación que más se pierde);
--   5. la observada más recientemente; 6. el id, para que el resultado sea estable.
-- Si otra copia de la misma publicación se observó después, la conservada toma esa observación
-- real (precio, cuotas, stock, fecha, título de la fuente y condición de pago): es la misma URL.
-- No se toca identity_review (el dictamen está ligado a la ficha) y state_signature queda nulo
-- para que la próxima lectura vuelva a escribir.
--
-- No se borran fichas, historial (price_history), favoritos, alertas ni seguimientos: las fichas
-- quedan con sus otras ofertas. Una publicación con una alerta sobre esa tienda en una ficha que
-- no se conservaría se deja como está (se informa en el aviso SKIPPED_ALERTS).
-- El inventario privado que apuntaba a una ficha descartada pasa a la conservada.
-- Cada oferta retirada y su estado de cola se guardan en catalog_merged_offer_archive.
--
-- Guarda: sólo actúa sobre publicaciones que todavía están en más de una oferta. Idempotente.
-- Revertir (la conservada vuelve a su observación en la próxima lectura de la tienda):
--   insert into public.product_prices select (jsonb_populate_record(null::public.product_prices, offer)).*
--     from public.catalog_merged_offer_archive on conflict do nothing;
--   insert into public.catalog_offer_refresh_state
--     select (jsonb_populate_record(null::public.catalog_offer_refresh_state, refresh_state)).*
--     from public.catalog_merged_offer_archive where refresh_state is not null on conflict do nothing;
begin;
set local lock_timeout='5s';
set local statement_timeout='600s';

create table if not exists public.catalog_merged_offer_archive (
  offer_id uuid primary key,
  survivor_offer_id uuid not null,
  product_id text not null,
  store_id text not null,
  url text not null,
  offer jsonb not null,
  refresh_state jsonb,
  archived_at timestamptz not null default now()
);
alter table public.catalog_merged_offer_archive enable row level security;
revoke all on public.catalog_merged_offer_archive from public,anon,authenticated;
comment on table public.catalog_merged_offer_archive is
  'Ofertas retiradas por repetir una publicación (tienda + URL) ya guardada en otra ficha. Privada; sirve para revertir 20261208120000.';

create temporary table merge_offer_plan on commit drop as
with refs as (
  select pp.id, pp.product_id, pp.store_id, pp.url, pp.last_updated,
    regexp_replace(regexp_replace(pp.url,'^https://www[.]','https://'),'/$','') as ref
  from public.product_prices pp
  where pp.url is not null
), grouped as (
  select r.*, count(*) over (partition by r.store_id, r.ref) as copies
  from refs r
), candidates as (
  select g.*, p.category, p.canonical_product_key,
    (g.product_id like 'agrupado-%') as grouped_product,
    (to_jsonb(p)->>'canonical_redirect_id' is null) as not_redirected,
    (exists(select 1 from public.price_alerts a where a.product_id=g.product_id)
      or exists(select 1 from public.user_favorites f where f.product_id=g.product_id)
      or exists(select 1 from public.price_watches w where w.product_id=g.product_id)) as followed,
    (split_part(p.canonical_product_key,'::',1) = p.category) as current_key,
    (select count(distinct lower(o.store_id)) from public.product_prices o where o.product_id=g.product_id) as stores
  from grouped g join public.products p on p.id=g.product_id
  where g.copies > 1
)
select c.id, c.product_id, c.store_id, c.url, c.ref, c.last_updated,
  first_value(c.id) over w as survivor_id,
  first_value(c.product_id) over w as survivor_product_id,
  row_number() over w as position
from candidates c
window w as (partition by c.store_id, c.ref
  order by c.grouped_product desc, c.not_redirected desc, c.followed desc, c.current_key desc nulls last, c.stores desc,
    c.last_updated desc nulls last, c.id);

-- Una alerta sobre esta tienda en una ficha que perdería la oferta: no se toca la publicación.
create temporary table merge_offer_skipped on commit drop as
select distinct m.store_id, m.ref from merge_offer_plan m
where m.position > 1 and m.product_id <> m.survivor_product_id
  and exists(select 1 from public.price_alerts a where a.product_id=m.product_id
    and (a.store_id is null or lower(a.store_id)=lower(m.store_id)));
delete from merge_offer_plan m using merge_offer_skipped s where s.store_id=m.store_id and s.ref=m.ref;

-- La conservada toma la observación más reciente de su misma publicación.
with freshest as (
  select distinct on (m.survivor_id) m.survivor_id, pp.*
  from merge_offer_plan m join public.product_prices pp on pp.id=m.id
  where m.position > 1
  order by m.survivor_id, pp.last_updated desc nulls last, pp.id
)
update public.product_prices s set
  price=f.price, original_price=f.original_price, stock=f.stock,
  installment_count=f.installment_count, installment_amount=f.installment_amount,
  last_updated=f.last_updated, source_identity=coalesce(f.source_identity, s.source_identity),
  price_condition=f.price_condition, state_signature=null
from freshest f
where s.id=f.survivor_id and f.last_updated > s.last_updated;

insert into public.catalog_merged_offer_archive(offer_id,survivor_offer_id,product_id,store_id,url,offer,refresh_state)
select m.id, m.survivor_id, m.product_id, m.store_id, m.url, to_jsonb(pp), to_jsonb(q)
from merge_offer_plan m
join public.product_prices pp on pp.id=m.id
left join public.catalog_offer_refresh_state q on q.offer_id=m.id
where m.position > 1
on conflict (offer_id) do nothing;

-- El inventario privado enlazado a una ficha descartada pasa a la conservada.
update public.catalog_inventory_listings l set product_id=m.survivor_product_id
from merge_offer_plan m
where m.position > 1 and l.store_id=m.store_id and l.product_id=m.product_id
  and regexp_replace(regexp_replace(l.url,'^https://www[.]','https://'),'/$','')=m.ref
  and m.product_id <> m.survivor_product_id;

delete from public.product_prices pp using merge_offer_plan m where pp.id=m.id and m.position > 1;

do $report$
declare listings bigint; removed bigint; skipped bigint;
begin
  select count(distinct (store_id, ref)), count(*) filter (where position > 1) into listings, removed from merge_offer_plan;
  select count(*) into skipped from merge_offer_skipped;
  raise notice 'MERGED_LISTINGS=% REMOVED_OFFERS=% SKIPPED_ALERTS=%', listings, removed, skipped;
end $report$;

commit;
