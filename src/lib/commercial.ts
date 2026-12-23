import type { Store } from './types';

export type OutboundLinkType = 'organic' | 'sponsored';

export function parseSponsoredStoreIds(value: string | null | undefined): string[] {
  if (!value) return [];

  return Array.from(
    new Set(
      value
        .split(',')
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

export function getSponsoredStoreIds(envValue = process.env.NEXT_PUBLIC_SPONSORED_STORE_IDS): string[] {
  return parseSponsoredStoreIds(envValue);
}

export function isSponsoredStore(storeId: string, sponsoredStoreIds = getSponsoredStoreIds()): boolean {
  return sponsoredStoreIds.includes(storeId.trim().toLowerCase());
}

export function getOutboundStoreLinkType(storeId: string, sponsoredStoreIds = getSponsoredStoreIds()): OutboundLinkType {
  return isSponsoredStore(storeId, sponsoredStoreIds) ? 'sponsored' : 'organic';
}

/**
 * Enlace a la ficha de una tienda con UTM propio, para que la tienda vea en su Analytics
 * las visitas que le mandamos (sin esto llegan como tráfico directo). No pisa UTM existentes
 * ni toca URLs que no sean https.
 */
export function withStoreReferral(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return url;
    // La mayoría de las publicaciones no requieren procesar parámetros.
    if (!url.includes('?') && !url.includes('#')) return parsed.href + '?utm_source=comparador-hardware&utm_medium=referral';
    if (parsed.searchParams.has('utm_source')) return url;
    parsed.searchParams.set('utm_source', 'comparador-hardware');
    parsed.searchParams.set('utm_medium', 'referral');
    return parsed.href;
  } catch {
    return url;
  }
}

export function getOutboundStoreRel(linkType: OutboundLinkType): string {
  return linkType === 'sponsored' ? 'sponsored noopener noreferrer' : 'noopener noreferrer';
}

export function resolveSponsoredStores(
  stores: Store[],
  sponsoredStoreIds = getSponsoredStoreIds(),
): Store[] {
  const sponsoredIds = new Set(sponsoredStoreIds);
  return stores.filter((store) => sponsoredIds.has(store.id.toLowerCase()));
}
