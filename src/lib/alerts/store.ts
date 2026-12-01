import 'server-only';
import { getServerSupabaseServiceClient } from '@/lib/server/supabase-server';

export type WatchChannel = 'email' | 'telegram';
export type WatchRow = { id: string; product_id: string; channel: WatchChannel; destination: string | null; target_price: number | null; baseline_price: number | null; token: string; confirmed_at: string | null };

const client = () => {
  const supabase = getServerSupabaseServiceClient();
  if (!supabase) throw new Error('ALERTS_DATABASE_UNAVAILABLE');
  return supabase;
};
const timeout = () => AbortSignal.timeout(8000);

/** Producto y su mejor precio comparable actual (null si hoy no tiene oferta vigente). */
export async function readAlertProduct(productId: string): Promise<{ id: string; name: string; currentPrice: number | null } | null> {
  const supabase = client();
  const { data: product, error } = await supabase.from('products').select('id,name').eq('id', productId).abortSignal(timeout()).maybeSingle();
  if (error || !product) return null;
  const { data: summary } = await supabase.from('catalog_price_summaries').select('comparable_stats,comparable_valid_until,comparable_latest_observed_at')
    .eq('product_id', productId).abortSignal(timeout()).maybeSingle();
  const lowest = Number((summary?.comparable_stats as { lowest?: unknown } | null)?.lowest);
  const current = summary && Number.isFinite(lowest) && lowest > 0 && Date.parse(String(summary.comparable_valid_until)) > Date.now()
    && Date.parse(String(summary.comparable_latest_observed_at)) > Date.now() - 24 * 3_600_000;
  return { id: product.id as string, name: product.name as string, currentPrice: current ? lowest : null };
}

/** Crea o renueva la suscripción. Email: queda sin confirmar. Telegram: sin destino hasta /start. */
export async function upsertWatch(input: { productId: string; channel: WatchChannel; destination: string | null; targetPrice: number | null; baselinePrice: number | null }): Promise<WatchRow> {
  const supabase = client();
  const values = { product_id: input.productId, channel: input.channel, destination: input.destination, target_price: input.targetPrice, baseline_price: input.baselinePrice };
  if (input.destination) {
    // Repetir el pedido actualiza objetivo y referencia; una confirmada sigue confirmada.
    const { data: existing } = await supabase.from('price_watches').select('*').eq('channel', input.channel).eq('destination', input.destination)
      .eq('product_id', input.productId).abortSignal(timeout()).maybeSingle();
    if (existing) {
      const { data, error } = await supabase.from('price_watches').update({ target_price: input.targetPrice, baseline_price: input.baselinePrice })
        .eq('id', existing.id).select('*').abortSignal(timeout()).single();
      if (error || !data) throw new Error('ALERTS_WRITE_FAILED');
      return data as WatchRow;
    }
  }
  const { data, error } = await supabase.from('price_watches').insert(values).select('*').abortSignal(timeout()).single();
  if (error || !data) throw new Error('ALERTS_WRITE_FAILED');
  return data as WatchRow;
}

export async function confirmWatch(token: string): Promise<WatchRow | null> {
  const { data } = await client().from('price_watches').update({ confirmed_at: new Date().toISOString() })
    .eq('token', token).eq('channel', 'email').select('*').abortSignal(timeout()).maybeSingle();
  return (data as WatchRow | null) ?? null;
}

export async function deleteWatch(token: string): Promise<boolean> {
  const { data } = await client().from('price_watches').delete().eq('token', token).select('id').abortSignal(timeout());
  return Array.isArray(data) && data.length > 0;
}

/** /start <token>: vincula el chat. Si el chat ya seguía ese producto, conserva una sola suscripción. */
export async function linkTelegramWatch(token: string, chatId: string): Promise<WatchRow | null> {
  const supabase = client();
  const { data: pending } = await supabase.from('price_watches').select('*').eq('token', token).eq('channel', 'telegram').abortSignal(timeout()).maybeSingle();
  if (!pending) return null;
  await supabase.from('price_watches').delete().eq('channel', 'telegram').eq('destination', chatId).eq('product_id', pending.product_id).neq('id', pending.id).abortSignal(timeout());
  const { data } = await supabase.from('price_watches').update({ destination: chatId, confirmed_at: new Date().toISOString() })
    .eq('id', pending.id).select('*').abortSignal(timeout()).maybeSingle();
  return (data as WatchRow | null) ?? null;
}

export async function listTelegramWatches(chatId: string): Promise<Array<{ token: string; name: string; target_price: number | null }>> {
  const { data } = await client().from('price_watches').select('token,target_price,products(name)').eq('channel', 'telegram').eq('destination', chatId)
    .order('created_at').limit(20).abortSignal(timeout());
  return ((data ?? []) as Array<{ token: string; target_price: number | null; products: { name: string } | { name: string }[] | null }>).map((row) => ({
    token: row.token, target_price: row.target_price,
    name: (Array.isArray(row.products) ? row.products[0]?.name : row.products?.name) ?? 'Producto',
  }));
}

export async function deleteTelegramChat(chatId: string): Promise<number> {
  const { data } = await client().from('price_watches').delete().eq('channel', 'telegram').eq('destination', chatId).select('id').abortSignal(timeout());
  return Array.isArray(data) ? data.length : 0;
}
