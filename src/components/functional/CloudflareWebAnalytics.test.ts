import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CloudflareWebAnalytics, CLOUDFLARE_WEB_ANALYTICS_TOKEN } from './CloudflareWebAnalytics';

describe('CloudflareWebAnalytics', () => {
  it('carga el beacon oficial con el token del sitio y el nonce de la CSP', () => {
    const html = renderToStaticMarkup(createElement(CloudflareWebAnalytics, { nonce: 'abc123' }));
    expect(html).toContain('src="https://static.cloudflareinsights.com/beacon.min.js"');
    expect(html).toContain('nonce="abc123"');
    expect(html).toContain(`data-cf-beacon="{&quot;token&quot;:&quot;${CLOUDFLARE_WEB_ANALYTICS_TOKEN}&quot;}"`);
    expect(CLOUDFLARE_WEB_ANALYTICS_TOKEN).toMatch(/^[a-f0-9]{32}$/);
  });
});
