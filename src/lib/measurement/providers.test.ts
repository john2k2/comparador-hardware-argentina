import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocked = vi.hoisted(() => ({ client: vi.fn(), rpc: vi.fn(), operations: vi.fn(), eneba: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseServiceClient: mocked.client }));
vi.mock('@/lib/telemetry/operational-metrics', () => ({ getOperationalMetricsSnapshot: mocked.operations }));
vi.mock('@/lib/eneba/pilot', async (original) => ({ ...await original<typeof import('@/lib/eneba/pilot')>(), readEnebaSnapshot: mocked.eneba }));
vi.mock('./credentials', async (original) => ({ ...await original<typeof import('./credentials')>(), loadConnectionSecrets: async () => ({
  google: process.env.MEASUREMENT_GOOGLE_REFRESH_TOKEN ? { clientId: 'fixture-client', clientSecret: 'fixture-secret', refreshToken: process.env.MEASUREMENT_GOOGLE_REFRESH_TOKEN, scopes: ['https://www.googleapis.com/auth/analytics.readonly', 'https://www.googleapis.com/auth/webmasters.readonly', 'https://www.googleapis.com/auth/adsense.readonly', 'https://www.googleapis.com/auth/adwords'] } : null,
  cloudflare: process.env.MEASUREMENT_CLOUDFLARE_TOKEN ? { token: process.env.MEASUREMENT_CLOUDFLARE_TOKEN, accountId: process.env.MEASUREMENT_CLOUDFLARE_ACCOUNT_ID, worker: 'comparador-hardware-argentina' } : null,
  database: process.env.MEASUREMENT_SUPABASE_ACCESS_TOKEN ? { token: process.env.MEASUREMENT_SUPABASE_ACCESS_TOKEN, projectId: 'zyiyziubpcpgoqlkcrie' } : null,
  ads: process.env.MEASUREMENT_GOOGLE_ADS_DEVELOPER_TOKEN ? { developerToken: process.env.MEASUREMENT_GOOGLE_ADS_DEVELOPER_TOKEN, customerId: '5796164752' } : null,
}) }));
import { loadConnectionSecrets } from './credentials';
import { createProviderReader, getConnection, ProviderReadError } from './providers';
const now = new Date('2026-10-05T23:00:00Z');

function authorizeGoogle() {
  vi.stubEnv('MEASUREMENT_GOOGLE_CLIENT_ID', 'fixture-client');
  vi.stubEnv('MEASUREMENT_GOOGLE_CLIENT_SECRET', 'private-fixture-secret');
  vi.stubEnv('MEASUREMENT_GOOGLE_REFRESH_TOKEN', 'private-fixture-refresh');
}
type GaReport = Record<string, unknown>;
function mockGaReports(change: (report: GaReport, dimensions: string[]) => void = () => {}) {
  authorizeGoogle();
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).includes('/token')) return Response.json({ access_token: 'only-on-server' });
    const body = JSON.parse(String(init?.body));
    const dimensions = (body.dimensions ?? []).map((item: { name: string }) => item.name);
    const report: GaReport = { metricHeaders: body.metrics, dimensionHeaders: body.dimensions, metadata: { timeZone: 'America/Buenos_Aires' } };
    change(report, dimensions);
    return Response.json(report);
  });
}
describe('consultas privadas de las fuentes', () => {
  it('distingue autorización Google rechazada de configuración inválida sin revelar el cuerpo', async () => {
    authorizeGoogle();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'invalid_grant', error_description: 'private-fixture-refresh' }, { status: 400 })));
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'needs_setup', message: expect.stringContaining('Volvé a autorizar') });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'invalid_client', error_description: 'private-fixture-secret' }, { status: 400 })));
    const error = await createProviderReader(now)('ga4').catch(error => error);
    expect(error).toMatchObject({ kind: 'error', message: expect.stringContaining('configuración del cliente') });
    expect(error.message).not.toContain('private-fixture');
  });
  beforeEach(() => {
    vi.stubEnv('MEASUREMENT_GOOGLE_CLIENT_ID', ''); vi.stubEnv('MEASUREMENT_GOOGLE_CLIENT_SECRET', ''); vi.stubEnv('MEASUREMENT_GOOGLE_REFRESH_TOKEN', '');
    vi.stubEnv('MEASUREMENT_CLOUDFLARE_TOKEN', ''); vi.stubEnv('MEASUREMENT_CLOUDFLARE_ACCOUNT_ID', '');
    const query = { select: vi.fn(), eq: vi.fn(), gt: vi.fn(), order: vi.fn(), limit: vi.fn(), abortSignal: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: { payload: {}, expires_at: '2026-10-06T00:00:00Z' }, error: null }) };
    for (const key of ['select', 'eq', 'gt', 'order', 'limit', 'abortSignal'] as const) query[key].mockReturnValue(query);
    mocked.client.mockReturnValue({ rpc: mocked.rpc, from: () => query }); mocked.rpc.mockReturnValue({ abortSignal: async () => ({ data: null, error: null }) });
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('no confunde la autorización de Codex con una conexión de la página', async () => {
    expect(getConnection('ga4', await loadConnectionSecrets()).state).toBe('needs_setup');
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'needs_setup' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('no devuelve cero si una API falla o entrega un informe vacío inválido', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ access_token: 'only-on-server' })).mockResolvedValue(Response.json({}));
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error' });
  });
  it('Search Console: lee las páginas y búsquedas con más clics, sin la URL base', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'only-on-server' });
      const body = JSON.parse(String(init?.body));
      if (!body.dimensions) return Response.json({ responseAggregationType: 'byProperty', rows: [{ clicks: 278, impressions: 10265, ctr: 0.0271, position: 7.7 }] });
      const key = body.dimensions[0] === 'page' ? 'https://www.comparador-hardware.com.ar/product/rtx-5060' : 'rtx 5060 precio';
      return Response.json({ rows: [{ keys: [key], clicks: 12, impressions: 800, ctr: 0.015, position: 6.2 }] });
    });
    const reading = await createProviderReader(now)('search-console');
    expect(reading.metrics).toMatchObject({ clicks: 278, impressions: 10265 });
    expect(reading.searchPages).toEqual([{ label: '/product/rtx-5060', clicks: 12, impressions: 800, ctr: 1.5, position: 6.2 }]);
    expect(reading.searchQueries?.[0]).toMatchObject({ label: 'rtx 5060 precio', clicks: 12 });
    // La página tiene 800 impresiones y CTR 1,5 %: se leen sus búsquedas, filtradas por la URL completa.
    expect(reading.searchPageQueries).toEqual([{ label: '/product/rtx-5060 · rtx 5060 precio', clicks: 12, impressions: 800, ctr: 1.5, position: 6.2 }]);
    const filtered = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('webmasters')).map(([, init]) => JSON.parse(String(init?.body))).find((body) => body.dimensionFilterGroups);
    expect(filtered.dimensionFilterGroups[0].filters[0]).toEqual({ dimension: 'page', operator: 'equals', expression: 'https://www.comparador-hardware.com.ar/product/rtx-5060' });
  });
  it('comparte la renovación de Google y acepta ceros de informes válidos sin filtrar secretos', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'only-on-server' });
      if (String(url).includes('webmasters')) return Response.json({ responseAggregationType: 'byProperty' });
      const body = JSON.parse(String(init?.body));
      return Response.json({ metricHeaders: body.metrics, dimensionHeaders: body.dimensions, metadata: { timeZone: 'America/Buenos_Aires' } });
    });
    const reader = createProviderReader(now);
    const readings = await Promise.all([reader('ga4'), reader('search-console')]);
    expect(readings[0].metrics).toMatchObject({ users: 0, outboundClicks: 0 });
    expect(readings[1].metrics).toMatchObject({ clicks: 0, position: null });
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/token'))).toHaveLength(1);
    expect(JSON.stringify(readings)).not.toMatch(/only-on-server|private-fixture/);
  });
  it.each(['overview', 'eventName', 'date', 'sessionSourceMedium'].flatMap((report) =>
    ['subjectToThresholding', 'dataLossFromOtherRow'].map((flag) => ({ report, flag }))))('rechaza $report con $flag incluso si Google omite sus filas', async ({ report: target, flag }) => {
    mockGaReports((report, dimensions) => {
      if ((dimensions[0] ?? 'overview') === target) report.metadata = { timeZone: 'America/Buenos_Aires', [flag]: true };
    });
    await expect(createProviderReader(now)('ga4')).rejects.toBeInstanceOf(ProviderReadError);
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error', message: expect.stringContaining('Se conserva el dato anterior') });
  });
  it.each([
    { rowCount: 1 },
    { rowCount: 1, rows: [] },
    { rowCount: -1 },
    { rowCount: null },
    { rowCount: '1' },
    { rowCount: 1.5 },
    { rows: [{ metricValues: [{ value: '12' }] }] },
    { rowCount: 1, rows: [{ metricValues: [{ value: '12' }] }] },
    { rowCount: 1, rows: [{ metricValues: [{ value: '12' }, { value: '4' }], dimensionValues: [] }] },
  ])('rechaza un informe de eventos incompleto sin convertirlo en cero: %j', async (incomplete) => {
    mockGaReports((report, dimensions) => { if (dimensions[0] === 'eventName') Object.assign(report, incomplete); });
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error' });
  });
  it.each([
    { dataTruncationReasons: ['DATA_TRUNCATION_REASON_UNSPECIFIED'] },
    { samplingMetadatas: [{ samplesReadCount: '100', samplingSpaceSize: '1000' }] },
    { dataTruncationReasons: 'invalid' },
    { samplingMetadatas: {} },
  ])('no presenta como completo un informe truncado, muestreado o con metadatos inválidos: %j', async (limitations) => {
    mockGaReports((report, dimensions) => {
      if (dimensions[0] === 'eventName') report.metadata = { timeZone: 'America/Buenos_Aires', ...limitations };
    });
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error' });
  });
  it('valida metadatos y encabezados en los informes secundarios', async () => {
    mockGaReports((report, dimensions) => { if (dimensions[0] === 'date') delete report.metadata; });
    await expect(createProviderReader(now)('ga4')).rejects.toThrow('zona horaria');
    mockGaReports((report, dimensions) => { if (dimensions[0] === 'eventName') delete report.dimensionHeaders; });
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error' });
    mockGaReports((report, dimensions) => { if (dimensions[0] === 'sessionSourceMedium') report.metadata = { timeZone: 'America/Buenos_Aires', subjectToThresholding: 'false' }; });
    await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error' });
  });
  it('acepta un informe completo con cifras positivas y cero real para eventos ausentes', async () => {
    mockGaReports((report, dimensions) => {
      report.metadata = { timeZone: 'America/Buenos_Aires', subjectToThresholding: false, dataLossFromOtherRow: false };
      if (dimensions.length === 0) Object.assign(report, { rowCount: 1, rows: [{ metricValues: ['12', '15', '30', '10'].map(value => ({ value })) }] });
      if (dimensions[0] === 'eventName') Object.assign(report, { rowCount: 1, rows: [{ dimensionValues: [{ value: 'outbound_store_click' }], metricValues: [{ value: '5' }, { value: '3' }] }] });
    });
    const result = await createProviderReader(now)('ga4');
    expect(result.metrics).toMatchObject({ users: 12, sessions: 15, views: 30, outboundClicks: 5, outboundUsers: 3, budgets: 0 });
  });
  it('acepta ceros explícitos y los ocho canales pedidos sin exigir todos los canales', async () => {
    mockGaReports((report, dimensions) => {
      Object.assign(report, { rowCount: 0, rows: [] });
      if (dimensions[0] === 'sessionSourceMedium') Object.assign(report, { rowCount: 12, rows: Array.from({ length: 8 }, (_, index) => ({ dimensionValues: [{ value: `channel-${index}` }], metricValues: [{ value: '1' }] })) });
    });
    const result = await createProviderReader(now)('ga4');
    expect(result.metrics.users).toBe(0);
    expect(result.breakdown).toHaveLength(8);
  });
  it('consulta etapas y usuarios sin sumar personas ni inventar detalle histórico del armador', async () => {
    mockGaReports((report, dimensions) => {
      if (dimensions[0] === 'eventName') Object.assign(report, {
        rowCount: 4, rows: [
          ['search', '8', '2'], ['comparison_result', '3', '1'],
          ['pc_builder_action', '17', '3'], ['generate_pc_budget', '2', '1'],
        ].map(([name, count, users]) => ({ dimensionValues: [{ value: name }], metricValues: [{ value: count }, { value: users }] })),
      });
    });
    const result = await createProviderReader(now)('ga4');
    expect(result.metrics).toMatchObject({ searchEvents: 8, searchUsers: 2, comparisonEvents: 3,
      comparisonUsers: 1, builderActionEvents: 17, builderActionUsers: 3, budgetSuggestionEvents: 2,
      budgetSuggestionUsers: 1, productViewEvents: 0, builderSavedEvents: null, builderCompleteActionUsers: null });
    const request = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes(':runReport')).map(([, init]) => init?.body && JSON.parse(String(init.body)))
      .find(body => body?.dimensions?.[0]?.name === 'eventName');
    expect(request.dimensionFilter.filter.inListFilter.values).toEqual(expect.arrayContaining([
      'search', 'view_item', 'comparison_result', 'comparison_product_open', 'pc_builder_action',
      'pc_builder_share_link', 'pc_builder_share_whatsapp', 'pc_builder_download', 'pc_builder_complete_action',
    ]));
  });
  it('conserva usuarios únicos por acción y separa acciones completas de guardados parciales', async () => {
    mockGaReports((report, dimensions) => {
      if (dimensions[0] === 'eventName') Object.assign(report, {
        rowCount: 3, rows: [['pc_builder_saved', '4', '2'], ['pc_builder_complete_action', '1', '1'], ['pc_builder_action', '9', '3']]
          .map(([name, count, users]) => ({ dimensionValues: [{ value: name }], metricValues: [{ value: count }, { value: users }] })),
      });
    });
    expect((await createProviderReader(now)('ga4')).metrics).toMatchObject({ builderSavedEvents: 4,
      builderSavedUsers: 2, builderCompleteActionEvents: 1, builderCompleteActionUsers: 1,
      builderDownloadEvents: 0, builderActionEvents: 9, builderActionUsers: 3 });
  });
  it('rechaza truncamiento de eventos o días y filas faltantes dentro del ranking de canales', async () => {
    for (const [dimension, rowCount, returned] of [['eventName', 101, 100], ['date', 8, 7], ['sessionSourceMedium', 12, 7]] as const) {
      mockGaReports((report, dimensions) => {
        if (dimensions[0] === dimension) Object.assign(report, { rowCount, rows: Array.from({ length: returned }, () => ({ dimensionValues: [{ value: 'fixture' }], metricValues: [{ value: '1' }, ...(dimension === 'eventName' ? [{ value: '1' }] : [])] })) });
      });
      await expect(createProviderReader(now)('ga4')).rejects.toMatchObject({ kind: 'error' });
    }
  });
  it('mantiene los errores de permisos sin exponer el cuerpo privado de la API', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ access_token: 'private' })).mockResolvedValue(Response.json({ error: 'private secret' }, { status: 403 }));
    await expect(createProviderReader(now)('search-console')).rejects.toThrow('La cuenta rechazó');
  });
  it('usa la autorización de cada cuenta sin sustituir la de Analytics y Search Console', async () => {
    const settings = {
      google: { clientId: 'main-client', clientSecret: 'main-secret', refreshToken: 'main-refresh', scopes: ['https://www.googleapis.com/auth/analytics.readonly', 'https://www.googleapis.com/auth/webmasters.readonly'] },
      adsenseGoogle: { clientId: 'adsense-client', clientSecret: 'adsense-secret', refreshToken: 'adsense-refresh', scopes: ['https://www.googleapis.com/auth/adsense.readonly'] },
      cloudflare: null, database: null, ads: null,
    };
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).includes('/token')) return Response.json({ access_token: new URLSearchParams(String(init?.body)).get('refresh_token') === 'main-refresh' ? 'main-access' : 'adsense-access' });
      const authorization = new Headers(init?.headers).get('authorization');
      if (String(url).includes('webmasters')) { expect(authorization).toBe('Bearer main-access'); return Response.json({ responseAggregationType: 'byProperty' }); }
      expect(authorization).toBe('Bearer adsense-access');
      if (String(url).includes('/sites')) return Response.json({ sites: [{ domain: 'comparador-hardware.com.ar', state: 'GETTING_READY' }] });
      return Response.json({ startDate: { year: 2026, month: 9, day: 28 }, endDate: { year: 2026, month: 10, day: 4 }, headers: [{ name: 'ESTIMATED_EARNINGS', currencyCode: 'ARS' }], totals: { cells: [{ value: '12.50' }] } });
    });
    const reader = createProviderReader(now, settings);
    const readings = await Promise.all([reader('search-console'), reader('adsense')]);
    expect(readings[1].metrics.earningsARS).toBe(12.5);
    expect(settings.google.refreshToken).toBe('main-refresh');
    expect(getConnection('ga4', settings).state).toBe('ready');
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/token'))).toHaveLength(2);
    expect(JSON.stringify(readings)).not.toMatch(/main-access|adsense-access|main-refresh|adsense-refresh/);
  });
  it('lee observaciones reales de componentes, sin sumar mantenimiento ni disparar refresh', async () => {
    mocked.rpc.mockReturnValue({ abortSignal: async () => ({ data: [
      { reason: 'components', store_id: 'a', total: 100, observed_24h: 10, observed_3h: 3, never_attempted: 5 },
      { reason: 'maintenance', store_id: 'a', total: 900, observed_24h: 800 },
    ], error: null }) });
    const result = await createProviderReader(now)('catalog');
    expect(result.metrics).toMatchObject({ total: 100, observed24h: 10 });
    expect(mocked.rpc).toHaveBeenCalledWith('catalog_refresh_coverage');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('mide componentes con stock y no saca a los agotados espaciados del total', async () => {
    mocked.rpc.mockReturnValue({ abortSignal: async () => ({ data: [
      { reason: 'components', store_id: 'a', total: 100, observed_24h: 60, observed_3h: 5, never_attempted: 0, stock_total: 40, stock_observed_24h: 30, stock_observed_3h: 4, out_of_stock_total: 45, stock_unknown: 15 },
      { reason: 'unavailable', store_id: 'a', total: 50, observed_24h: 10, observed_3h: 1, never_attempted: 0, stock_total: 0, stock_observed_24h: 0, stock_observed_3h: 0, out_of_stock_total: 50, stock_unknown: 0 },
      { reason: 'components', store_id: 'b', total: 10, observed_24h: 2, observed_3h: 0, never_attempted: 1, stock_total: 10, stock_observed_24h: 2, stock_observed_3h: 0, out_of_stock_total: 0, stock_unknown: 0 },
      { reason: 'maintenance', store_id: 'a', total: 900, observed_24h: 800, stock_total: 900, stock_observed_24h: 800 },
      // Las no publicadas no entran al denominador, pero se cuentan aparte.
      { reason: 'unlisted', store_id: 'a', total: 70, observed_24h: 0, stock_total: 70, stock_observed_24h: 0 },
    ], error: null }) });
    const result = await createProviderReader(now)('catalog');
    expect(result.metrics).toEqual({ stockTotal: 50, stockObserved24h: 32, stockObserved3h: 4, outOfStockTotal: 95, stockUnknown: 15, unlistedTotal: 70, total: 160, observed24h: 72, observed3h: 6, neverAttempted: 1, stores: 2 });
    expect(result.breakdown).toEqual([{ label: 'b', value: 20 }, { label: 'a', value: 75 }]);
  });
  it('sin la migración de stock no inventa la meta nueva y lo avisa', async () => {
    mocked.rpc.mockReturnValue({ abortSignal: async () => ({ data: [
      { reason: 'components', store_id: 'a', total: 100, observed_24h: 10, observed_3h: 3, never_attempted: 5 },
    ], error: null }) });
    const result = await createProviderReader(now)('catalog');
    expect(result.metrics).toMatchObject({ stockTotal: null, stockObserved24h: null, total: 100, observed24h: 10 });
    expect(result.notes[0]).toMatch(/falta aplicar la migración/);
  });
  it('un error de Supabase no convierte las observaciones en cero', async () => {
    mocked.rpc.mockReturnValue({ abortSignal: async () => ({ data: null, error: { message: 'private diagnostic' } }) });
    await expect(createProviderReader(now)('catalog')).rejects.toThrow('No se pudo leer');
  });
  it('lee el feed guardado sin habilitar el piloto ni llamar a Eneba', async () => {
    vi.stubEnv('ENEBA_AFFILIATE_PILOT_ENABLED', '0');
    mocked.eneba.mockReturnValue({ status: 'empty', offers: [], fetchedAt: now.toISOString() });
    expect((await createProviderReader(now)('eneba')).metrics.offers).toBe(0);
    expect(process.env.ENEBA_AFFILIATE_PILOT_ENABLED).toBe('0');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('consulta logs agregados del proyecto con un rango de 24 horas sin devolver registros privados', async () => {
    vi.stubEnv('MEASUREMENT_SUPABASE_ACCESS_TOKEN', 'private-log-token');
    vi.mocked(fetch).mockResolvedValue(Response.json({ result: [{ http500: 3, canceledQueries: 5 }] }));
    const result = await createProviderReader(now)('database');
    expect(result.metrics).toEqual({ http500: 3, canceledQueries: 5 });
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
    expect(url.pathname).toContain('/zyiyziubpcpgoqlkcrie/analytics/endpoints/logs');
    expect(url.searchParams.get('iso_timestamp_start')).toBe('2026-10-04T00:00:00Z');
    expect(url.searchParams.get('iso_timestamp_end')).toBe('2026-10-05T00:00:00Z');
    expect(JSON.stringify(result)).not.toContain('private-log-token');
  });
  it('no registra ingresos si AdSense devuelve otra moneda o no confirma el dominio', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'private-access' });
      if (String(url).includes('/sites')) return Response.json({ sites: [{ domain: 'comparador-hardware.com.ar', state: 'GETTING_READY' }] });
      return Response.json({ startDate: { year: 2026, month: 9, day: 28 }, endDate: { year: 2026, month: 10, day: 4 }, headers: [{ name: 'ESTIMATED_EARNINGS', currencyCode: 'USD' }], totals: { cells: [{ value: '99' }] } });
    });
    await expect(createProviderReader(now)('adsense')).rejects.toMatchObject({ kind: 'error' });
  });
  it('AdSense conserva aprobación e ingreso estimado del dominio, con moneda y fechas verificadas', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'private-access' });
      if (String(url).includes('/sites')) return Response.json({ sites: [{ domain: 'comparador-hardware.com.ar', state: 'GETTING_READY' }] });
      const query = new URL(String(url)).searchParams;
      expect(query.get('filters')).toBe('OWNED_SITE_DOMAIN_NAME==comparador-hardware.com.ar');
      expect(query.get('currencyCode')).toBe('ARS');
      expect(query.get('reportingTimeZone')).toBe('GOOGLE_TIME_ZONE');
      return Response.json({ startDate: { year: 2026, month: 9, day: 28 }, endDate: { year: 2026, month: 10, day: 4 }, headers: [{ name: 'ESTIMATED_EARNINGS', currencyCode: 'ARS' }], totals: { cells: [{ value: '12.50' }] } });
    });
    expect((await createProviderReader(now)('adsense')).metrics).toEqual({ approved: 0, earningsARS: 12.5 });
  });
  it('conserva el estado real de AdSense cuando su informe válido aún no trae importes', async () => {
    authorizeGoogle();
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'private-access' });
      if (String(url).includes('/sites')) return Response.json({ sites: [{ domain: 'comparador-hardware.com.ar', state: 'GETTING_READY' }] });
      return Response.json({ startDate: { year: 2026, month: 9, day: 28 }, endDate: { year: 2026, month: 10, day: 4 }, headers: [{ name: 'ESTIMATED_EARNINGS', type: 'METRIC_CURRENCY', currencyCode: 'ARS' }] });
    });
    const result = await createProviderReader(now)('adsense');
    expect(result.metrics).toEqual({ approved: 0, earningsARS: null });
    expect(result.notes).toContain('Estado del sitio: Google está revisando el sitio.');
    expect(result.notes).toContain('Google todavía no informó un importe de ingresos para este dominio y período.');
  });
  it.each([{ rows: [{ cells: [{ value: '9' }] }] }, { totalMatchedRows: '1' }, { totals: { cells: [] } }])('rechaza un informe incompleto de AdSense sin totales válidos: %j', async (incomplete) => {
    authorizeGoogle();
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'private-access' });
      if (String(url).includes('/sites')) return Response.json({ sites: [{ domain: 'comparador-hardware.com.ar', state: 'READY' }] });
      return Response.json({ startDate: { year: 2026, month: 9, day: 28 }, endDate: { year: 2026, month: 10, day: 4 }, headers: [{ name: 'ESTIMATED_EARNINGS', currencyCode: 'ARS' }], ...incomplete });
    });
    await expect(createProviderReader(now)('adsense')).rejects.toMatchObject({ kind: 'error' });
  });
  it('Ads convierte los micros de la cuenta verificada en ARS y exige informes completos', async () => {
    authorizeGoogle(); vi.stubEnv('MEASUREMENT_GOOGLE_ADS_DEVELOPER_TOKEN', 'private-developer');
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'private-access' });
      const query = JSON.parse(String(init?.body)).query;
      if (query.includes('currency_code')) return Response.json({ results: [{ customer: { id: '5796164752', currencyCode: 'ARS', timeZone: 'America/Buenos_Aires' } }] });
      if (query.includes('FROM campaign')) return Response.json({ fieldMask: 'campaign.id', results: [{ campaign: { id: '123' } }] });
      return Response.json({ fieldMask: 'customer.id,metrics.costMicros', results: [{ customer: { id: '5796164752' }, metrics: { costMicros: '12500000' } }] });
    });
    expect((await createProviderReader(now)('google-ads')).metrics).toEqual({ campaigns: 1, spendARS: 12.5 });
  });
  it('no registra gasto de Google Ads si la cuenta no está en ARS', async () => {
    authorizeGoogle(); vi.stubEnv('MEASUREMENT_GOOGLE_ADS_DEVELOPER_TOKEN', 'private-developer');
    vi.mocked(fetch).mockImplementation(async (url) => String(url).includes('/token') ? Response.json({ access_token: 'private-access' }) : Response.json({ results: [{ customer: { id: '5796164752', currencyCode: 'USD', timeZone: 'America/Buenos_Aires' } }] }));
    await expect(createProviderReader(now)('google-ads')).rejects.toThrow('pesos argentinos');
  });
  it('calcula la proporción de fallas con el denominador del Worker, no el de visitantes', async () => {
    vi.stubEnv('MEASUREMENT_CLOUDFLARE_TOKEN', 'private-cf'); vi.stubEnv('MEASUREMENT_CLOUDFLARE_ACCOUNT_ID', 'a'.repeat(32));
    vi.mocked(fetch).mockResolvedValue(Response.json({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [
      { dimensions: { status: 'success' }, sum: { requests: 90, errors: 0 } },
      { dimensions: { status: 'exceededResources' }, sum: { requests: 10, errors: 10 } },
    ] }] } } }));
    const result = await createProviderReader(now)('cloudflare');
    expect(result.metrics).toEqual({ requests: 100, errors: 10, resourceErrors: 10 });
    expect(JSON.stringify(result)).not.toContain('private-cf');
  });
});
