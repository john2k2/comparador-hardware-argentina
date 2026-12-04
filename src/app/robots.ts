import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-config';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/comparar/', '/product/', '/llms.txt'],
        disallow: [
          '/admin',
          '/admin/',
          '/api',
          '/api/',
          '/auth',
          '/auth/',
          // Reportes de oferta: una URL de contacto por oferta (con canonical a /contacto). En robots.txt
          // `?` es literal: bloquea /contacto con cualquier query y deja rastrear /contacto.
          '/contacto?',
        ],
      },
    ],
    sitemap: [
      `${SITE_URL}/sitemap.xml`,
      `${SITE_URL}/sitemap-index.xml`,
    ],
  };
}
