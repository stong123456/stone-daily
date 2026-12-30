import type { AIExplanation, MarketAsset } from "../types/market";
import { canonicalAssetSymbol, uniqueMarketAssets } from "./marketWeather.ts";

export const featuredCryptoSymbols = ["BTC", "ETH", "SOL", "BNB", "OKB", "DOGE", "PEPE"] as const;
export const featuredStockSymbols = ["NVDA", "TSLA", "AAPL", "MSFT", "META", "COIN", "MSTR", "HOOD"] as const;

// Bound the payload without dropping the second half of the alphabet.
// Compare volume inside each venue/product only, then interleave their ranks.
export function selectStockSnapshot(assets: MarketAsset[], limit: number, query = "") {
  const priority = new Set<string>(query ? [query.toUpperCase()] : featuredStockSymbols);
  const groups = new Map<string, MarketAsset[]>();
  const selected: MarketAsset[] = [];
  for (const row of assets) {
    if (priority.has(canonicalAssetSymbol(row)) || priority.has(row.symbol.toUpperCase())) {
      selected.push(row);
      continue;
    }
    const key = [row.venue, row.productType, row.quoteCurrency].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const queues = [...groups.values()];
  for (const rows of queues) rows.sort((a, b) => b.volume - a.volume);
  for (let i = 0; selected.length < Math.min(limit, assets.length); i++) {
    for (const rows of queues) {
      if (rows[i]) selected.push(rows[i]);
      if (selected.length >= limit) break;
    }
  }
  return selected.slice(0, limit).sort((a, b) =>
    canonicalAssetSymbol(a).localeCompare(canonicalAssetSymbol(b)) || (a.venue ?? "").localeCompare(b.venue ?? ""));
}

function sourceScore(asset: MarketAsset) {
  const feed = asset.feedMode === "live" ? 3 : asset.feedMode === "cached" ? 2 : 1;
  const venue = asset.venue && asset.venue !== "Global" ? 1 : 0;
  return feed * 1_000_000_000_000_000 + venue * 100_000_000_000_000 + Math.max(0, asset.volume);
}

export function selectFeaturedAssets(assets: MarketAsset[], symbols: readonly string[]) {
  const candidates = new Map<string, MarketAsset>();
  for (const asset of assets) {
    const symbol = canonicalAssetSymbol(asset);
    if (!symbols.includes(symbol)) continue;
    const current = candidates.get(symbol);
    if (!current || sourceScore(asset) > sourceScore(current)) candidates.set(symbol, asset);
  }
  return symbols.flatMap((symbol) => {
    const asset = candidates.get(symbol);
    return asset ? [asset] : [];
  });
}

export function buildDailyRankings(assets: MarketAsset[], limit = 5) {
  const unique = uniqueMarketAssets(assets);
  const comparableVolumeChanges = unique.filter((asset) => Math.abs(asset.volumeChange) >= 0.01);
  return {
    gainers: unique.filter((asset) => asset.change24h > 0).sort((left, right) => right.change24h - left.change24h || right.volume - left.volume).slice(0, limit),
    losers: unique.filter((asset) => asset.change24h < 0).sort((left, right) => left.change24h - right.change24h || right.volume - left.volume).slice(0, limit),
    volumeSurges: comparableVolumeChanges.sort((left, right) => Math.abs(right.volumeChange) - Math.abs(left.volumeChange) || right.volume - left.volume).slice(0, limit),
  };
}

export function buildFocusShortlist(assets: MarketAsset[], limit = 3) {
  return uniqueMarketAssets(assets)
    .filter((asset) => Number.isFinite(asset.change24h))
    .sort((left, right) => Math.abs(right.change24h) - Math.abs(left.change24h) || right.volume - left.volume)
    .slice(0, Math.max(0, limit));
}

function firstSentence(value: string) {
  const trimmed = value.trim();
  const cjkSentence = trimmed.match(/^.*?[。！？!?]/)?.[0];
  const englishSentence = trimmed.match(/^.*?\.(?=\s|$)/)?.[0];
  return (cjkSentence ?? englishSentence ?? trimmed).trim();
}

export function compactExplanation(explanation: AIExplanation) {
  return {
    surface: firstSentence(explanation.whatHappened),
    watch: firstSentence(explanation.watchNext[0] ?? explanation.possibleReasons[0] ?? explanation.plainSummary),
    misread: firstSentence(explanation.commonMistake),
    summary: firstSentence(explanation.plainSummary),
  };
}
