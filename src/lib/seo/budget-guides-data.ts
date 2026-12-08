import type { HardwareCategory } from '@/lib/types';
import type { GuideSlotSpec } from '@/lib/seo/budget-guide-pricing';
import { SITE_NAME } from '@/lib/site-config';

export type BudgetGuideComponentSpec = GuideSlotSpec & {
  searchTerms: string[];
  category: HardwareCategory;
};

export type BudgetGuideDefinition = {
  slug: string;
  title: string;
  metadataTitle?: string;
  description: string;
  keywords: string[];
  budget: number;
  components: {
    cpu: BudgetGuideComponentSpec;
    gpu: BudgetGuideComponentSpec;
    ram: BudgetGuideComponentSpec;
    ssd: BudgetGuideComponentSpec;
    motherboard: BudgetGuideComponentSpec;
    psu: BudgetGuideComponentSpec;
    case: BudgetGuideComponentSpec;
  };
  productivity: Array<{ task: string; performance: string }>;
  tips: string[];
  faqs: Array<{ question: string; answer: string }>;
};

export const BUDGET_GUIDES: BudgetGuideDefinition[] = [
  {
    slug: 'pc-gamer-1-millon',
    title: 'PC Gamer de $1 millón: componentes y precios',
    metadataTitle: `PC gamer de 1 millón: componentes y precios | ${SITE_NAME}`,
    description: 'Componentes para una PC gamer de $1 millón en Argentina: Ryzen 5 5500, Arc A380 y 16 GB DDR4. Ofertas recientes, stock y costo total del armado.',
    keywords: ['pc gamer 1 millon', 'pc gamer barata argentina', 'armar pc 1 millon pesos', 'pc gaming economica'],
    budget: 1000000,
    components: {
      cpu: {
        name: 'AMD Ryzen 5 5500 con Wraith Stealth',
        exactModel: 'Ryzen 5 5500',
        requiresIncludedCooler: true,
        searchTerms: ['ryzen 5 5500'],
        category: 'procesadores',
        description: '6 núcleos / 12 hilos | AM4 | Cooler incluido en la publicación elegida',
        estimatedPrice: 185000,
      },
      gpu: {
        name: 'ASRock Intel Arc A380 Challenger ITX OC 6GB',
        exactModel: 'Challenger ITX OC',
        searchTerms: ['arc a380 challenger itx'],
        category: 'tarjetas-graficas',
        description: '6 GB GDDR6 | Gaming de entrada | Activar Resizable BAR y actualizar drivers',
        estimatedPrice: 267000,
      },
      ram: {
        name: 'Arkham 16GB DDR4 3200MHz Black (1 módulo)',
        exactModel: 'Arkham',
        searchTerms: ['arkham 16gb ddr4 3200'],
        category: 'memoria-ram',
        description: 'Un módulo de 16 GB | No es dual channel | Variante Black; la Black RGB también califica | Revisar QVL antes de ampliar',
        estimatedPrice: 205000,
      },
      ssd: {
        name: 'SSD ADATA SU650SS 512GB SATA',
        exactModel: 'SU650SS',
        searchTerms: ['adata 512gb su650ss'],
        category: 'almacenamiento',
        description: 'SATA 2,5 pulgadas | 512 GB | Requiere cable de datos y alimentación SATA',
        estimatedPrice: 121000,
      },
      motherboard: {
        name: 'ASRock B550M-HDV DDR4 AM4',
        exactModel: 'B550M-HDV',
        searchTerms: ['asrock b550m hdv'],
        category: 'motherboards',
        description: 'mATX | AM4 y DDR4 | Confirmar BIOS para Ryzen 5 5500 y Resizable BAR',
        estimatedPrice: 125000,
      },
      psu: {
        name: 'Raptor Volt 650W 80 Plus Bronze',
        exactModel: 'Volt',
        searchTerms: ['raptor volt 650w'],
        category: 'fuentes-alimentacion',
        description: '650 W | 80 Plus Bronze | Confirmar en la ficha de la tienda el PCIe de 8 pines y la alimentación SATA',
        estimatedPrice: 65000,
      },
      case: {
        name: '1st Player AU8E Black con 4 ventiladores ARGB',
        exactModel: 'AU8E',
        searchTerms: ['1st player au8e black'],
        category: 'gabinetes',
        description: 'Familia AU8: admite mATX y GPU de hasta 400 mm según el fabricante | 4 × 120 mm ARGB según publicación | Confirmar medidas de la variante AU8E',
        estimatedPrice: 66000,
      },
    },
    productivity: [
      { task: 'Office / Navegación', performance: 'Uso cotidiano con SSD y 16 GB' },
      { task: 'Photoshop', performance: 'Depende del tamaño del proyecto y sus efectos' },
      { task: 'Edición video básica', performance: 'Revisar soporte del programa y los codecs' },
      { task: 'Streaming', performance: 'Comprobar codificador, drivers y carga del juego' },
      { task: 'Programación', performance: 'Según herramientas, contenedores y memoria requerida' },
    ],
    tips: [
      'Presupuesto de referencia: El millón admite hasta un 10% de variación entre revisiones semanales o a pedido, no una cantidad que debas gastar exactamente. Sumá envío, armado, licencia y periféricos antes de pagar.',
      'Arc A380: activá Above 4G Decoding y Resizable BAR; usá arranque UEFI con CSM desactivado y drivers actuales. No garantizamos FPS ni calidad Ultra en todos los juegos.',
      'Ryzen 5 5500: requiere placa de video dedicada; conectá el monitor a la A380. La publicación elegida incluye Wraith Stealth: confirmalo con la tienda.',
      'Motherboard: pedí una BIOS que admita Ryzen 5 5500 y verificá Resizable BAR antes del armado. El procesador trabaja con PCIe 3.0 aunque la placa anuncie PCIe 4.0.',
      'RAM: este presupuesto usa un módulo Arkham de 16 GB y no dual channel. No lo vimos en una QVL; dos módulos comprados por separado no garantizan un conjunto probado.',
      'SSD SATA: permite respetar el límite. No es NVMe; verificá que la motherboard incluya cable SATA y que la fuente tenga alimentación SATA.',
      'Fuente y gabinete: confirmá el conector PCIe de 8 pines de la Raptor Volt 650W. El AU8E trae cuatro ventiladores ARGB según la publicación: confirmá su alimentación. La certificación 80 Plus mide eficiencia, no toda la calidad de una fuente.',
    ],
    faqs: [
      {
        question: '¿Se puede armar una PC gamer con 1 millón de pesos?',
        answer: 'La selección se revisó para respetar un presupuesto de referencia de $1 millón con siete componentes: Ryzen 5 5500 con cooler, Arc A380 de 6 GB, 16 GB DDR4, SSD SATA de 512 GB, motherboard B550, fuente y gabinete. Verificá que las siete ofertas sigan disponibles y el total no supere el presupuesto de referencia más el 10%; envío y servicios se suman aparte.',
      },
      {
        question: '¿Qué placa de video comprar para PC de 1 millón?',
        answer: 'La selección usa ASRock Arc A380 Challenger ITX OC de 6 GB para mantener los siete componentes dentro de la referencia de un millón más su margen editorial del 10%. Es una opción de entrada: necesita Resizable BAR y drivers adecuados. Revisá pruebas de tus juegos y no la tomes como equivalente a una RX 6600.',
      },
      {
        question: '¿Cuántos FPS puedo esperar de esta PC?',
        answer: 'No hicimos un benchmark propio de esta configuración ni prometemos una cantidad de FPS. El resultado depende del juego, resolución, ajustes, drivers y Resizable BAR. El total solo cubre los componentes disponibles; envío, armado, sistema operativo, monitor y periféricos no están incluidos.',
      },
    ],
  },
  {
    slug: 'pc-gamer-2-millones',
    title: 'PC Gamer de $2 millones: componentes y precios',
    metadataTitle: `PC gamer de 2 millones: componentes y precios | ${SITE_NAME}`,
    description: 'Componentes para una PC gamer de $2 millones en Argentina: Ryzen 7 5700, RX 9060 XT 16 GB, 16 GB DDR4 y SSD de 512 GB. Ofertas recientes y stock.',
    keywords: ['pc gamer 2 millones', 'pc gaming argentina 2m', 'pc gamer ryzen 7 5700', 'pc gamer rx 9060 xt 16gb'],
    budget: 2000000,
    components: {
      cpu: {
        name: 'AMD Ryzen 7 5700 con cooler',
        exactModel: 'Ryzen 7 5700',
        requiresIncludedCooler: true,
        referenceProductIds: [
          'rockethard-161776-procesador-amd-ryzen-7-5700-s-video-integrado-c-cooler-am4-161776',
          'cg-15474',
          'goldentechstore-procesador-amd-ryzen-7-5700-sin-video-con-cooler-am4',
        ],
        searchTerms: ['ryzen 7 5700'],
        category: 'procesadores',
        description: '8 núcleos / 16 hilos | AM4 y PCIe 3.0 | Cooler incluido en la publicación elegida',
        estimatedPrice: 295000,
      },
      gpu: {
        name: 'ASRock Radeon RX 9060 XT 16GB Challenger OC',
        exactModel: 'Challenger OC',
        searchTerms: ['rx 9060 xt 16gb challenger'],
        category: 'tarjetas-graficas',
        description: '16 GB GDDR6 | 249 mm de largo | Alimentación PCIe de 8 pines',
        estimatedPrice: 960000,
      },
      ram: {
        name: 'Merx Korei 16GB DDR4 3200MHz (1 módulo)',
        exactModel: 'Korei',
        searchTerms: ['merx korei 16gb ddr4'],
        category: 'memoria-ram',
        description: 'Un módulo UDIMM de 16 GB a 1,2 V | No es dual channel | La tienda no informa la latencia | Revisar BIOS y QVL antes de ampliar',
        estimatedPrice: 182000,
      },
      ssd: {
        name: 'SSD ADATA SU650SS 512GB SATA',
        exactModel: 'SU650SS',
        searchTerms: ['adata 512gb su650ss'],
        category: 'almacenamiento',
        description: 'SATA 2,5 pulgadas | 512 GB | Requiere cable de datos y alimentación SATA',
        estimatedPrice: 129000,
      },
      motherboard: {
        name: 'ASRock B550M-HDV DDR4 AM4',
        exactModel: 'B550M-HDV',
        searchTerms: ['asrock b550m hdv'],
        category: 'motherboards',
        description: 'mATX | AM4 y DDR4 | Ryzen 7 5700 requiere BIOS P2.10 o posterior según ASRock',
        estimatedPrice: 125000,
      },
      psu: {
        name: 'ASRock Steel Legend SL-750G 750W Gold',
        exactModel: 'Steel Legend',
        searchTerms: ['asrock 750w steel legend'],
        category: 'fuentes-alimentacion',
        description: '750 W | Modular | PCIe 6+2 y EPS 4+4 | Cable a 220 V no incluido en la publicación',
        estimatedPrice: 131000,
      },
      case: {
        name: 'Gigabyte C102 Glass Ice blanco (GB-C102GI)',
        exactModel: 'C102G',
        searchTerms: ['gigabyte c102g'],
        category: 'gabinetes',
        description: 'Mid tower para mATX | GPU hasta 410 mm y fuente hasta 200 mm | Dos ventiladores de 120 mm incluidos',
        estimatedPrice: 80000,
      },
    },
    productivity: [
      { task: 'Photoshop / Illustrator', performance: 'Depende del proyecto y las piezas finales' },
      { task: 'Edición video 1080p', performance: 'Depende del formato y la complejidad' },
      { task: 'Streaming 1080p60', performance: 'Verificar codificador y carga simultánea' },
      { task: '3D Modeling básico', performance: 'Verificar requisitos del software' },
      { task: 'Desarrollo software', performance: 'Depende del proyecto y las piezas finales' },
    ],
    tips: [
      'Presupuesto de referencia: Dos millones admite hasta un 10% de margen entre revisiones semanales o a pedido. Envío, armado, licencia y accesorios se suman aparte.',
      'CPU y uso: El Ryzen 7 5700 tiene ocho núcleos, pero no damos por hecho que sea más rápido en juegos que un Ryzen 5 5600. El Ryzen 5 5500 es una alternativa más económica: compará pruebas y costo completo para tu uso.',
      'Cooler y BIOS: La publicación elegida del 5700 incluye cooler. Pedí la B550M-HDV con BIOS P2.10 o posterior compatible; no tiene botón BIOS Flashback. Conectá el monitor a la GPU dedicada.',
      'RAM: Merx Korei es un módulo DDR4 de 16 GB, no dual channel, y la tienda no informa su latencia. No lo vimos en la QVL; revisá BIOS y una combinación probada antes de ampliar.',
      'Almacenamiento: El SSD es SATA de 512 GB, no NVMe; lo elegimos para que las siete piezas entren en el margen con la RX 9060 XT a su precio actual. El 5700 conecta la GPU por PCIe 3.0. Si necesitás más espacio, sumá un M.2 NVMe más adelante.',
      'Fuente y gabinete: RX 9060 XT Challenger OC utiliza un PCIe de 8 pines y mide 249 mm; el C102 Glass admite hasta 410 mm. Usá los cables originales de la SL-750G; la publicación no incluye cable a 220 V.',
    ],
    faqs: [
      {
        question: '¿Se puede armar una PC gamer con 2 millones de pesos?',
        answer: 'La selección combina Ryzen 7 5700 con cooler, RX 9060 XT Challenger OC de 16 GB, 16 GB DDR4, SSD SATA de 512 GB, B550M-HDV, SL-750G y gabinete Gigabyte C102 Glass. Solo considerala completa cuando las siete ofertas sean recientes y el total no exceda $2,2 millones. BIOS, cables, envío y servicios requieren comprobación antes de pagar.',
      },
      {
        question: '¿Por qué esta PC de 2 millones usa AM4 y una RX 9060 XT de 16 GB?',
        answer: 'En la revisión, AM4 permite conservar una GPU de 16 GB y siete componentes dentro del margen. A cambio usa DDR4 en un módulo y PCIe 3.0, y ofrece menos recorrido de plataforma que AM5. No es una ganadora universal: compará pruebas de tus juegos y requisitos de tus aplicaciones; AMD no ofrece CUDA.',
      },
      {
        question: '¿Cuántos FPS da una PC de 2 millones en Cyberpunk?',
        answer: 'No medimos FPS de esta configuración; consultá pruebas con versiones, ajustes y hardware comparables.',
      },
    ],
  },
  {
    slug: 'pc-gamer-3-millones',
    title: 'PC Gamer de $3 millones: componentes y precios',
    metadataTitle: `PC gamer de 3 millones: componentes y precios | ${SITE_NAME}`,
    description: 'Componentes para una PC gamer de $3 millones en Argentina: Ryzen 5 7600, RX 9060 XT de 16 GB y 16 GB DDR5. Ofertas recientes y stock por tienda.',
    keywords: ['pc gamer 3 millones', 'pc gamer rx 9060 xt 16gb', 'pc gaming argentina', 'pc gamer ddr5'],
    budget: 3000000,
    components: {
      cpu: {
        name: 'AMD Ryzen 5 7600 con Wraith Stealth',
        exactModel: 'Ryzen 5 7600',
        requiresIncludedCooler: true,
        referenceProductIds: [
          'cg-14309',
          'agrupado-procesadores-procesador-amd-ryzen-5-7600-5-1ghz-turbo-am5-wraith-stealth-cooler',
        ],
        searchTerms: ['ryzen 5 7600'],
        category: 'procesadores',
        description: '6 núcleos / 12 hilos | AM5 | Cooler incluido en la publicación elegida',
        estimatedPrice: 360000,
      },
      gpu: {
        name: 'ASRock Radeon RX 9060 XT 16GB Challenger OC',
        exactModel: 'Challenger OC',
        searchTerms: ['rx 9060 xt 16gb challenger'],
        category: 'tarjetas-graficas',
        description: '16 GB GDDR6 | 249 mm de largo | Alimentación PCIe de 8 pines',
        estimatedPrice: 960000,
      },
      ram: {
        name: 'Corsair Vengeance 16GB DDR5 5200MHz CL40 (2x8GB)',
        exactModel: 'Vengeance',
        referenceProductIds: ['gamingpoint-api-44446'],
        searchTerms: ['corsair vengeance 16gb ddr5 5200'],
        category: 'memoria-ram',
        description: 'Dos módulos de 8 GB | 5200 MHz, la velocidad que AMD especifica para el Ryzen 5 7600 | Variantes AMD EXPO o Intel XMP',
        estimatedPrice: 560000,
      },
      ssd: {
        name: 'SSD Kingston NV3 1TB NVMe Gen4',
        exactModel: 'NV3',
        searchTerms: ['kingston nv3 1tb nvme'],
        category: 'almacenamiento',
        description: 'SNV3S/1000G | 1 TB | M.2 2280 NVMe PCIe 4.0 x4 | No es SATA',
        referenceProductIds: ['cg-16872'],
        estimatedPrice: 278000,
      },
      motherboard: {
        name: 'MSI B650M GAMING WIFI AM5 DDR5',
        exactModel: 'B650M GAMING WIFI',
        referenceProductIds: ['cg-17076'],
        searchTerms: ['msi b650m gaming wifi'],
        category: 'motherboards',
        description: 'mATX | AM5 | Dos ranuras DDR5 | Wi-Fi 6E y dos M.2 PCIe 4.0',
        estimatedPrice: 215000,
      },
      psu: {
        name: 'ASRock Steel Legend 750W 80 Plus Gold modular',
        exactModel: 'Steel Legend',
        searchTerms: ['asrock 750w steel legend'],
        category: 'fuentes-alimentacion',
        description: 'SL-750G | ATX 3.1 | Modular | Usar sus cables PCIe 6+2 originales | Cable a 220 V no incluido en la publicación',
        estimatedPrice: 135000,
      },
      case: {
        name: 'Gigabyte C102 Glass Ice blanco (GB-C102GI)',
        exactModel: 'C102G',
        searchTerms: ['gigabyte c102g'],
        category: 'gabinetes',
        description: 'mATX | GPU hasta 410 mm y fuente hasta 200 mm | Dos ventiladores de 120 mm incluidos',
        estimatedPrice: 80000,
      },
    },
    productivity: [
      { task: 'Multitarea', performance: '16 GB en dos módulos; el uso real depende de las aplicaciones' },
      { task: 'Edición de video', performance: 'Revisar códecs, efectos y aceleración admitida por tu editor' },
      { task: 'Streaming', performance: 'Configurar el codificador y comprobar la carga de cada juego' },
      { task: '3D y cómputo', performance: 'GPU AMD: verificar soporte de la aplicación; no ofrece CUDA' },
    ],
    tips: [
      'Presupuesto: La referencia es de tres millones en componentes, con hasta un 10% de variación entre revisiones semanales o a pedido, no una obligación de gastar todo. Sumá envío, armado, licencia y periféricos por separado.',
      'Refrigeración: El Ryzen 5 7600 elegido incluye Wraith Stealth. No lo sustituyas por un 7600X o una publicación sin cooler sin recalcular la refrigeración.',
      'Variante de GPU: La RX 9060 XT elegida es la Challenger OC de 16 GB. Una variante de 8 GB o de otro tamaño no es la misma selección.',
      'Ampliación de RAM: El kit de 16 GB (2 × 8 GB) ocupa las dos ranuras DDR5. Bajamos de 32 a 16 GB porque los kits DDR5 de 32 GB superaban el margen en esta revisión. Para ampliar, habrá que reemplazar el kit; revisá código, QVL y BIOS antes de comprar.',
      'Configuración de memoria: El kit trabaja a 5200 MHz, la velocidad que AMD especifica para el Ryzen 5 7600. Arrancá con parámetros estándar y probá antes de activar el perfil EXPO o XMP.',
      'Cableado: Conectá la GPU con el cable PCIe 6+2 original de la SL-750G; no mezcles cables de distintas fuentes ni confundas EPS de CPU con PCIe. La publicación no incluye cable a 220 V: confirmalo y sumalo si hace falta.',
      'Espacio: La selección usa un SSD M.2, sin disco HDD. La fuente de 150 mm necesita espacio para sus cables; revisá la bandeja si agregás un HDD. El C102 Glass trae dos ventiladores de 120 mm y admite fuentes de hasta 200 mm.',
    ],
    faqs: [
      {
        question: '¿Se puede armar una PC gamer con una referencia de 3 millones?',
        answer: 'La lista necesita siete ofertas elegibles y un total dentro de la referencia más el 10% de margen. Envío, armado, licencia y periféricos se suman aparte.',
      },
      {
        question: '¿Qué placa de video incluye esta guía de 3 millones?',
        answer: 'ASRock Radeon RX 9060 XT Challenger OC de 16 GB. No presentamos todas las GPU del mismo chip como equivalentes en memoria, dimensiones o refrigeración.',
      },
      {
        question: '¿Cuántos FPS da esta PC de 3 millones?',
        answer: 'No hicimos un ensayo propio de esta configuración. Contrastá pruebas de tus juegos con resolución, calidad, drivers y hardware comparables.',
      },
    ],
  },
];

export function getBudgetGuideBySlug(slug: string): BudgetGuideDefinition | undefined {
  return BUDGET_GUIDES.find(g => g.slug === slug);
}

export function getAllBudgetGuideSlugs(): string[] {
  return BUDGET_GUIDES.map(g => g.slug);
}
