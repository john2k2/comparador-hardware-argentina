import 'server-only';
import { getServerSupabaseServiceClient } from '@/lib/server/supabase-server';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';
import { loadGuideCatalogProducts } from '@/lib/seo/guide-catalog';
import { readProductByIdFromDatabase } from '@/lib/persistence/product-read';
import { reviewProductOffers } from '@/lib/ai/review-product-offers';
import { buildPriceStateSignature } from '@/lib/persistence/product-write-dedupe';
import { needsIdentityReview } from '@/lib/quality/offer-identity';
import { isOfferFresh } from '@/lib/price-freshness';
import { sourceHttpMetrics } from '@/lib/scrapers/source-http';
import { fetchKnownOffer, createKnownOfferContext } from './on-demand/worker';
import type { RefreshItemResult, RefreshTarget } from './on-demand/contracts';
import { nextPriorityTargets, planGuideGroups, planSampleTargets, targetKey, PRIORITY_MAX_GUIDE_OFFERS, PRIORITY_MAX_SAMPLE_OFFERS, type PriorityGroup } from './priority-planning';
import type { Product } from '@/lib/types';
import { loadPriorityDemandPlan, PRIORITY_MAX_DEMAND_OFFERS, PRIORITY_DEMAND_MAX_MS, PRIORITY_DEMAND_REQUEST_RESERVE_MS } from './demand-planning';
import { BUILDER_RAM_REFERENCES, planBuilderRamTargets } from './builder-ram-planning';
import sample from '../../../docs/reports/crecimiento-2026-09-12/G02-MUESTRA-PRIORITARIA.json';

const MAX_RUN_MS = 18 * 60_000;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
type DemandSummary = { source: 'search-request-signal'; status: 'completed' | 'deferred' | 'failed';
  demands: number; products: string[]; groups: number; attempted: number; observed: number; comparable: number;
  limitReached: boolean; failureCode?: string };

type PolicyRow = { product_id: string; store_id: string; url: string; reason: string };
type PolicyClient = { from: (table: string) => { select: (columns: string) => { in: (column: string, values: string[]) =>
  PromiseLike<{ data: unknown; error: unknown }> } } };
const POLICY_CHUNK = 50;

/**
 * Las guías no deben gastar sus tres lecturas por pieza en publicaciones que la cola ya retiró
 * ("no publicadas") ni en tiendas pausadas: sin esto la pieza reintenta las mismas fichas muertas
 * hasta 30 días y nunca llega a una alternativa viva. Sólo afecta el plan de lectura, no la guía.
 * Si la política no se puede leer, el plan queda como antes.
 */
export async function withoutRetiredGuideOffers(client: unknown, catalog: Product[], skipped: { unlisted: number; inactiveStore: number }): Promise<Product[]> {
  const ids = [...new Set(catalog.map(product => product.id))];
  if (!ids.length || typeof (client as PolicyClient)?.from !== 'function') return catalog;
  const rows: PolicyRow[] = [];
  try {
    for (let offset = 0; offset < ids.length; offset += POLICY_CHUNK) {
      const { data, error } = await (client as PolicyClient).from('catalog_refresh_policy')
        .select('product_id,store_id,url,reason').in('product_id', ids.slice(offset, offset + POLICY_CHUNK));
      if (error || !Array.isArray(data)) return catalog;
      rows.push(...data as PolicyRow[]);
    }
  } catch { return catalog; }
  // Sin filas no hay evidencia de nada: no vaciar el plan.
  if (!rows.length) return catalog;
  // Por producto y tienda (no por URL): una URL normalizada distinta no debe vaciar el plan.
  const activeStores = new Set(rows.map(row => row.store_id));
  const live = new Set(rows.filter(row => row.reason !== 'unlisted').map(row => `${row.product_id}\u0000${row.store_id}`));
  const listed = new Set(rows.map(row => `${row.product_id}\u0000${row.store_id}`));
  return catalog.map(product => {
    const prices = product.prices.filter(price => {
      const pair = `${product.id}\u0000${price.storeId}`;
      // La vista sólo lista ofertas de tiendas activas: una tienda sin ninguna fila está pausada.
      if (!activeStores.has(price.storeId)) { skipped.inactiveStore++; return false; }
      if (listed.has(pair) && !live.has(pair)) { skipped.unlisted++; return false; }
      return true;
    });
    return prices.length === product.prices.length ? product : { ...product, prices };
  });
}

export async function runPriorityRefresh(includeSample: boolean) {
  const client = getServerSupabaseServiceClient();
  if (!client) throw new Error('PRIORITY_DATABASE_UNAVAILABLE');
  const supabase = client;
  // También cubre ejecuciones manuales o procesos distintos del mismo runner.
  const gate = await supabase.rpc('check_api_rate_limit', {
    p_bucket_key: 'catalog-priority-refresh-30m', p_limit: 1, p_window_seconds: 1800,
  });
  if (gate.error) throw new Error('PRIORITY_GATE_FAILED');
  if (typeof gate.data?.allowed !== 'boolean') throw new Error('PRIORITY_GATE_INVALID_RESPONSE');
  if (!gate.data.allowed) return { source: 'priority-known-offers', status: 'deferred', includeSample,
    reason: 'PRIORITY_REFRESH_DEFERRED', finishedAt: new Date().toISOString(),
    ...(Number.isSafeInteger(gate.data.retryAfterSeconds) && gate.data.retryAfterSeconds > 0
      && gate.data.retryAfterSeconds <= 1800 ? { retryAfterSeconds: gate.data.retryAfterSeconds } : {}) };
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const products = new Map<string, Product>();
  const groups: PriorityGroup[] = [];
  const skipped = { unlisted: 0, inactiveStore: 0 };
  for (const guide of BUDGET_GUIDES) {
    const catalog = await loadGuideCatalogProducts(guide);
    catalog.forEach(product => products.set(product.id, product));
    const plannable = await withoutRetiredGuideOffers(supabase, catalog, skipped);
    groups.push(...planGuideGroups(guide, plannable, started));
  }
  const context = createKnownOfferContext();
  const attempted = new Set<string>();
  const results: RefreshItemResult[] = [];
  let deadlineReached = false;
  let demandBudgetReached = false;

  async function refreshBatch(targets: RefreshTarget[], demandDeadline?: number) {
    const observations = [];
    for (const target of targets) {
      if (attempted.has(targetKey(target))) continue;
      if (demandDeadline !== undefined) {
        if (Date.now() + PRIORITY_DEMAND_REQUEST_RESERVE_MS > demandDeadline) { demandBudgetReached = true; break; }
      } else if (Date.now() - started >= MAX_RUN_MS) { deadlineReached = true; break; }
      attempted.add(targetKey(target));
      const product = products.get(target.productId);
      const observed = product ? await fetchKnownOffer(product, target, started, context).catch(() => null) : null;
      if (observed) observations.push({ ...observed, target });
      else results.push({ ...target, state: 'failed', observedAt: null, comparable: false, failureReason: context.failures.get(target.url) });
      await wait(2_000);
    }
    const reviewable = observations.filter(item => item.price.identityReview?.reason !== 'explicit-conflict');
    const reviewed = await reviewProductOffers(reviewable.map(item => item.product), { authorizedRefresh: true,
      sourceTitles: Object.fromEntries(reviewable.map(item => [item.price.url, item.sourceTitle])) });
    for (const item of observations) {
      const index = reviewable.indexOf(item);
      const price = index < 0 ? item.price : reviewed[index].prices[0];
      const state = { price: price.price, original_price: price.originalPrice ?? null, stock: price.stock,
        installment_count: price.installment?.count ?? null, installment_amount: price.installment?.amount ?? null };
      const { data, error } = await supabase.rpc('persist_verified_priority_offer', {
        p_product_id: item.target.productId, p_store_id: item.target.storeId, p_url: item.target.url,
        p_price: state.price, p_original_price: state.original_price, p_stock: state.stock,
        p_installment_count: state.installment_count, p_installment_amount: state.installment_amount,
        p_run_started_at: startedAt, p_observed_at: new Date(price.lastUpdated).toISOString(),
        p_review: price.identityReview ?? null, p_signature: buildPriceStateSignature(state),
        p_source_identity: price.sourceIdentity ?? null, p_price_condition: price.priceCondition ?? (price.storeId === 'compragamer' ? 'special' : 'unspecified'),
      });
      const persisted = !error && data === true;
      results.push({ ...item.target, state: !persisted ? 'failed' : price.stock === 'out-of-stock' ? 'unavailable' : 'updated',
        observedAt: persisted ? new Date(price.lastUpdated).toISOString() : null,
        sourceIdentity: price.sourceIdentity,
        comparable: persisted && ['in-stock', 'low-stock'].includes(price.stock) && price.price > 0
          && isOfferFresh(price.lastUpdated) && !needsIdentityReview(price, item.product) });
    }
  }

  let guideAttempts = 0;
  for (let round = 0; round < 3 && !deadlineReached; round++) {
    const next = nextPriorityTargets(groups, attempted, results).slice(0, PRIORITY_MAX_GUIDE_OFFERS - guideAttempts);
    if (!next.length) break;
    for (let offset = 0; offset < next.length && !deadlineReached; offset += 8) await refreshBatch(next.slice(offset, offset + 8));
    guideAttempts += next.length;
  }
  let sampleRequested = 0;
  let sampleTruncated = false;
  if (includeSample && !deadlineReached) {
    const sampleProducts = [];
    for (const selected of sample.products) {
      const product = await readProductByIdFromDatabase(selected.id);
      if (!product || product.category !== selected.category) throw new Error('PRIORITY_SAMPLE_CHANGED');
      products.set(product.id, product); sampleProducts.push(product);
    }
    const candidates = planSampleTargets(sampleProducts).filter(target => !attempted.has(targetKey(target)));
    sampleRequested = candidates.length;
    sampleTruncated = candidates.length > PRIORITY_MAX_SAMPLE_OFFERS;
    for (let offset = 0; offset < Math.min(candidates.length, PRIORITY_MAX_SAMPLE_OFFERS) && !deadlineReached; offset += 8) {
      await refreshBatch(candidates.slice(offset, Math.min(offset + 8, PRIORITY_MAX_SAMPLE_OFFERS)));
    }
  }
  // Guías y muestra conservan su presupuesto: la señal pública sólo usa remanente.
  const demand: DemandSummary = { source: 'search-request-signal', status: 'deferred', demands: 0,
    products: [], groups: 0, attempted: 0, observed: 0, comparable: 0, limitReached: false };
  const demandDeadline = Math.min(started + MAX_RUN_MS, Date.now() + PRIORITY_DEMAND_MAX_MS);
  const demandResultStart = results.length;
  const demandAttemptStart = attempted.size;
  const critical = { attempted: attempted.size, observed: results.filter(result => result.observedAt).length,
    comparable: results.filter(result => result.comparable).length };
  if (!deadlineReached && Date.now() + PRIORITY_DEMAND_REQUEST_RESERVE_MS <= demandDeadline) {
    let stage: 'read' | 'refresh' = 'read';
    try {
      const plan = await loadPriorityDemandPlan(Date.now(), () => Date.now() + PRIORITY_DEMAND_REQUEST_RESERVE_MS <= demandDeadline);
      plan.products.forEach(product => products.set(product.id, product));
      demand.demands = plan.demands; demand.products = plan.products.map(product => product.id); demand.groups = plan.groups.length;
      stage = 'refresh';
      for (let round = 0; round < 3 && !demandBudgetReached; round++) {
        const remaining = PRIORITY_MAX_DEMAND_OFFERS - (attempted.size - demandAttemptStart);
        const next = nextPriorityTargets(plan.groups, attempted, results).slice(0, remaining);
        if (!next.length) break;
        // Guardar cada observación antes de admitir otro destino; no acumular ocho ACK.
        for (const target of next) {
          if (demandBudgetReached) break;
          await refreshBatch([target], demandDeadline);
          if (Date.now() >= demandDeadline) demandBudgetReached = true;
        }
      }
      demand.limitReached = attempted.size - demandAttemptStart >= PRIORITY_MAX_DEMAND_OFFERS;
      demand.status = plan.deferred || demandBudgetReached || demand.limitReached ? 'deferred' : 'completed';
    } catch {
      // Error DB/revisión/guardado no es cola vacía; conservar lo ya confirmado.
      demand.status = 'failed'; demand.failureCode = stage === 'read' ? 'PRIORITY_DEMAND_READ_FAILED' : 'PRIORITY_DEMAND_REFRESH_FAILED';
    }
  }
  const demandResults = results.slice(demandResultStart);
  demand.attempted = attempted.size - demandAttemptStart;
  demand.observed = demandResults.filter(result => result.observedAt).length;
  demand.comparable = demandResults.filter(result => result.comparable).length;
  // Referencias acotadas del armador: sólo usan tiempo remanente y no acreditan G02.
  const builderRam: { status: 'completed' | 'deferred' | 'failed'; requested: number; attempted: number;
    observed: number; comparable: number; missing: string[]; failureCode?: string } = {
    status: 'deferred', requested: 0, attempted: 0, observed: 0, comparable: 0, missing: [],
  };
  if (Date.now() + PRIORITY_DEMAND_REQUEST_RESERVE_MS <= started + MAX_RUN_MS) {
    const before = attempted.size;
    let planned: RefreshTarget[] = [];
    try {
      const references: Product[] = [];
      for (const reference of BUILDER_RAM_REFERENCES) {
        const product = await readProductByIdFromDatabase(reference.id);
        if (product) references.push(product);
      }
      const plan = planBuilderRamTargets(references);
      planned = plan.targets;
      references.forEach(product => products.set(product.id, product));
      builderRam.requested = plan.targets.length; builderRam.missing = plan.missing;
      for (const target of plan.targets) {
        if (Date.now() + PRIORITY_DEMAND_REQUEST_RESERVE_MS > started + MAX_RUN_MS) break;
        await refreshBatch([target]);
      }
      const selected = new Set(plan.targets.map(targetKey));
      const found = results.filter(result => selected.has(targetKey(result)));
      builderRam.attempted = attempted.size - before;
      builderRam.observed = found.filter(result => result.observedAt).length;
      builderRam.comparable = found.filter(result => result.comparable).length;
      // Que la tienda deje de listar una referencia ("no-observation") es una
      // ausencia normal, no un fallo de la fuente: queda pendiente sin tumbar el run.
      const sourceFailure = found.some(result => result.state === 'failed'
        && Boolean(result.failureReason) && result.failureReason !== 'no-observation');
      const unobserved = found.some(result => result.state === 'failed');
      builderRam.status = plan.missing.length || sourceFailure ? 'failed'
        : unobserved || found.length < plan.targets.length ? 'deferred' : 'completed';
    } catch {
      builderRam.status = 'failed'; builderRam.failureCode = 'BUILDER_RAM_REFRESH_FAILED';
    } finally {
      const selected = new Set(planned.map(targetKey));
      const found = results.filter(result => selected.has(targetKey(result)));
      builderRam.attempted = attempted.size - before;
      builderRam.observed = found.filter(result => result.observedAt).length;
      builderRam.comparable = found.filter(result => result.comparable).length;
    }
  }
  const missingGuideSlots = groups.filter(group => !group.covered && !results.some(result => result.comparable
    && group.targets.some(target => targetKey(target) === targetKey(result)))).map(group => group.key);
  return { source: 'priority-known-offers', status: demand.status === 'failed' || builderRam.status === 'failed' ? 'failed' : 'completed',
    startedAt, finishedAt: new Date().toISOString(), includeSample, demand, critical, builderRam,
    attempted: attempted.size, observed: results.filter(result => result.observedAt).length,
    comparable: results.filter(result => result.comparable).length, missingGuideSlots, skippedGuideOffers: skipped, sampleRequested,
    sampleTruncated, deadlineReached, results, sourceHttp: sourceHttpMetrics(), sharedListingReads: context.sharedReads };
}
