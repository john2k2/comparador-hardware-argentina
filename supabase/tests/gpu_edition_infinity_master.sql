-- Ediciones infinity y master: mismos valores que extractGpuBoardAttributes en TS.
do $$
declare a jsonb;
begin
 a := public.catalog_exact_offer_attributes('Placa de Video Gigabyte GeForce RTX 5070 12GB GDDR7 AORUS MASTER', 'tarjetas-graficas');
 assert a->>'edition' = 'master', format('AORUS MASTER: %s', a);
 a := public.catalog_exact_offer_attributes('Placa de Video Gigabyte AORUS GeForce RTX 5070 Ti 16GB GDDR7 INFINITY', 'tarjetas-graficas');
 assert a->>'edition' = 'infinity', format('INFINITY: %s', a);
 a := public.catalog_exact_offer_attributes('Placa de Video Gigabyte AORUS GeForce RTX 5080 16GB GDDR7 MASTER ICE', 'tarjetas-graficas');
 assert a->>'edition' = 'ice-master', format('MASTER ICE ordenada: %s', a);
 a := public.catalog_exact_offer_attributes('Placa De Video Rtx 5080 16GB Gigabyte Aorus Gddr7 Infinity Black', 'tarjetas-graficas');
 assert a->>'edition' = 'infinity' and a->>'color' = 'black', format('Infinity Black: %s', a);
 a := public.catalog_exact_offer_attributes('Placa de Video PowerColor Radeon RX 9070 XT 16GB Red Devil', 'tarjetas-graficas');
 assert a->>'series' = 'reddevil', format('Red Devil compacta como en TS: %s', a);
 -- Una MASTER y una sin edición no son la misma clave; MASTER contra INFINITY es conflicto.
 assert public.catalog_exact_offer_attributes('Placa de Video Gigabyte GeForce RTX 5070 12GB GDDR7 AORUS', 'tarjetas-graficas')
   <> public.catalog_exact_offer_attributes('Placa de Video Gigabyte GeForce RTX 5070 12GB GDDR7 AORUS MASTER', 'tarjetas-graficas'), 'MASTER es otra clave';
 assert public.catalog_explicit_offer_conflict('Placa de Video Gigabyte GeForce RTX 5070 12GB GDDR7 AORUS MASTER', 'tarjetas-graficas',
   'Placa de Video Gigabyte GeForce RTX 5070 12GB GDDR7 AORUS INFINITY'), 'MASTER contra INFINITY es conflicto';
end $$;
