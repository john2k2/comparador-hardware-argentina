-- Tipo de memoria implícito en GPU: completa sólo cuando falta y nunca pisa un valor explícito.
-- Casos de la muestra real de la sesión de scrapers (mismos que el test de TS).
do $$
declare a jsonb; b jsonb;
begin
 a := public.catalog_exact_offer_attributes('Placa De Video GeForce RTX 5060 8Gb Asus Dual Oc Evo', 'tarjetas-graficas');
 b := public.catalog_exact_offer_attributes('Placa de Video Asus Nvidia Geforce RTX 5060 Dual Evo OC 8GB GDDR7', 'tarjetas-graficas');
 assert a is not null and a = b, format('RTX 5060 sin memoria y con GDDR7 coinciden: %s / %s', a, b);

 a := public.catalog_exact_offer_attributes('Placa de Video Gigabyte NVIDIA GeForce RTX 5060 Ti 8GB Eagle OC', 'tarjetas-graficas');
 b := public.catalog_exact_offer_attributes('Placa de Video Gigabyte NVIDIA GeForce RTX 5060 Ti 8GB GDDR7 EAGLE OC', 'tarjetas-graficas');
 assert a is not null and a = b, format('RTX 5060 Ti sin memoria y con GDDR7 coinciden: %s / %s', a, b);

 a := public.catalog_exact_offer_attributes('Placa de video Sapphire Radeon RX 9060 XT 16GB Pulse', 'tarjetas-graficas');
 b := public.catalog_exact_offer_attributes('Placa de video Sapphire Radeon RX 9060 XT 16GB GDDR6 Pulse', 'tarjetas-graficas');
 assert a is not null and a = b, format('RX 9060 XT sin memoria y con GDDR6 coinciden: %s / %s', a, b);

 a := public.catalog_exact_offer_attributes('Placa de Video Asus GeForce RTX 5050 8GB GDDR6 Dual OC', 'tarjetas-graficas');
 b := public.catalog_exact_offer_attributes('Placa de Video Asus GeForce RTX 5050 8GB Dual OC', 'tarjetas-graficas');
 assert a->>'memoryType' = 'gddr6' and b->>'memoryType' = '', format('La RTX 5050 no se completa: %s / %s', a, b);

 a := public.catalog_exact_offer_attributes('Placa de Video Asus GeForce RTX 5060 8GB GDDR6 Dual OC', 'tarjetas-graficas');
 b := public.catalog_exact_offer_attributes('Placa de Video Asus GeForce RTX 5060 8GB Dual OC', 'tarjetas-graficas');
 assert a->>'memoryType' = 'gddr6' and b->>'memoryType' = 'gddr7' and a <> b, format('Un GDDR6 explícito en RTX 5060 no se pisa: %s / %s', a, b);

 a := public.catalog_exact_offer_attributes('Placa de video Sapphire Radeon RX 9060 16GB Pulse', 'tarjetas-graficas');
 assert a->>'memoryType' = '', format('La RX 9060 sin XT no se completa: %s', a);
 a := public.catalog_exact_offer_attributes('Placa de video Sapphire Radeon RX 9070 16GB Pulse', 'tarjetas-graficas');
 assert a->>'memoryType' = 'gddr6', format('La RX 9070 se completa con GDDR6: %s', a);
 a := public.catalog_exact_offer_attributes('Placa de Video Asus GeForce RTX 4060 8GB Dual OC', 'tarjetas-graficas');
 assert a->>'memoryType' = '', format('Otros chips siguen igual: %s', a);
end $$;

-- Pruebas guardadas antes de la memoria implícita (memoryType '') y conflictos explícitos.
do $$
declare
 plain text := 'Placa De Video GeForce RTX 5060 8Gb Asus Dual Oc Evo';
 plain_too text := 'Placa de Video Asus GeForce RTX 5060 Dual Evo OC 8GB';
 explicit7 text := 'Placa de Video Asus Nvidia Geforce RTX 5060 Dual Evo OC 8GB GDDR7';
 url text := 'https://tienda.example/placa-rtx-5060-dual';
 legacy jsonb; review jsonb; source jsonb;
begin
 legacy := jsonb_set(public.catalog_exact_offer_attributes(plain, 'tarjetas-graficas'), '{memoryType}', '""'::jsonb);
 -- Ningún título trae el tipo: la prueba vieja sigue valiendo.
 source := jsonb_build_object('title', plain_too, 'listingRef', 'tienda:1');
 review := jsonb_build_object('version', 1, 'status', 'consistent', 'reason', 'exact-attributes',
  'subject', jsonb_build_object('name', public.catalog_identity_text(plain), 'category', 'tarjetas-graficas', 'url', url),
  'proof', jsonb_build_object('method', 'exact-attributes', 'version', 1, 'attributes', legacy),
  'model', null, 'confidence', null, 'reviewedAt', now(), 'sourceIdentity', source);
 assert public.catalog_offer_is_comparable(500000, 'in-stock', url, review, plain, 'tarjetas-graficas', source, null),
  'Una prueba guardada con memoryType vacío sigue valiendo si ningún título trae el tipo';
 -- Una prueba nueva, con el tipo implícito, también vale.
 review := jsonb_set(review, '{proof,attributes}', public.catalog_exact_offer_attributes(plain, 'tarjetas-graficas'));
 assert public.catalog_offer_is_comparable(500000, 'in-stock', url, review, plain, 'tarjetas-graficas', source, null),
  'La prueba con el tipo implícito vale';
 -- Si un título trae el tipo explícito, la prueba vieja ya no alcanza: hay que volver a revisar.
 source := jsonb_build_object('title', explicit7, 'listingRef', 'tienda:1');
 review := jsonb_set(jsonb_set(review, '{proof,attributes}', legacy), '{sourceIdentity}', source);
 assert not public.catalog_offer_is_comparable(500000, 'in-stock', url, review, plain, 'tarjetas-graficas', source, null),
  'Con un tipo explícito, la prueba con memoryType vacío no vale';

 -- Conflictos: sólo los tipos escritos en los títulos, como antes.
 assert not public.catalog_explicit_offer_conflict(plain, 'tarjetas-graficas', 'Placa de Video Asus GeForce RTX 5060 8GB GDDR6 Dual OC Evo'),
  'Un GDDR6 escrito contra una ausencia no es conflicto';
 assert public.catalog_explicit_offer_conflict(explicit7, 'tarjetas-graficas', 'Placa de Video Asus GeForce RTX 5060 8GB GDDR6 Dual OC Evo'),
  'GDDR7 escrito contra GDDR6 escrito sigue siendo conflicto';
end $$;
