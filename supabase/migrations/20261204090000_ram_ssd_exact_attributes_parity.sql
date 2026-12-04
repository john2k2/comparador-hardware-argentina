-- Atributos exactos de RAM y SSD en SQL, como en TS (04/12/2026).
--
-- catalog_offer_is_comparable valida una prueba 'exact-attributes' recalculando
-- catalog_exact_offer_attributes(nombre) y comparándola con los atributos que guardó TS. Para RAM, SQL
-- devolvía sólo {model} (TS devuelve once campos) y para almacenamiento devolvía null: ninguna prueba
-- de RAM o SSD hecha por TS pasaba en SQL. El 04/12, de 42 ofertas de RAM frescas, con stock y con
-- prueba exacta, SQL tomaba como comparables 0.
--
-- Espejo literal de:
--   src/lib/quality/ram-identity.ts      canonicalRamTitle + exactRamAttributesUncached
--   src/lib/product-identity.ts          extractRamModelKey (y detectRamFormFactor, detectRamFamily)
--   src/lib/quality/storage-identity.ts  storageAttributes + exactSsdAttributes
-- \b de JS es \y en PostgreSQL. unique()/onlyValue() de TS = catalog_unique_value: un único valor
-- distinto, si no null. La paridad la vigila supabase/tests/identity_parity_fixture.sql con el fixture
-- compartido src/lib/quality/identity-parity.fixture.json (Scrapers, #118).
--
-- catalog_exact_offer_attributes delega 'memoria-ram' y suma 'almacenamiento'. Las demás categorías no
-- cambian. Guarda: el bloque de RAM debe estar tal como en producción. Idempotente.
-- Revertir: restaurar el bloque de RAM de 20261002164518 en catalog_exact_offer_attributes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create or replace function public.catalog_unique_value(p_values text[])
returns text language sql immutable parallel safe set search_path = pg_catalog, public as $$
  select case when count(distinct v) = 1 then min(v) end from unnest(p_values) v
$$;

create or replace function public.catalog_ram_exact_attributes(p_name text)
returns jsonb language plpgsql immutable parallel safe set search_path = pg_catalog, public as $fn$
declare
 single_re constant text := '\ysingle\y(?!\s*(?:rank|channel|side|sided|face|dual|double|canal|rango)\y)';
 title text; kits text[]; capacity text; is_single boolean; single_module boolean; kit text;
 module_count int; per_module int; counts int[]; generation text; speed text; latency text; color text;
 form text; negative_rgb boolean; positive_rgb boolean; conditions text[]; brand text; families text[];
 voltages text[];
 -- extractRamModelKey
 k_brand text; k_form text; k_family text; k_capacity text; k_gen text; k_speed text; k_variant text;
 k_kit text[]; k_latency text; k_color text; parts text[]; profile text;
begin
 if p_name is null or p_name ~ '[×*]' then return null; end if;
 -- canonicalRamTitle
 title := public.catalog_identity_text(p_name);
 title := regexp_replace(title, '\yddr\s+(\d)\y', 'ddr\1', 'g');
 title := regexp_replace(title, '\yu\s+dimm\y', 'udimm', 'g');
 title := regexp_replace(title, '\yso\s+dimm\y', 'sodimm', 'g');
 title := regexp_replace(title, '\y(?:gray|gris)\y', 'grey', 'g');
 title := regexp_replace(title, '\y(?:blanco|blanca)\y', 'white', 'g');
 title := regexp_replace(title, '\y(?:negro|negra)\y', 'black', 'g');
 title := regexp_replace(title, '\y(\d{1,3})\s*gb\y', '\1gb', 'g');
 title := regexp_replace(title, '\y(\d)\s*x\s*(\d{1,3})gb\y', '\1x\2gb', 'g');
 title := regexp_replace(title, '\ycl\s*(\d{2,3})\y', 'cl\1', 'g');
 if title = ''
  or title ~ '\y(?:combo|bundle|computadora|pc gamer|mini pc|tablet|procesador|ryzen|core i\d|rtx|gtx|ssd|motherboard|adaptador|adapter|funda|teclado|carcasa|lote|pack)\y'
  or title ~ '^(?:disipador|cooler|refrigerador|soporte)\y'
  or title ~ '\y(?:disipador|cooler|refrigerador|soporte|kit de disipadores) para\y'
  or p_name ~* '\yddr\s*\d\s*[/|]\s*\d\y|\ycl\s*\d{2,3}\s*[/|]\s*\d{2,3}\y'
  or strpos(p_name, '+') > 0 then return null; end if;

 select coalesce(array_agg(m[1] || 'x' || m[2]), '{}') into kits from regexp_matches(title, '\y([1-8])x(\d{1,3})gb\y', 'g') m;
 select public.catalog_unique_value(array_agg(m[1])) into capacity
  from regexp_matches(regexp_replace(title, '\y\d+x\d+gb\y', ' ', 'g'), '\y(\d{1,3})gb\y', 'g') m;
 -- Single Rank/Channel describe organización eléctrica, no cantidad de módulos.
 is_single := title ~ single_re;
 single_module := title ~ '\y(?:1|un|uno) modulo\y';
 if is_single or single_module then
  if capacity is null or exists (select 1 from unnest(kits) k where k <> '1x' || capacity) then return null; end if;
  kits := kits || ('1x' || capacity);
  title := regexp_replace(title, single_re, '1x' || capacity || 'gb', 'g');
  title := regexp_replace(title, '\y(?:1|un|uno) modulo\y', '1x' || capacity || 'gb', 'g');
 end if;
 kit := public.catalog_unique_value(kits);
 if capacity is null or kit is null or capacity::numeric <= 0 then return null; end if;
 module_count := split_part(kit, 'x', 1)::int; per_module := split_part(kit, 'x', 2)::int;
 select coalesce(array_agg(case m[1] when 'dos' then 2 when 'tres' then 3 when 'cuatro' then 4 else m[1]::int end), '{}') into counts
  from regexp_matches(title, '\y([1-8]|dos|tres|cuatro) modulos\y', 'g') m;
 if module_count * per_module <> capacity::numeric or per_module <= 0 or exists (select 1 from unnest(counts) c where c <> module_count) then return null; end if;

 select public.catalog_unique_value(array_agg(m[1])) into generation from regexp_matches(title, '\y(ddr\d)\y', 'g') m;
 select public.catalog_unique_value(array_agg(m[1])) into speed from regexp_matches(title, '\y([2-8]\d{3})\s*(?:mhz|mt s|mts)?\y', 'g') m;
 select public.catalog_unique_value(array_agg(m[1])) into latency from regexp_matches(title, '\ycl(\d{2,3})\y', 'g') m;
 select public.catalog_unique_value(array_agg(m[1])) into color from regexp_matches(title, '\y(white|black|grey)\y', 'g') m;
 select public.catalog_unique_value(array_agg(case when m[1] in ('sodimm','notebook','laptop') then 'sodimm' else 'dimm' end)) into form
  from regexp_matches(title, '\y(sodimm|udimm|dimm|desktop|notebook|laptop)\y', 'g') m;
 negative_rgb := title ~ '\y(?:sin|no|non) rgb\y';
 positive_rgb := regexp_replace(title, '\y(?:sin|no|non) rgb\y', ' ', 'g') ~ '\yrgb\y';
 select coalesce(array_agg(m[1] order by o), '{}') into conditions
  from regexp_matches(title, '\y(nuevo|new|outlet|usado|used|reacondicionado|refurbished)\y', 'g') with ordinality r(m, o);
 select public.catalog_unique_value(array_agg(m[1])) into brand from regexp_matches(title, '\y(corsair|kingston|adata|patriot|crucial|gskill|hiksemi|klevv|team)\y', 'g') m;
 select coalesce(array_agg(m[1]), '{}') into families from regexp_matches(title, '\y(impact|beast|vengeance|lancer|viper|venom|vulcan|bolt v|cras)\y', 'g') m;
 if 'bolt v' = any(families) and brand is distinct from 'klevv' then return null; end if;
 select coalesce(array_agg(trim(trailing '.' from trim(trailing '0' from (m[1] || '.' || coalesce(m[2], '0'))::numeric::text))), '{}') into voltages
  from regexp_matches(title, '\y(\d)(?: (\d{1,3}))?v\y', 'g') m;
 if generation is null or generation not in ('ddr4','ddr5') or speed is null or latency is null or latency::numeric <= 0
  or color is null or form is null or (negative_rgb and positive_rgb)
  or (select count(distinct c) from unnest(conditions) c) > 1 or (select count(distinct v) from unnest(voltages) v) > 1
  or brand is null or (select count(distinct f) from unnest(families) f) <> 1
  or (title ~ '\ylpx\y' and title ~ '\y(?:rs|pro|sl)\y')
  or (title ~ '\yrs\y' and title ~ '\y(?:pro|sl)\y') then return null; end if;

 -- extractRamModelKey(title): el título canónico ya está normalizado.
 k_brand := replace((regexp_match(title, '\y(asus|gigabyte|msi|zotac|palit|inno3d|asrock|pny|xfx|sapphire|intel|amd|logitech|razer|hyperx|corsair|kingston|adata|patriot|crucial|gskill|hiksemi|klevv|steelseries|redragon|keychron|cooler\s*master|benq|aoc|viewsonic|samsung|lg|dell|hp|lenovo|team)\y'))[1], ' ', '');
 k_form := case when title ~ '\y(sodimm|so\s*dimm|notebook|laptop)\y' then 'sodimm' when title ~ '\y(udimm|dimm|desktop)\y' then 'dimm' else 'unk' end;
 k_family := case when title ~ '\yklevv\y' and title ~ '\ybolt v\y' then 'bolt-v' when title ~ '\yimpact\y' then 'impact'
  when title ~ '\ybeast\y' then 'beast' when title ~ '\yvengeance\y' then 'vengeance' when title ~ '\ylancer\y' then 'lancer'
  when title ~ '\yviper\y' then 'viper' when title ~ '\yvenom\y' then 'venom' when title ~ '\yvulcan\y' then 'vulcan' else 'other' end;
 if k_brand is null or k_family = 'other' then return null; end if;
 k_capacity := replace((regexp_match(title, '\y(\d{1,2}\s*gb)\y'))[1], ' ', '');
 k_gen := (regexp_match(title, '\y(ddr[45])\y'))[1];
 k_speed := (regexp_match(title, '\y([2-8]\d{3})\s*(?:mhz|mt/s|mts)?\y'))[1];
 if k_capacity is null or k_gen is null or k_speed is null then return null; end if;
 select coalesce(string_agg(v, '-' order by v collate "C"), 'base') into k_variant from (
  select distinct x[1] v from regexp_matches(title, '\y(lpx|rs|pro|elite|sl)\y', 'g') x
  union select case when title ~ '\y(?:sin|no|non)[ -]?rgb\y' then 'non-rgb' when title ~ '\yrgb\y' then 'rgb' end
 ) a where v is not null;
 k_kit := regexp_match(title, '\y(\d)\s*x\s*(\d{1,3})\s*gb\y');
 k_latency := replace((regexp_match(title, '\ycl\s*(\d{2,3})\y'))[1], ' ', '');
 k_color := regexp_replace(regexp_replace((regexp_match(title, '\y(white|blanco|blanca|black|negro|negra)\y'))[1], 'blanc[oa]', 'white'), 'negr[oa]', 'black');
 parts := array['ram', k_brand, k_family, k_capacity, k_gen, k_speed, k_form, k_variant,
  coalesce(k_kit[1] || 'x' || k_kit[2], 'unknown-kit'), coalesce(k_latency, 'na'), coalesce(k_color, 'na')];
 -- GREY se verifica por separado: no se convierte en BLACK para pasar el gate viejo.
 if exists (select 1 from unnest(parts[1:array_length(parts, 1) - 1]) p where p in ('na','unk','unknown-kit')) then return null; end if;
 parts[2] := brand; parts[4] := capacity || 'gb'; parts[array_length(parts, 1)] := color;
 select coalesce(string_agg(v, '-' order by n), '') into profile
  from unnest(array['xmp','expo']) with ordinality a(v, n) where title ~ ('\y' || v || '\y');
 return jsonb_build_object('model', array_to_string(parts, ':'), 'capacity', capacity, 'kit', kit, 'generation', generation,
  'speed', speed, 'form', form, 'latency', latency, 'color', color, 'profile', profile,
  'condition', coalesce(conditions[1], ''), 'title', title);
end $fn$;

create or replace function public.catalog_ssd_exact_attributes(p_name text)
returns jsonb language plpgsql immutable parallel safe set search_path = pg_catalog, public as $fn$
declare
 t text; without_lanes text; without_speeds text; words text;
 media text; iface text; form text; brand text; model text; capacity text; models text[];
begin
 if p_name is null then return null; end if;
 t := public.catalog_identity_text(p_name);
 -- x4 describe carriles sólo si está ligado explícitamente a PCIe o Gen; x2 suelto puede ser cantidad.
 without_lanes := regexp_replace(p_name, '\y(?:pcie|pci[ -]?e)\s*(?:[345](?:[.,]0)?\s*)?[x×]\s*(?:16|8|4|2|1)\y|\ygen\s*[345]\s*[x×]\s*(?:16|8|4|2|1)\y', ' ', 'gi');
 if t ~ '\y(?:combo|bundle|kit|pack|lote|unidades?|doble|dual|dos|adaptador|adapter|carcasa|enclosure|gabinete|caddy|dock|docking|convertidor|lector|cable|para|extern[oa]|external|portable|portatil|usb|hdd|pendrive)\y'
  or p_name ~* '\y\d+\s*[x×]\s*\d+\s*(?:gb|tb)\y|\y\d+(?:[.,]\d+)?\s*(?:gb|tb)\s*[x×]\s*\d+\y|\y\d+\s*(?:[x×]\s*)?(?:ssd|discos?)\y'
  or without_lanes ~* '(?:^|[^a-z])[x×]\s*\d+\y'
  or strpos(p_name, '+') > 0 then return null; end if;
 -- GB/s y GBps describen transferencia: no son capacidades ni formas de unidad.
 without_speeds := regexp_replace(p_name, '\y\d+(?:[.,]\d+)?\s*(?:tb|gb|mb|kb)\s*(?:/\s*s\y|ps\y|por\s+segundo\y)', ' ', 'gi');
 if (select count(distinct m[1]) from regexp_matches(t, '\y(?:gen(?:eracion)?\s*|pcie\s+)([345])\y', 'g') m) > 1
  or (select count(distinct m[1]) from regexp_matches(t, '\y(outlet|usado|used|reacondicionado|refurbished)\y', 'g') m) > 1
  or (t ~ '\ycon (?:disipador|heatsink)\y' and t ~ '\ysin (?:disipador|heatsink)\y')
  or without_speeds ~* '\y(?:gen(?:eracion)?\s*|pcie\s*)[345](?:[.,]0)?\s*[/|]\s*[345]\y' then return null; end if;

 -- storageAttributes(without_speeds)
 words := regexp_replace(regexp_replace(lower(regexp_replace(normalize(without_speeds, NFD), U&'[\0300-\036f]', '', 'g')), '[-_/]+', ' ', 'g'), '\s+', ' ', 'g');
 media := public.catalog_unique_value(array_remove(array[
  case when words ~ '\y(?:micro\s*sd(?:xc|hc)?|sd\s*(?:card|xc|hc)|tarjeta (?:de )?memoria)\y' then 'card' end,
  case when words ~ '\y(?:pen\s*drive|pendrive|usb flash|memoria usb)\y' then 'flash' end,
  case when words ~ '\y(?:hdd|disco (?:rigido|duro|mecanico))\y' then 'hdd' end,
  case when words ~ '\y(?:ssd|nvme|disco solido)\y' then 'ssd' end], null));
 iface := public.catalog_unique_value(array_remove(array[
  case when words ~ '\y(?:nvme|pci\s*e|pcie)\y' then 'pcie' end,
  case when words ~ '\ysata(?:iii?|\s*[123])?\y' then 'sata' end,
  case when words ~ '\yusb\y' then 'usb' end], null));
 form := public.catalog_unique_value(array_remove(array[
  case when words ~ '\ymicro\s*sd(?:xc|hc)?\y' then 'microsd' end,
  case when words ~ '\y(?:sdxc|sdhc|sd card)\y' then 'sd' end,
  case when words ~ '\ym[.\s]?2\y' then 'm2' end,
  case when words ~ '\y2[.,\s]5\y' then '2.5' end,
  case when words ~ '\y3[.,\s]5\y' then '3.5' end], null));
 select public.catalog_unique_value(array_agg(case when m[1] in ('wd','western digital') then 'wd' when m[1] in ('adata','xpg') then 'adata' else m[1] end)) into brand
  from regexp_matches(words, '\y(western digital|wd|sandisk|kingston|adata|xpg|samsung|seagate|toshiba|kioxia|crucial|patriot|hiksemi|netac|lexar|pny|corsair|silicon power|transcend|teamgroup)\y', 'g') m;
 select coalesce(array_agg(regexp_replace(replace(m[1], ' ', ''), '^(su\d{3})ss$', '\1')), '{}') into models
  from regexp_matches(words, '\y(nv[123]|su\d{3}(?:ss)?|uv\d{3}|sn\d{3,4}[a-z]?|p\d{3}|n\d{3}[a-z]?|s\d{2,3}|mx\d{3}|bx\d{3}|v\d{3}[a-z]?|kc\d{3,4}|a\d{3,4}|elements|my passport|my book|sandisk plus|wave|canvas(?: select)?(?: plus)?|(?:mars|legend)\s*\d{3}(?:\s*plus)?)\y', 'g') m;
 if brand = 'wd' and cardinality(models) = 0 then
  select coalesce(array_agg(m[1]), '{}') into models from regexp_matches(words, '\y(green|blue|black|purple|red|gold)\y', 'g') m;
 end if;
 if brand = 'samsung' then
  models := models || coalesce((select array_agg(replace(m[1], ' ', '')) from regexp_matches(words, '\y(\d{3,4}\s*(?:evo|qvo|pro)(?:\s*plus)?)\y', 'g') m), '{}');
 end if;
 model := public.catalog_unique_value(models);
 select public.catalog_unique_value(array_agg(
   (select case when x like '%.%' then trim(trailing '.' from trim(trailing '0' from x)) else x end
     from (select (replace(m[1], ',', '.')::numeric * case m[2] when 'tb' then 1000 else 1 end)::text x) q)
   )) into capacity
  from regexp_matches(words, '\y(\d+(?:[.,]\d+)?)\s*(tb|gb)\y(?!\s*(?:/|ps\y))', 'g') m;
 if media is distinct from 'ssd' or brand is null or model is null or capacity is null or capacity::numeric <= 0
  or iface is null or form is null or iface not in ('sata','pcie') or form not in ('m2','2.5')
  or (iface = 'pcie' and form <> 'm2') then return null; end if;
 -- El título completo conserva Plus, generación, disipador, condición y sufijos no modelados.
 return jsonb_build_object('media', media, 'brand', brand, 'model', model, 'capacity', capacity,
  'interface', iface, 'form', form, 'title', t);
end $fn$;

do $migration$
declare
 attrs regprocedure := 'public.catalog_exact_offer_attributes(text,text)'::regprocedure;
 definition text; start_at integer; end_at integer;
 old_end constant text := $$  return jsonb_build_object('model',key);
$$;
 new_block constant text := $$ elsif p_category='memoria-ram' then
  return public.catalog_ram_exact_attributes(p_name);
 elsif p_category='almacenamiento' then
  return public.catalog_ssd_exact_attributes(p_name);
$$;
begin
 select pg_get_functiondef(attrs) into definition;
 if strpos(definition, 'catalog_ram_exact_attributes') > 0 then raise notice 'RAM_SSD_PARITY_ALREADY_APPLIED'; return; end if;
 start_at := strpos(definition, $$ elsif p_category='memoria-ram' then$$);
 end_at := strpos(definition, old_end);
 if start_at = 0 or end_at = 0 or end_at < start_at
  or (length(definition) - length(replace(definition, old_end, ''))) / length(old_end) <> 1 then
  raise exception 'RAM_SSD_PARITY_UNEXPECTED';
 end if;
 execute substr(definition, 1, start_at - 1) || new_block || substr(definition, end_at + length(old_end));
end $migration$;
commit;
