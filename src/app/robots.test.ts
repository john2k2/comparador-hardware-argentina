import { describe, expect, it } from 'vitest';
import { resolveRobots } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data';
import robots from './robots';

// Cloudflare antepone su bloque administrado al robots.txt publicado (medido el 03/12/2026).
const CLOUDFLARE_MANAGED = `# BEGIN Cloudflare Managed content
User-agent: *
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /

User-agent: GPTBot
Disallow: /
# END Cloudflare Managed Content
`;

/** Regla de Google: une todos los grupos del agente (o de `*`) y gana la ruta más larga; empate, allow. */
function googleAllows(robotsTxt: string, path: string, agent = 'googlebot'): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null, readingAgents = false;
  for (const raw of robotsTxt.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase(), value = match[2].trim();
    if (field === 'user-agent') {
      if (!readingAgents) { current = { agents: [], rules: [] }; groups.push(current); }
      current!.agents.push(value.toLowerCase()); readingAgents = true;
    } else {
      readingAgents = false;
      if (current && (field === 'allow' || field === 'disallow') && value) current.rules.push({ allow: field === 'allow', pattern: value });
    }
  }
  const specific = groups.filter((group) => group.agents.includes(agent));
  const rules = (specific.length ? specific : groups.filter((group) => group.agents.includes('*'))).flatMap((group) => group.rules);
  // Sólo `*` (cualquier cosa) y `$` final (fin de ruta) son especiales; el resto, incluido `?`, es literal.
  const matches = (pattern: string) => {
    const anchored = pattern.endsWith('$');
    const body = (anchored ? pattern.slice(0, -1) : pattern).split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
  };
  const winner = rules.filter((rule) => matches(rule.pattern))
    .sort((first, second) => second.pattern.length - first.pattern.length || Number(second.allow) - Number(first.allow))[0];
  return winner ? winner.allow : true;
}

describe('robots route', () => {
  it('blocks private surfaces and references both sitemaps', () => {
    const output = robots();
    const firstRule = Array.isArray(output.rules) ? output.rules[0] : output.rules;

    expect(firstRule?.allow).toEqual(
      expect.arrayContaining(['/', '/comparar/', '/product/', '/llms.txt']),
    );
    expect(firstRule?.disallow).toEqual(
      expect.arrayContaining(['/admin', '/admin/', '/api', '/api/', '/auth', '/auth/', '/contacto?']),
    );
    expect(firstRule?.disallow).not.toContain('/contacto');
    expect(output.sitemap).toEqual([
      'https://www.comparador-hardware.com.ar/sitemap.xml',
      'https://www.comparador-hardware.com.ar/sitemap-index.xml',
    ]);
    expect(output.host).toBeUndefined();
  });

  it('con el bloque de Cloudflare delante, Google no rastrea los reportes de oferta y sí la ficha y /contacto', () => {
    const published = CLOUDFLARE_MANAGED + '\n' + resolveRobots(robots());
    const report = '/contacto?report=offer&productName=Procesador+Intel+Core+i5+12400&productId=agrupado-procesadores-intel-core-i5-12400-gfjrbb';
    expect(googleAllows(published, report)).toBe(false);
    expect(googleAllows(published, '/contacto')).toBe(true);
    expect(googleAllows(published, '/contacto#reportar-oferta')).toBe(true);
    expect(googleAllows(published, '/product/agrupado-procesadores-intel-core-i5-12400-gfjrbb')).toBe(true);
    expect(googleAllows(published, '/api/search?q=ram')).toBe(false);
    expect(googleAllows(published, '/', 'gptbot')).toBe(false);
  });
});
