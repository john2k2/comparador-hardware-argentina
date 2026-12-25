-- Precios imposibles fuera de las ofertas comparables (08/12/2026).
--
-- Evidencia (copia del catálogo del 21/10/2026): 216 ofertas sobre $30 M y precios de hasta
-- $714.999.709.999, casi siempre dos precios pegados por el parser ("13990" + "17490" →
-- $1.399.017.490 en un combo de teclado y mouse de Logg; 118 casos de Gaming City, 43 de Logg,
-- 26 de Compugarden). En el otro extremo, renglones de $1 ("No Agregar Monitor" en procesadores)
-- y servicios de $1.380: esos se tratan por nombre (no hay piso de precio, porque un accesorio
-- legítimo puede costar poco). El filtro de outliers de price-utils.ts necesita dos tiendas o más, y el
-- 86 % de las fichas tiene una sola, así que esos precios llegaban a la tarjeta y a la ficha.
--
-- Cambio: public.catalog_offer_price_plausible(precio, categoría) con los mismos límites que
-- src/lib/quality/offer-price-bounds.ts (lo vigila offer-price-bounds.test.ts), y
-- catalog_offer_is_comparable la exige junto al precio positivo. La oferta, su historial y su
-- observación no se tocan; sólo deja de ser comparable. Se recalculan los resúmenes de las fichas
-- con alguna oferta fuera de rango.
--
-- Revertir: quitar la línea "if not public.catalog_offer_price_plausible…" con el mismo replace,
-- volver a llamar sync_catalog_comparable_summary para esas fichas y borrar la función.
begin;
set local lock_timeout='5s';
set local statement_timeout='300s';

create or replace function public.catalog_offer_price_plausible(p_price numeric, p_category text)
returns boolean language sql immutable parallel safe set search_path=pg_catalog,public as $$
 select p_price is not null and p_price > 0 and p_price::text not in ('NaN','Infinity','-Infinity')
  and p_price <=
   case p_category when 'procesadores' then 25000000 when 'tarjetas-graficas' then 25000000
    when 'motherboards' then 15000000 when 'memoria-ram' then 20000000 when 'almacenamiento' then 80000000
    when 'fuentes-alimentacion' then 8000000 when 'gabinetes' then 8000000 when 'refrigeracion' then 8000000
    when 'computadoras' then 80000000 when 'perifericos' then 80000000
    else 80000000 end
$$;
revoke all on function public.catalog_offer_price_plausible(numeric,text) from public;
grant execute on function public.catalog_offer_price_plausible(numeric,text) to anon,authenticated,service_role;

do $migration$
declare
 signature regprocedure := 'public.catalog_offer_is_comparable(numeric,text,text,jsonb,text,text,jsonb,text)'::regprocedure;
 definition text;
 anchor text := $$p_stock not in ('in-stock','low-stock') then return false; end if;$$;
 guard text := $$p_stock not in ('in-stock','low-stock') then return false; end if;
 if not public.catalog_offer_price_plausible(p_price,p_category) then return false; end if;$$;
 occurrences integer;
begin
 select pg_get_functiondef(signature) into definition;
 if strpos(definition, 'catalog_offer_price_plausible') > 0 then
  raise notice 'PRICE_BOUNDS_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, anchor, ''))) / length(anchor);
  if occurrences <> 1 then raise exception 'PRICE_BOUNDS_UNEXPECTED (%)', occurrences; end if;
  -- Conserva propietario, permisos y search_path de CREATE OR REPLACE.
  execute replace(definition, anchor, guard);
 end if;
end $migration$;

do $refresh$
declare target text; refreshed integer := 0;
begin
 for target in
  select distinct o.product_id from public.product_prices o join public.products p on p.id=o.product_id
  where o.price > 0 and not public.catalog_offer_price_plausible(o.price, p.category)
  order by 1
 loop
  perform public.sync_catalog_comparable_summary(target);
  refreshed := refreshed + 1;
 end loop;
 raise notice 'PRICE_BOUNDS_REFRESHED_PRODUCTS=%', refreshed;
end $refresh$;

commit;
