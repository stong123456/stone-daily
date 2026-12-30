import { canonicalAssetId, canonicalAssetSymbol, uniqueMarketAssets } from "./marketWeather.ts";
import type { MarketFeedResult } from "./marketProviders";
import type { MarketAsset } from "../types/market";

// The crypto adapters don't always set feedMode. Snapshot state takes
// precedence over individual rows when the API returns a stale snapshot.
export function quotedAssets(feed?: MarketFeedResult | null) {
  if (!feed || feed.mode === "fallback") return [];
  return feed.assets
    .filter(row => row.feedMode !== "fallback" && Number.isFinite(row.price) && row.price > 0 && Number.isFinite(row.change24h))
    .map(row => ({
      ...row,
      feedMode: feed.mode === "cached" ? "cached" as const : row.feedMode ?? feed.mode,
      asOf: row.asOf ?? feed.updatedAt,
    }));
}

export function marketSample(rows: MarketAsset[]) {
  const live = rows.filter(row => row.feedMode === "live");
  const representatives = uniqueMarketAssets(live);
  const moves = representatives.map(row => row.change24h).sort((a, b) => a - b);
  const mid = Math.floor(moves.length / 2);
  const median = moves.length ? (moves[mid] + moves[Math.floor((moves.length - 1) / 2)]) / 2 : null;
  return { representatives, median };
}

export function searchQuotes(rows: MarketAsset[], query: string, names: Map<string, string>, preferredMarket?: MarketAsset["market"]) {
  const term = query.trim().toUpperCase();
  const matches = new Map<string, { row: MarketAsset; rank: number }>();
  for (const row of rows) {
    const key = canonicalAssetId(row);
    const symbol = canonicalAssetSymbol(row);
    const aliases = [symbol, row.symbol.toUpperCase()];
    const rank = aliases.includes(term) ? 0 : aliases.some(value => value.startsWith(term)) ? 1 :
      [symbol, row.name, names.get(key)].some(value => value?.toUpperCase().includes(term)) ? 2 : 3;
    if (rank === 3) continue;
    const current = matches.get(key);
    if (!current || rank < current.rank || (rank === current.rank &&
      (current.row.feedMode !== row.feedMode ? row.feedMode === "live" : row.volume > current.row.volume))) {
      matches.set(key, { row, rank });
    }
  }
  return [...matches.values()]
    .sort((a, b) => a.rank - b.rank || Number(b.row.market === preferredMarket) - Number(a.row.market === preferredMarket))
    .map(item => item.row);
}
