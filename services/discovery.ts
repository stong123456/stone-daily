import type { EditorialFeedItem, MarketAlert, MarketAsset } from "../types/market";
import { canonicalAssetId, canonicalAssetSymbol, isWatchedAsset } from "./marketWeather.ts";
import { searchQuotes } from "./homeMarket.ts";

export const ranges = ["≤−5%", "−5…−2%", "−2…0%", "0%", "0…2%", "2…5%", "≥5%"] as const;

export function changeBucket(change: number) {
  if (change <= -5) return 0;
  if (change <= -2) return 1;
  if (change < 0) return 2;
  if (change === 0) return 3;
  if (change < 2) return 4;
  return change < 5 ? 5 : 6;
}

export function distribution(rows: MarketAsset[]) {
  const counts = ranges.map(() => 0);
  for (const asset of rows) {
    if (asset.feedMode === "live" && Number.isFinite(asset.change24h)) counts[changeBucket(asset.change24h)]++;
  }
  return counts;
}

export function instrumentLink(asset: MarketAsset) {
  return `/asset/${encodeURIComponent(canonicalAssetSymbol(asset))}?instrument=${encodeURIComponent(asset.id)}`;
}

export function watchQuotes(rows: MarketAsset[], ids: string[]) {
  return searchQuotes(rows.filter(row => isWatchedAsset(ids, row)), "", new Map());
}

export function alertQuote(rows: MarketAsset[], alert: Pick<MarketAlert, "market" | "assetId">) {
  return rows.filter(asset => asset.feedMode === "live" && asset.market === alert.market &&
    (asset.id === alert.assetId || canonicalAssetId(asset) === alert.assetId))
    .sort((a, b) => b.volume - a.volume)[0];
}

export function wireMatch(item: EditorialFeedItem, term: string, important: boolean, saved: Set<string> | null) {
  if (important && item.urgency === "常规") return false;
  if (saved && !item.relatedAssets.some(symbol => saved.has(symbol.toUpperCase()))) return false;
  const keyword = term.trim().toUpperCase();
  return !keyword || [item.title, item.summary, item.source, ...item.relatedAssets]
    .some(text => text?.toUpperCase().includes(keyword));
}

export function quotePrice(row: MarketAsset) {
  const digits = row.price >= 1 ? 2 : Math.min(14, Math.max(4, 3 - Math.floor(Math.log10(row.price))));
  const value = row.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: digits });
  return row.quoteCurrency && !["USD", "USDC", "USDT"].includes(row.quoteCurrency) ? value : "$" + value;
}

// Keep wrappers, contract types and quote currencies separate. One observation per venue.
export function venueDifferences(rows: MarketAsset[]) {
  const groups = new Map<string, Map<string, MarketAsset>>();
  for (const row of rows) {
    if (row.feedMode !== "live" || !row.productType || !row.venue || !row.quoteCurrency || !(row.price > 0)) continue;
    const key = [canonicalAssetId(row), row.productType, row.quoteCurrency].join("|");
    const venues = groups.get(key) ?? new Map<string, MarketAsset>();
    if ((venues.get(row.venue)?.volume ?? -1) < row.volume) venues.set(row.venue, row);
    groups.set(key, venues);
  }
  const result = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.size < 2) continue;
    const sorted = [...group.values()].sort((a,b) => a.price - b.price);
    const median = (sorted[Math.floor(group.size / 2)].price + sorted[Math.floor((group.size - 1) / 2)].price) / 2;
    for (const row of sorted) result.set(row.id, (row.price / median - 1) * 100);
  }
  return result;
}
