import type { MetadataRoute } from 'next';
import { categories } from '@/lib/scrapers/static-data';
import { toAbsoluteUrl } from '@/lib/seo/url-utils';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import { COMPARISONS } from '@/lib/seo/comparisons-data';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';
import { getEditorialReviewDate, getLatestEditorialReviewDate } from '@/lib/seo/editorial-dates';

// lastmod sólo con una fecha de revisión editorial verificable (editorial-dates.ts): guías,
// comparativas y sus índices. Las categorías y el armador muestran ofertas que cambian cada hora
// y no tienen fecha de revisión propia: antes heredaban la fecha general (2026-09-02) y Google
// sólo usa lastmod si coincide con los cambios de la página. Sin fecha es mejor que una falsa.

export function buildPublicSitemapEntries(): MetadataRoute.Sitemap {
  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: toAbsoluteUrl('/'),
      changeFrequency: 'hourly',
      priority: 1,
    },
    {
      url: toAbsoluteUrl('/acerca'),
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: toAbsoluteUrl('/contacto'),
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: toAbsoluteUrl('/privacidad'),
      changeFrequency: 'monthly',
      priority: 0.2,
    },
    {
      url: toAbsoluteUrl('/terminos'),
      changeFrequency: 'monthly',
      priority: 0.2,
    },
    {
      url: toAbsoluteUrl('/comparativa'),
      lastModified: new Date(`${getLatestEditorialReviewDate(COMPARISONS.map((comparison) => comparison.slug))}T00:00:00.000Z`),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: toAbsoluteUrl('/ofertas'),
      changeFrequency: 'daily',
      priority: 0.85,
    },
    {
      url: toAbsoluteUrl('/comparativa/comparar'),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: toAbsoluteUrl('/guia'),
      lastModified: new Date(`${getLatestEditorialReviewDate(BUDGET_GUIDES.map((guide) => guide.slug))}T00:00:00.000Z`),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: toAbsoluteUrl('/guia/armar'),
      changeFrequency: 'daily',
      priority: 0.85,
    },
  ];

  const categoryEntries: MetadataRoute.Sitemap = categories.map((category) => ({
    url: toAbsoluteUrl(buildCategoryLandingPath(category.id)),
    changeFrequency: 'hourly',
    priority: 0.8,
  }));

  const comparisonEntries: MetadataRoute.Sitemap = COMPARISONS.map((comparison) => ({
    url: toAbsoluteUrl(`/comparativa/${comparison.slug}`),
    lastModified: new Date(`${getEditorialReviewDate(comparison.slug)}T00:00:00.000Z`),
    changeFrequency: 'daily',
    priority: 0.85,
  }));

  const budgetGuideEntries: MetadataRoute.Sitemap = BUDGET_GUIDES.map((guide) => ({
    url: toAbsoluteUrl(`/guia/${guide.slug}`),
    lastModified: new Date(`${getEditorialReviewDate(guide.slug)}T00:00:00.000Z`),
    changeFrequency: 'daily',
    priority: 0.85,
  }));

  return [...staticEntries, ...categoryEntries, ...comparisonEntries, ...budgetGuideEntries];
}
