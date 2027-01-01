-- Productos que no son de PC fuera de los componentes (migración 20261208140000).
-- Mismos casos que src/lib/catalog/non-pc-products.test.ts. No altera datos de producción (rollback).
begin;
do $$
declare c record; bad text := '';
begin
 for c in select * from (values
  ($q$Splatoon 2 Nintendo Switch$q$, true),
  ($q$Consola Nintendo Switch 2 NSW2$q$, true),
  ($q$PLAYSTATION 5 SLIM PS5 1TB DIGITAL + JOYSTICK$q$, true),
  ($q$Consola Xbox Series X Digital 4K 1Tb Ssd White$q$, true),
  ($q$Dragon Ball Sparking Zero Ps5$q$, true),
  ($q$Tablet Amazon Kids Fire HD 10 Azul B0BL5SZ3VV$q$, true),
  ($q$Apple iPad 10.9" Wi-Fi 64GB - Silver 2022 (10th Gen)$q$, true),
  ($q$Televisor Philips Smart PUD8100/77 65" 4k Ambilight$q$, true),
  ($q$TV 32" SAMSUNG SMART 32T4300$q$, true),
  ($q$Smart Tv Samsung 75 Q7F Qled...$q$, true),
  ($q$Smartwatch Xiaomi Band 9 Plateado$q$, true),
  ($q$Reloj Xiaomi Smartwatch Mi Smart Band 10$q$, true),
  ($q$Armado PC Gamer High End + W11 Pro ORIGINAL$q$, true),
  ($q$No Agregar Monitor$q$, true),
  ($q$Instalación Sistema Operativo$q$, true),
  ($q$TRUST GXT498W AURICULAR GAMER TRUST FORTA PS5 BLANCO$q$, false),
  ($q$Joy Con Original Nintendo Switch Azul Amarillo$q$, false),
  ($q$Consola Lenovo Legion Go S Ryzen Z2 Go 16Gb Ssd 512Gb$q$, false),
  ($q$Consola ROG Xbox Ally X AMD Ryzen AI Z2 Extreme 24GB$q$, false),
  ($q$Controlador de Juego NOVABLADE PRO Wireless para Nintendo Switch$q$, false),
  ($q$Juego Ghost of Yotei PS5 Playstation 5$q$, true),
  ($q$Tableta Gráfica Xp Pen Artist 15.6 Pro V2$q$, false),
  ($q$Botella de Tinta Epson 673 Amarilla$q$, false),
  ($q$Parlante Genius SP-U125$q$, false),
  ($q$Placa de Video GeForce RTX 5060 8GB$q$, false),
  ($q$Monitor Samsung 24 Smart$q$, false),
  ($q$Switch TP-Link 8 puertos Gigabit$q$, false),
  ($q$Gabinete Thermaltake Divider 300 TG$q$, false)
 ) t(title, expected) loop
  if public.catalog_non_pc_title(c.title) is distinct from c.expected then bad := bad || c.title || '; '; end if;
 end loop;
 assert bad = '', 'Casos distintos de TS: ' || bad;
end $$;

insert into public.products(id,name,model,category) values
 ('nonpc-console','Splatoon 2 Nintendo Switch','Switch','tarjetas-graficas'),
 ('nonpc-service','Armado PC Gamer High End','Armado','perifericos'),
 ('nonpc-headset','TRUST GXT498W AURICULAR GAMER TRUST FORTA PS5 BLANCO','Trust','perifericos'),
 ('nonpc-gpu','Placa de Video GeForce RTX 5060 8GB','5060','tarjetas-graficas');
do $$
begin
 assert not (select catalog_component from public.products where id='nonpc-console'), 'La consola sigue como componente';
 assert not (select catalog_component from public.products where id='nonpc-service'), 'El servicio sigue como componente';
 assert (select catalog_component from public.products where id='nonpc-headset'), 'El auricular dejó de ser componente';
 assert (select catalog_component from public.products where id='nonpc-gpu'), 'La placa de video dejó de ser componente';
 assert not exists(select 1 from public.products_search_lookup where id in ('nonpc-console','nonpc-service')), 'Siguen en la búsqueda';
 assert (select count(*) from public.products_search_lookup where id in ('nonpc-headset','nonpc-gpu')) = 2, 'Faltan en la búsqueda';
end $$;
rollback;
