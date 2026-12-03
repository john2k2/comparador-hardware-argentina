import type { Product, ProductPrice } from '@/lib/types';
import type { BudgetGuideDefinition } from '@/lib/seo/budget-guides-data';
import { normalizeIdentityText } from '@/lib/product-identity';
import { proveOfferAttributes } from '@/lib/quality/offer-attribute-proof';

// Piezas sintéticas para el modo estable E2E: sin base local, las guías no mostraban ninguna pieza.
// Repiten la forma de producción del 02/12/2026 en la guía de $1M: cuatro de siete piezas con oferta
// (las otras tres quedan en «Qué falta») para probar el diseño de las tarjetas. Nunca se visitan sus URLs.

type StableGuideSlot = 'cpu' | 'gpu' | 'motherboard' | 'ssd';

// Parte del presupuesto de cada pieza, como en producción (181.037 + 269.999 + 124.613 + 129.200 de 1.000.000).
const BUDGET_SHARE: Record<StableGuideSlot, number> = { cpu: 0.18, gpu: 0.27, motherboard: 0.125, ssd: 0.13 };
const LISTING_IDS: Record<StableGuideSlot, number> = { cpu: 9990101, gpu: 9990102, motherboard: 9990103, ssd: 9990104 };

function stableGuideProduct(slot: StableGuideSlot, guide: BudgetGuideDefinition, observedAt: Date): Product {
  const spec = guide.components[slot];
  const listingId = LISTING_IDS[slot] + guide.budget / 1_000_000 * 10;
  // Como las publicaciones reales, la URL lleva el título: la guía exige que coincida con el modelo.
  const url = `https://compragamer.com/producto/${spec.name.replace(/[^A-Za-z0-9]+/g, '_')}_${listingId}`;
  const price = Math.round(guide.budget * BUDGET_SHARE[slot] / 100) * 100 - 1;
  const sourceIdentity = { title: spec.name, listingRef: `compragamer:id:${listingId}`, ...(spec.exactPartNumber ? { storeSku: spec.exactPartNumber } : {}) };
  // El procesador con cooler incluido necesita un dictamen exacto del título, como en el catálogo real.
  const proof = slot === 'cpu' ? proveOfferAttributes(spec.name, spec.category!, spec.name) : null;
  const offer: ProductPrice = {
    storeId: 'compragamer', storeName: 'CompraGamer', price, url, stock: 'in-stock', installment: null,
    lastUpdated: observedAt, priceCondition: 'special', sourceIdentity,
    ...(proof ? { identityReview: { version: 1, status: 'consistent', reason: 'exact-attributes', reviewedAt: observedAt.toISOString(),
      model: null, confidence: null, sourceIdentity, subject: { name: normalizeIdentityText(spec.name), category: spec.category!, url }, proof } } : {}),
  } as ProductPrice;
  return {
    id: `fixture-guia-${guide.slug}-${slot}`, name: spec.name, category: spec.category!, brand: spec.name.split(' ')[0], model: spec.exactModel ?? spec.name,
    description: spec.description, specs: spec.exactPartNumber ? { SKU: spec.exactPartNumber } : {}, prices: [offer],
    lowestPrice: price, highestPrice: price, averagePrice: price, createdAt: observedAt, updatedAt: observedAt,
  };
}

/** Catálogo sintético de una guía: ofertas recién observadas para procesador, placa de video, motherboard y almacenamiento. */
export function getStableGuideProducts(guide: BudgetGuideDefinition): Product[] {
  const observedAt = new Date();
  return (Object.keys(BUDGET_SHARE) as StableGuideSlot[]).map((slot) => stableGuideProduct(slot, guide, observedAt));
}
