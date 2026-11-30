/**
 * Cloudflare Web Analytics (30/11/2026): sin cookies, cuenta todas las visitas. GA4 sólo se carga con
 * consentimiento afirmativo y del 21 al 27/11 vio 20 sesiones contra ~65 clics semanales de Google.
 * Cloudflare no inserta el beacon solo en este sitio (hostname servido por Workers), así que va acá.
 * El token es público por diseño: identifica el sitio en Cloudflare y viaja en cada HTML.
 * La CSP de src/proxy.ts permite static.cloudflareinsights.com y cloudflareinsights.com.
 */
export const CLOUDFLARE_WEB_ANALYTICS_TOKEN = '4cae12ca3b6a487eb81e002dd80e394d';

export function CloudflareWebAnalytics({ nonce }: { nonce?: string }) {
  return (
    <script
      defer
      nonce={nonce}
      src="https://static.cloudflareinsights.com/beacon.min.js"
      data-cf-beacon={JSON.stringify({ token: CLOUDFLARE_WEB_ANALYTICS_TOKEN })}
      suppressHydrationWarning
    />
  );
}
