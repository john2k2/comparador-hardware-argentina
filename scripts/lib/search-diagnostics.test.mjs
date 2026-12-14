import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { observeSearch } from './search-diagnostics.mjs';

function fixture() {
  let now = 0;
  let visible;
  const page = new EventEmitter();
  page.mainFrame = () => 'main';
  page.locator = () => ({ first: () => ({ waitFor: () => new Promise(resolve => { visible = resolve; }) }) });
  const snapshot = observeSearch(page, () => now);
  function request(type, path) {
    const req = {
      isNavigationRequest: () => type === 'document',
      resourceType: () => type, url: () => 'https://example.org' + path,
      failure: () => ({ errorText: 'net::ERR_TIMED_OUT' }),
    };
    page.emit('request', req);
    return {
      respond: status => page.emit('response', {
        request: () => req, frame: () => 'main', status: () => status, headers: () => ({ 'x-comparador-render': 'catalog-origin' }),
      }),
      finish: () => page.emit('requestfinished', req),
      fail: () => page.emit('requestfailed', req),
    };
  }
  return { page, request, snapshot, visible, tick: ms => { now += ms; } };
}

test('distingue demoras de cabeceras, cuerpo y carga sin registrar parámetros', async () => {
  const { page, request, snapshot, visible, tick } = fixture();
  const doc = request('document', '/search?q=privado');
  tick(100);
  assert.equal(snapshot().headersMs, null);
  assert.equal(snapshot().pending[0].path, '/search');
  doc.respond(200);
  tick(30);
  doc.finish();
  page.emit('domcontentloaded');
  const image = request('image', '/foto.jpg?token=privado');
  tick(50);
  visible();
  await Promise.resolve();
  tick(59820);
  const timeout = snapshot();
  assert.equal(timeout.headersMs, 100);
  assert.equal(timeout.documentMs, 130);
  assert.equal(timeout.domMs, 130);
  assert.equal(timeout.documentStatus, 200);
  assert.equal(timeout.render, 'catalog-origin');
  assert.equal(timeout.resultMs, 180);
  assert.equal(timeout.loadMs, null);
  assert.equal(timeout.pending[0].ms, 59870);
  assert.equal(JSON.stringify(timeout).includes('privado'), false);
  image.fail();
  assert.equal(timeout.pending.length, 1);
  assert.equal(timeout.failures.length, 0);
  assert.equal(snapshot().failures[0].reason, 'net::ERR_TIMED_OUT');
  assert.equal(snapshot().pendingCount, 0);
});

test('registra el final de carga, la API y una muestra acotada de recursos pendientes', () => {
  const { request, snapshot, tick, page } = fixture();
  const api = request('fetch', '/api/search?q=privado');
  api.respond(503);
  tick(400);
  api.finish();
  page.emit('load');
  for (let i = 0; i < 12; i++) request('image', '/foto-' + i);
  const data = snapshot();
  assert.equal(data.loadMs, 400);
  assert.equal(data.resultMs, null);
  assert.equal(data.pendingCount, 12);
  assert.equal(data.pending.length, 8);
  assert.equal(data.slow[0].status, 503);
  assert.equal(data.slow[0].path, '/api/search');
});
