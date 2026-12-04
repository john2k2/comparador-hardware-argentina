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
