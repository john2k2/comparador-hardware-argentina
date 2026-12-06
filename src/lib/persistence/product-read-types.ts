import type { HardwareCategory } from '@/lib/types';

export type ProductSort = 'relevance' | 'price-asc' | 'price-desc' | 'name' | 'newest';

export interface ReadProductsParams {
  query?: string;
  category?: HardwareCategory;
  minPrice?: number;
  maxPrice?: number;
  storeIds?: Set<string>;
  sortBy?: ProductSort;
  limit?: number;
}

export interface ReadProductsPageParams extends Omit<ReadProductsParams, 'limit'> {
  onlyCurrentOffers?: boolean;
  page: number;
  pageSize: number;
}

export type DbCatalogPage = Omit<ProductPageResult, 'products'> & { products: DbProductRow[] };

export type ProductPageResult = {
  products: import('@/lib/types').Product[];
  categoryExcludedOnPage?: number;
  identityExcludedOnPage?: number;
  total: number;
  totalPages: number;
  page: number;
  pageSize: number;
};

export interface DbProductPriceRow {
  store_id: string;
  url: string;
  price: number | string;
  original_price: number | string | null;
  stock: string | null;
  installment_count: number | null;
  installment_amount: number | string | null;
  last_updated: string | null;
  identity_review?: unknown;
  source_identity?: import('@/lib/types').OfferSourceIdentity | null;
  price_condition?: 'special' | 'unspecified' | null;
}

export interface DbProductRow {
  id: string;
  name: string;
  category: string;
  brand: string;
  model: string;
  description: string | null;
  image: string | null;
  normalized_title: string | null;
  canonical_product_key: string | null;
  family_key: string | null;
  variant_key: string | null;
  refresh_priority: string | null;
  last_scraped_at: string | null;
  last_normalized_at: string | null;
  specs: Record<string, string> | null;
  lowest_price: number | string;
  highest_price: number | string;
  average_price: number | string;
  created_at: string;
  updated_at: string;
  /** Elección guardada de la canónica entre agrupados de una clave (canonical-order.ts). */
  canonical_rank?: number | null;
  product_prices?: DbProductPriceRow[] | null;
}
