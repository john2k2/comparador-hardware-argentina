import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCRAPER_USER_AGENT } from './scraper-user-agent';

describe('SCRAPER_USER_AGENT', () => {
  it('identifica al comparador y enlaza la sección para tiendas', () => {
    expect(SCRAPER_USER_AGENT).toMatch(/^Mozilla\/5\.0 \(compatible; ComparadorHardwareBot\/\d+\.\d+; \+https:\/\/www\.comparador-hardware\.com\.ar\/acerca#tiendas\)$/);
  });

  it('ningún scraper vuelve a presentarse como un navegador', () => {
    const dir = join(process.cwd(), 'src/lib/scrapers');
    const offenders = readdirSync(dir)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && file !== 'config.ts')
      .filter((file) => /User-Agent['"]?\s*:\s*['"]Mozilla/.test(readFileSync(join(dir, file), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
