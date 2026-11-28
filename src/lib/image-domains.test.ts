import { describe, expect, it } from 'vitest';
import { buildCspImgSrc, buildRemotePatterns } from './image-domains';
import { isImageHostWhitelisted } from './whitelisted-hosts';

describe('image-domains', () => {
  it.each(['imagenes.compragamer.com', 'www.venex.com.ar', 'www.maximus.com.ar'])
  ('permite las fotos directas de %s en el CSP y en la validación', (hostname) => {
    expect(buildCspImgSrc().split(' ')).toContain(`https://${hostname}`);
    expect(isImageHostWhitelisted(`https://${hostname}/photo.jpg`)).toBe(true);
    expect(isImageHostWhitelisted(`https://${hostname}.example.org/photo.jpg`)).toBe(false);
  });

  it('no supera el máximo de 50 remotePatterns que acepta Next.js (el build falla)', () => {
    expect(buildRemotePatterns().length).toBeLessThanOrEqual(50);
  });

  it.each(['cdn.qloud.ar', 'statics.qloud.ar', 'secure.qloud.ar', 'statics2.qloud.com.ar', 'cdn.black.com.ar'])
  ('cubre las imágenes Qloud de %s', (hostname) => {
    expect(isImageHostWhitelisted(`https://${hostname}/photo.jpg`)).toBe(true);
  });

  it('permite la variante www de MaxTecno observada en producción', () => {
    expect(buildRemotePatterns()).toContainEqual(expect.objectContaining({
      hostname: 'www.maxtecno.com.ar',
    }));
  });
});
