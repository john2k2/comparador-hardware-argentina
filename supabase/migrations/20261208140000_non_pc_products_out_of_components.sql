-- Productos que no son de PC fuera de los componentes (08/12/2026, decisión de Jonathan:
-- "lo claramente ajeno a una PC").
--
-- Evidencia (copia del catálogo del 21/10/2026, con estas mismas reglas): 172 consolas y juegos
-- (hasta en placas de video: "Splatoon 2 Nintendo Switch", "Consola Nintendo Switch 2"), 148
-- tablets, 90 TVs, 45 relojes inteligentes y 39 servicios ("Armado PC Gamer High End", "No Agregar
-- Monitor" a $1 en procesadores). catalog_standalone sólo miraba procesadores, placas de video y
-- RAM; para las demás categorías devolvía siempre true.
--
-- Cambio: public.catalog_non_pc_title(título), espejo literal de src/lib/catalog/non-pc-products.ts
-- (lo vigila non-pc-products.test.ts), y catalog_standalone devuelve false cuando da true. Como
-- catalog_component es una columna generada con catalog_standalone, se recalcula con
-- "set name=name" sólo en las fichas que cambian (igual que 20261001225520); su trigger saca esas
-- fichas de products_search_lookup y por eso de la búsqueda, las categorías y las bajas de precio.
-- Siguen en periféricos impresoras, tintas y tóner, celulares, parlantes, routers y UPS. También
-- los accesorios gamer de consola (auriculares, joysticks) y las consolas que son PC (Legion Go,
-- ROG Ally, Steam Deck, MSI Claw).
--
-- No se borran fichas, ofertas, historial, favoritos ni alertas.
-- Revertir: quitar la línea "if public.catalog_non_pc_title(title) then return false; end if;" con
-- el mismo replace y repetir el update de catalog_component.
begin;
set local lock_timeout='5s';
set local statement_timeout='300s';

create or replace function public.catalog_non_pc_title(title text)
returns boolean language plpgsql immutable parallel safe set search_path=pg_catalog,public as $$
declare name text := public.catalog_identity_text(title);
begin
 if name = '' then return false; end if;
 if name ~ '^(armado|servicio|instalacion|cambio e instalacion|no agregar|garantia extendida|envio|flete|mano de obra)( |$)'
   or name ~ '^(smart ?tv|televisor|tv)( |$)'
   or name ~ '^(reloj|smartwatch|smart watch|smartband|smart band)( |$)' then return true; end if;
 if name ~ '^((apple )?ipad|tablet|tableta)( |$)'
   and name !~ '^tableta (grafica|digitalizadora|de dibujo)( |$)' then return true; end if;
 if name ~ '(^| )(legion go|rog ally|xbox ally|steam deck|msi claw)( |$)' then return false; end if;
 if name ~ '^(consola|videojuego|juego|playstation|xbox|nintendo)( |$)' then return true; end if;
 return name ~ '(^| )(playstation|ps4|ps5|xbox|nintendo)( |$)'
   and name !~ '(^| )(joystick|gamepad|control|controlador|controller|mando|joy con|joycon|auricular|auriculares|headset|volante|teclado|mouse|cable|cargador|soporte|base|adaptador|disco|ssd|memoria|monitor|webcam|microfono|silla|placa|tarjeta)( |$)';
end $$;
revoke all on function public.catalog_non_pc_title(text) from public;
grant execute on function public.catalog_non_pc_title(text) to anon,authenticated,service_role;

do $migration$
declare
 signature regprocedure := 'public.catalog_standalone(text,text)'::regprocedure;
 definition text;
 anchor text := $$declare name text := public.catalog_identity_text(title); families integer; hints integer;
begin$$;
 guard text := $$declare name text := public.catalog_identity_text(title); families integer; hints integer;
begin
  -- Consolas, tablets, TVs, relojes y servicios no son componentes (20261208140000).
  if public.catalog_non_pc_title(title) then return false; end if;$$;
 occurrences integer;
begin
 select pg_get_functiondef(signature) into definition;
 if strpos(definition, 'catalog_non_pc_title') > 0 then
  raise notice 'NON_PC_ALREADY_APPLIED';
 else
  occurrences := (length(definition) - length(replace(definition, anchor, ''))) / length(anchor);
  if occurrences <> 1 then raise exception 'NON_PC_UNEXPECTED (%)', occurrences; end if;
  execute replace(definition, anchor, guard);
 end if;
end $migration$;

do $recompute$
declare changed bigint;
begin
 update public.products set name=name
 where catalog_component is distinct from public.catalog_standalone(name,category);
 get diagnostics changed = row_count;
 raise notice 'NON_PC_RECOMPUTED_PRODUCTS=%', changed;
end $recompute$;

commit;
