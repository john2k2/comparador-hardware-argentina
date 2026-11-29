import { describe, expect, it } from 'vitest';
import { storeSpacingMs } from './store-crawl-delay';

describe('storeSpacingMs', () => {
  it('nunca acorta nuestra espera y suma el Crawl-delay pedido', () => {
    expect(storeSpacingMs('black', 2000)).toBe(5000);
    expect(storeSpacingMs('black', 8000)).toBe(8000);
    expect(storeSpacingMs('noxie', 2000)).toBe(5000);
    expect(storeSpacingMs('mexx', 2000)).toBe(2000);
  });
});
