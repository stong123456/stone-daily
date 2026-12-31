import { alertQuote, venueDifferences, changeBucket, distribution, instrumentLink, watchQuotes, wireMatch } from "../services/discovery.ts";
import { marketSample, quotedAssets, searchQuotes } from "../services/homeMarket.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { aiDailyLimit, normalizeAIUsage } from "../services/aiUsage.ts";
import { buildDailyRankings, buildFocusShortlist, compactExplanation, selectFeaturedAssets, selectStockSnapshot } from "../services/dailyMarket.ts";
import { classifyMarketWeather } from "../services/marketWeather.ts";
import { buildBinanceWeatherSnapshot } from "../services/binanceWeather.ts";
import type { MarketAsset } from "../types/market.ts";

function asset(input: Partial<MarketAsset> & Pick<MarketAsset, "id" | "symbol" | "market">): MarketAsset {
  return { name: input.symbol, price: 1, change24h: 1, volume: 100, marketCap: 0, narrative: "", aiTag: "", aiHint: "", volumeChange: 0, ...input };
}

test("featured markets preserve the requested order and prefer live venue rows", () => {
  const fallback = asset({ id: "fallback-btc", symbol: "BTC", market: "crypto", venue: "Global", volume: 9_000, feedMode: "fallback" });
  const live = asset({ id: "live-btc", symbol: "BTC", market: "crypto", venue: "Binance", volume: 100, feedMode: "live" });
  const eth = asset({ id: "live-eth", symbol: "ETH", market: "crypto", venue: "OKX", feedMode: "live" });
  const selected = selectFeaturedAssets([fallback, live, eth], ["ETH", "BTC"]);
  assert.deepEqual(selected.map((item) => item.id), ["live-eth", "live-btc"]);
});

test("daily rankings deduplicate venues and separate gain, loss and volume signals", () => {
  const assets = [
    asset({ id: "btc-a", symbol: "BTC", market: "crypto", change24h: 2, volume: 100, volumeChange: 9 }),
    asset({ id: "btc-b", symbol: "XBT", market: "crypto", change24h: 3, volume: 200, volumeChange: 12 }),
    asset({ id: "eth", symbol: "ETH", market: "crypto", change24h: -4, volume: 150, volumeChange: 42 }),
  ];
  const result = buildDailyRankings(assets, 2);
  assert.deepEqual(result.gainers.map((item) => item.id), ["btc-b"]);
  assert.deepEqual(result.losers.map((item) => item.id), ["eth"]);
  assert.equal(result.volumeSurges[0].id, "eth");
});

test("volume anomalies stay honest when comparable change data is unavailable", () => {
  const result = buildDailyRankings([
    asset({ id: "btc", symbol: "BTC", market: "crypto", volumeChange: 0 }),
    asset({ id: "eth", symbol: "ETH", market: "crypto", volumeChange: -18 }),
  ]);
  assert.deepEqual(result.volumeSurges.map((item) => item.id), ["eth"]);
});

test("homepage rankings can expose fifteen gainers and decliners", () => {
  const assets = Array.from({ length: 40 }, (_, index) => asset({
    id: `asset-${index}`,
    symbol: `ASSET${index}`,
    market: "crypto",
    change24h: index - 20,
    volume: 100 + index,
  }));
  const result = buildDailyRankings(assets, 15);

  assert.equal(result.gainers.length, 15);
  assert.equal(result.losers.length, 15);
  assert.equal(result.gainers[0].id, "asset-39");
  assert.equal(result.losers[0].id, "asset-0");
});

test("daily focus shortlist prioritizes absolute moves without duplicating venues", () => {
  const result = buildFocusShortlist([
    asset({ id: "btc-a", symbol: "BTC", market: "crypto", change24h: 2, volume: 100 }),
    asset({ id: "btc-b", symbol: "XBT", market: "crypto", change24h: -4, volume: 200 }),
    asset({ id: "eth", symbol: "ETH", market: "crypto", change24h: 3, volume: 150 }),
    asset({ id: "sol", symbol: "SOL", market: "crypto", change24h: -1, volume: 120 }),
  ], 2);

  assert.deepEqual(result.map((item) => item.id), ["btc-b", "eth"]);
});

test("market weather distinguishes volatility, divergence, trend and quiet-range regimes", () => {
  const base = { score: 50, fomoIndex: 35, breadth: 50, volatility: 2, highVolatilityShare: 10, cryptoBreadth: 50, stockBreadth: 50 };
  const conditions = [
    classifyMarketWeather({ ...base, breadth: 70, volatility: 6, highVolatilityShare: 32 }).condition,
    classifyMarketWeather({ ...base, breadth: 30, volatility: 6, highVolatilityShare: 32 }).condition,
    classifyMarketWeather({ ...base, cryptoBreadth: 78, stockBreadth: 38 }).condition,
    classifyMarketWeather({ ...base, cryptoBreadth: 32, stockBreadth: 72 }).condition,
    classifyMarketWeather({ ...base, score: 75, breadth: 80, cryptoBreadth: 80, stockBreadth: 80 }).condition,
    classifyMarketWeather({ ...base, breadth: 18, cryptoBreadth: 18, stockBreadth: 18 }).condition,
    classifyMarketWeather({ ...base, breadth: 50, volatility: 0.6 }).condition,
    classifyMarketWeather(base).condition,
  ];

  assert.deepEqual(conditions, ["updraft", "cold-front", "crypto-clear", "stocks-clear", "clear-warming", "cold-wave", "quiet-cloud", "cloudy-rotation"]);
  assert.equal(new Set(conditions).size, conditions.length);
});

test("Binance weather separates crypto and tokenized-stock gainers and decliners", () => {
  const snapshot = buildBinanceWeatherSnapshot({
    cryptoAssets: [
      asset({ id: "binance-btc", symbol: "BTC", market: "crypto", venue: "Binance", change24h: 5, volume: 2_000_000 }),
      asset({ id: "binance-eth", symbol: "ETH", market: "crypto", venue: "Binance", change24h: -3, volume: 1_000_000 }),
      asset({ id: "binance-usdt", symbol: "USDT", market: "crypto", venue: "Binance", change24h: 0.1, volume: 9_000_000 }),
      asset({ id: "binance-low", symbol: "LOW", market: "crypto", venue: "Binance", change24h: 80, volume: 99_999 }),
    ],
    stockAssets: [
      asset({ id: "binance-rwa-nvda", symbol: "NVDAon", underlying: "NVDA", market: "stock", venue: "Binance Web3", change24h: 2, volume: 0 }),
      asset({ id: "binance-rwa-tsla", symbol: "TSLAon", underlying: "TSLA", market: "stock", venue: "Binance Web3", change24h: -4, volume: 0 }),
    ],
    cryptoCatalogCount: 4,
    stockCatalogCount: 459,
    cryptoLive: true,
    stockLive: true,
    updatedAt: "2026-09-27T00:00:00.000Z",
  });

  assert.equal(snapshot.mode, "live");
  assert.equal(snapshot.crypto.rankedCount, 2);
  assert.deepEqual(snapshot.crypto.gainers.map((item) => item.symbol), ["BTC"]);
  assert.deepEqual(snapshot.crypto.decliners.map((item) => item.symbol), ["ETH"]);
  assert.deepEqual(snapshot.stocks.gainers.map((item) => item.underlying), ["NVDA"]);
  assert.deepEqual(snapshot.stocks.decliners.map((item) => item.underlying), ["TSLA"]);
  assert.match(snapshot.copy.zh, /Binance Spot 官方 24h ticker/);
  assert.match(snapshot.copy.zh, /币股代币不等于登记股票/);
  assert.match(snapshot.copy.zh, /\$BTC \+5\.00%/);
  assert.match(snapshot.copy.zh, /\$ETH -3\.00%/);
  assert.match(snapshot.copy.zh, /\$NVDA \+2\.00%/);
  assert.match(snapshot.copy.zh, /\$TSLA -4\.00%/);
  assert.match(snapshot.copy.en, /\$BTC \+5\.00%/);
  assert.doesNotMatch(snapshot.copy.zh, /https?:\/\/|stonedaily\.xyz|www\./i);
});

test("AI allowance differentiates guest and signed-in users and resets stale dates", () => {
  assert.equal(aiDailyLimit(false), 3);
  assert.equal(aiDailyLimit(true), 10);
  assert.deepEqual(normalizeAIUsage({ date: "2026-08-02", count: 2 }, "2026-08-03"), { date: "2026-08-03", count: 0 });
  assert.deepEqual(normalizeAIUsage({ date: "2026-08-03", count: 2.9 }, "2026-08-03"), { date: "2026-08-03", count: 2 });
});

test("AI explanations expose the four compact daily fields", () => {
  assert.deepEqual(compactExplanation({
    title: "BTC",
    whatHappened: "价格修复。第二句。",
    possibleReasons: ["资金回流。"],
    commonMistake: "一根阳线不等于趋势确认。",
    watchNext: ["先看成交量是否跟上。"],
    plainSummary: "可以看，但别把仓位打满。",
  }), {
    surface: "价格修复。",
    watch: "先看成交量是否跟上。",
    misread: "一根阳线不等于趋势确认。",
    summary: "可以看，但别把仓位打满。",
  });
});

test("compact AI copy never cuts a percentage at its decimal point", () => {
  const compact = compactExplanation({
    title: "BTC",
    whatHappened: "Binance 的 BTC 在 24 小时内下跌 0.99%。成交量同步回落。",
    possibleReasons: ["市场风险偏好降温。"],
    commonMistake: "不要把一天的变化当成长期趋势。",
    watchNext: ["先看成交量是否跟上。"],
    plainSummary: "先验证，再行动。",
  });
  assert.equal(compact.surface, "Binance 的 BTC 在 24 小时内下跌 0.99%。");
});

test("stock snapshots keep featured instruments and sample across venues before applying the cap", () => {
  const rows = ["AA", "BB", "NVDA", "TSLA", "ZZ"].map((symbol, i) =>
    asset({ id: symbol, symbol, underlying: symbol, market: "stock", venue: i === 4 ? "B" : "A", volume: 10 - i }));
  assert.deepEqual(selectStockSnapshot(rows, 4).map(x => x.id), ["AA", "NVDA", "TSLA", "ZZ"]);
  assert.deepEqual(selectStockSnapshot(rows, 1, "bb").map(x => x.id), ["BB"]);
  assert.equal(selectStockSnapshot(rows, 1800).length, 5);
});

test("a feed without per-row modes beats high-volume demo data and excludes stale prices from live signals", () => {
  const btc = asset({ id: "btc", symbol: "BTC", market: "crypto", change24h: -2 });
  const eth = asset({ id: "eth", symbol: "ETH", market: "crypto", change24h: 5 });
  const stale = asset({ id: "saved", symbol: "SOL", market: "crypto", feedMode: "cached", change24h: 99 });
  const feed = { assets: [btc, eth, stale, { ...btc, price: 0 }], source: "Test", mode: "live" as const, updatedAt: "2026-08-04T00:00:00Z" };
  const rows = quotedAssets(feed);
  assert.equal(rows.length, 3);
  assert.equal(selectFeaturedAssets([...rows, { ...btc, id: "demo", volume: 10_000 }], ["BTC"])[0].id, "btc");
  assert.equal(marketSample(rows).median, 1.5);
  assert.equal(marketSample(quotedAssets({ ...feed, mode: "cached" })).median, null);
  assert.deepEqual(quotedAssets({ ...feed, mode: "fallback" }), []);
  assert.deepEqual(quotedAssets(null), []);
});

test("quote search prefers exact symbols, supports localised names and separates markets", () => {
  const rows = [
    asset({ id: "btc2", market: "crypto", symbol: "BTC2" }),
    asset({ id: "btc", market: "crypto", symbol: "BTC" }),
    asset({ id: "xbt", market: "crypto", symbol: "XBT", volume: 1000 }),
    asset({ id: "stock", market: "stock", symbol: "rBTC", underlying: "BTC" }),
  ];
  const names = new Map([["crypto:BTC", "比特币"]]);
  assert.deepEqual(searchQuotes(rows, " btc ", names).map(row => row.id), ["xbt", "stock", "btc2"]);
  assert.equal(searchQuotes(rows, "btc", names, "stock")[0].id, "stock");
  assert.deepEqual(searchQuotes(rows, "比特", names).map(row => row.id), ["xbt"]);
});

test("distribution bins have no overlaps and ignore cached and demonstration rows", () => {
  const rows = [-5, -2, -0.001, 0, 0.001, 2, 5].map((change24h, index) =>
    asset({ id: String(index), symbol: "BTC", market: "crypto", change24h, feedMode: "live" }));
  assert.deepEqual(rows.map(row => changeBucket(row.change24h)), [0,1,2,3,4,5,6]);
  assert.deepEqual(distribution([...rows, { ...rows[0], feedMode: "cached" }, { ...rows[1], feedMode: "fallback" }]), [1,1,1,1,1,1,1]);
});

test("alerts are market-specific, exclude non-live quotes and respect legacy instrument IDs", () => {
  const stock = asset({ id: "stock-abc", symbol: "ABC", market: "stock", feedMode: "live" });
  const crypto = asset({ ...stock, id: "crypto-abc", market: "crypto", volume: 400 });
  const alert = { market: "stock", assetId: "stock:ABC" } as const;
  assert.equal(alertQuote([crypto, stock], alert), stock);
  assert.equal(alertQuote([crypto, { ...stock, feedMode: "cached" }], alert), undefined);
  assert.equal(alertQuote([{ ...stock, feedMode: "fallback" }], alert), undefined);
  assert.equal(alertQuote([stock], { ...alert, assetId: stock.id }), stock);
});

test("watchlist prefers live quotes, then higher volume, and links the exact instrument", () => {
  const btc = asset({ id: "x&y", symbol: "XBT", market: "crypto", feedMode: "live" });
  const rows = [btc, { ...btc, id: "B", volume: 40 }, { ...btc, id: "C", volume: 900, feedMode: "cached" as const }];
  assert.deepEqual(watchQuotes(rows, ["crypto:BTC"]), [btc]);
  assert.equal(instrumentLink(btc), "/asset/BTC?instrument=x%26y");
});

test("wire filters combine source text, urgency and exact asset tags", () => {
  const item = { id: "1", source: "News", sourceType: "媒体", category: "币圈", title: "BTC", summary: "ETF", url: "", publishedAt: "", relatedAssets: ["BTC"], urgency: "重要" } as const;
  const story = { ...item, relatedAssets: ["BTC"] };
  assert.ok(wireMatch(story, "etf", true, new Set(["BTC"])));
  assert.equal(wireMatch(story, "", true, new Set(["BT"])), false);
  assert.equal(wireMatch({ ...story, urgency: "常规" }, "btc", true, null), false);
  assert.equal(wireMatch(story, "", false, new Set()), false);
});

test("venue comparisons require distinct venues, matching products and currencies, and live prices", () => {
  const row = asset({ id:"a", symbol:"ABC", market:"stock", price:99, venue:"A", feedMode:"live", productType:"tokenized-spot", quoteCurrency:"USDT" });
  const diffs = venueDifferences([row, { ...row, id:"b", venue:"B", price:101 },
    { ...row, id:"c", venue:"C", productType:"tokenized-perpetual", price:180 },
    { ...row, id:"d", venue:"D", quoteCurrency:"EUR", price:200 },
    { ...row, id:"e", venue:"E", feedMode:"cached", price:170 },
    { ...row, id:"f", volume:1, price:125 }]);
  assert.equal(diffs.size, 2);
  assert.equal(diffs.get("a")?.toFixed(2), "-1.00");
  assert.equal(diffs.get("b")?.toFixed(2), "1.00");
});
