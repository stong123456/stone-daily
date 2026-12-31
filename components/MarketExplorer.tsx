"use client";

import { ArrowUpRight, Copy, ArrowCounterClockwise, MagnifyingGlass, CaretDown, ChartBar, CloudSun } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { AIExplanationModal } from "@/components/AIExplanationModal";
import { useAppState } from "@/components/AppStateProvider";
import { ExchangeLogo } from "@/components/ExchangeLogo";
import { MarketTable } from "@/components/MarketTable";
import { MarketIntelligencePanel } from "@/components/MarketIntelligencePanel";
import { ChangeChart } from "@/components/MarketMap";
import { quotedAssets } from "@/services/homeMarket";
import { changeBucket, venueDifferences, watchQuotes } from "@/services/discovery";
import { Watchlist } from "@/components/Watchlist";
import { useAIUsage } from "@/hooks/useAIUsage";
import { expandedCryptoData, expandedStockData } from "@/data/expandedMarket";
import { buildAssetCalmPrompt, generateCachedAssetExplanation } from "@/services/aiAnalysis";
import { fetchMarketFeed, type MarketFeedResult, type MarketProviderSummary } from "@/services/marketProviders";
import { calculateMarketSpreads, mergeStreamQuotes } from "@/services/marketStream";
import { buildMarketWeather, canonicalAssetId, canonicalAssetSymbol } from "@/services/marketWeather";
import { localizeMarketWeather } from "@/services/localization";
import type { AIExplanation, MarketAsset, MarketSpread, StreamQuoteSnapshot, StreamingSummary } from "@/types/market";

type Tab = "crypto" | "stocks" | "watchlist";
const sorts = ["change", "loss", "move", "symbol", "volume"] as const;
type SortKey = typeof sorts[number];
const assetNames = new Map([...expandedCryptoData, ...expandedStockData].map(row => [canonicalAssetId(row), row.name]));
type FeedStatus = { source: string; mode: "loading" | "live" | "cached" | "fallback"; providers?: MarketProviderSummary[]; spreads?: MarketSpread[]; streaming?: StreamingSummary; cacheLayer?: MarketFeedResult["cacheLayer"]; updatedAt?: string };

const pageSize = 12;
const defaultStreamSymbols = "BTC,ETH,SOL,XRP,DOGE,ADA,AVAX,LINK,LTC,BCH,BNB,SUI";
const defaultMarketStreamPath = "/stream";

const sectorTranslations: Record<string, string> = {
  全部: "All",
  公链: "Layer 1",
  跨链: "Interoperability",
  支付: "Payments",
  半导体: "Semiconductors",
  传媒: "Media",
  金融: "Financials",
  综合: "Conglomerates",
  能源: "Energy",
  医疗: "Healthcare",
  消费: "Consumer",
  交易所平台币: "Exchange tokens",
};

function englishProductLabel(value: string) {
  return value
    .replace(/币圈现货/g, "crypto spot")
    .replace(/币股现货/g, "tokenized-stock spot")
    .replace(/链上币股/g, "onchain tokenized stocks")
    .replace(/币股永续/g, "tokenized-stock perpetuals")
    .replace(/永续/g, "perpetuals")
    .replace(/现货/g, "spot");
}

function selectStreamSymbols(assets: MarketAsset[]) {
  const symbols: string[] = [];
  const candidates = [...assets].sort((a, b) => b.volume - a.volume);
  for (const asset of candidates) {
    if (!symbols.includes(asset.symbol)) symbols.push(asset.symbol);
    if (symbols.length >= 40) break;
  }
  return symbols.join(",") || defaultStreamSymbols;
}

export function MarketExplorer() {
  const router = useRouter();
  const { language, watchlistIds, toggleWatchlist, addRecord } = useAppState();
  const en = language === "en";
  const aiUsage = useAIUsage();
  const [tab, setTab] = useState<Tab>("crypto");
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("全部");
  const [venue, setVenue] = useState("全部交易所");
  const [sort, setSort] = useState<SortKey>("change");
  const [chartOpen, setChartOpen] = useState(false);
  const [range, setRange] = useState<number | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [ready, setReady] = useState(false);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [cryptoFeed, setCryptoFeed] = useState<MarketAsset[] | null>(null);
  const cryptoFeedRef = useRef<MarketAsset[] | null>(null);
  const [stockFeed, setStockFeed] = useState<MarketAsset[] | null>(null);
  const [cryptoStatus, setCryptoStatus] = useState<FeedStatus | null>(null);
  const [stockStatus, setStockStatus] = useState<FeedStatus | null>(null);
  const [remoteSearch, setRemoteSearch] = useState<{ kind: "crypto" | "stocks"; query: string; assets: MarketAsset[] } | null>(null);
  const feedStatus: FeedStatus = (tab === "stocks" ? stockStatus : cryptoStatus) ?? { source: "", mode: "loading" };
  const [selected, setSelected] = useState<MarketAsset | null>(null);
  const [explanation, setExplanation] = useState<AIExplanation | null>(null);
  const [explanationBlocked, setExplanationBlocked] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [directStreamConnected, setDirectStreamConnected] = useState(false);
  const [streamSymbols, setStreamSymbols] = useState(defaultStreamSymbols);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get("q")?.slice(0, 60) ?? "");
    const kind = params.get("kind");
    if (kind === "stocks" || kind === "watchlist") setTab(kind);
    const preset = params.get("sort") as SortKey;
    if (sorts.includes(preset) && (preset !== "volume" || !kind || kind === "crypto")) setSort(preset);
    if (/^[0-6]$/.test(params.get("range") ?? "")) setRange(Number(params.get("range")));
    setVenue(params.get("venue")?.slice(0, 60) || "全部交易所");
    setSector(params.get("sector")?.slice(0, 60) || "全部");
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams();
    if (tab !== "crypto") params.set("kind", tab);
    if (query.trim()) params.set("q", query.trim());
    if (sort !== "change") params.set("sort", sort);
    if (sector !== "全部") params.set("sector", sector);
    if (venue !== "全部交易所") params.set("venue", venue);
    if (range !== null) params.set("range", String(range));
    const suffix = params.size ? "?" + params.toString() : "";
    if (location.search !== suffix) window.history.replaceState(null, "", location.pathname + suffix);
    setVisibleCount(pageSize);
    setCopyStatus("");
  }, [ready, tab, query, sort, sector, venue, range]);

  const copyScreen = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopyStatus(en ? "Copied" : "已复制");
    } catch { setCopyStatus(en ? "Copy from address bar" : "请复制地址栏链接"); }
  };

  const applyFeed = useCallback((kind: "crypto" | "stocks", result: MarketFeedResult) => {
    const rows = quotedAssets(result);
    const status: FeedStatus = { source: result.source, mode: result.mode, providers: result.providers, spreads: result.spreads, streaming: result.streaming, cacheLayer: result.cacheLayer, updatedAt: result.updatedAt };
    if (kind === "crypto") {
      cryptoFeedRef.current = rows;
      setCryptoFeed(rows);
      setCryptoStatus(status);
      setStreamSymbols((current) => current === defaultStreamSymbols ? selectStreamSymbols(rows) : current);
    } else {
      setStockFeed(rows);
      setStockStatus(status);
    }
  }, []);

  useEffect(() => {
    let active = true;
    for (const kind of ["crypto", "stocks"] as const) {
      void fetchMarketFeed(kind).then(feed => { if (active) applyFeed(kind, feed); }).catch(() => {
        if (active) (kind === "crypto" ? setCryptoStatus : setStockStatus)({ mode: "fallback", source: "" });
      });
    }
    return () => { active = false; };
  }, [applyFeed]);

  useEffect(() => {
    const baseUrl = (process.env.NEXT_PUBLIC_MARKET_STREAM_URL || defaultMarketStreamPath).trim().replace(/\/$/, "");
    if (!baseUrl || typeof EventSource === "undefined") return;

    let streamUrl: URL;
    try {
      streamUrl = new URL(`${baseUrl}/events`, window.location.origin);
    } catch {
      return;
    }
    if (streamSymbols) streamUrl.searchParams.set("symbols", streamSymbols);

    const source = new EventSource(streamUrl.toString());
    const handleQuotes = (event: Event) => {
      try {
        const snapshot = JSON.parse((event as MessageEvent<string>).data) as StreamQuoteSnapshot;
        if (snapshot.version !== 1 || !Array.isArray(snapshot.quotes)) return;
        const current = cryptoFeedRef.current;
        if (!current) return;
        const merged = mergeStreamQuotes(current, snapshot);
        if (!merged.streaming) return;
        cryptoFeedRef.current = merged.assets;
        setCryptoFeed(merged.assets);
        setCryptoStatus((status) => status ? {
          ...status,
          mode: "live",
          source: status.source.includes("共享秒级流") ? status.source : `${status.source} + 共享秒级流`,
          spreads: calculateMarketSpreads(merged.assets),
          streaming: merged.streaming,
          updatedAt: snapshot.updatedAt,
        } : status);
      } catch {
        // Ignore malformed events and let EventSource continue with the next snapshot.
      }
    };

    source.addEventListener("quotes", handleQuotes);
    source.onopen = () => setDirectStreamConnected(true);
    source.onerror = () => setDirectStreamConnected(false);
    return () => {
      source.removeEventListener("quotes", handleQuotes);
      source.close();
      setDirectStreamConnected(false);
    };
  }, [streamSymbols]);

  useEffect(() => {
    let active = true;
    const timers = (["crypto","stocks"] as const).map(kind => {
      const delay = tab !== kind && tab !== "watchlist" ? 60_000 : kind === "stocks" ? 15_000 : directStreamConnected ? 60_000 : 5_000;
      return window.setInterval(() => {
        if (document.hidden) return;
        void fetchMarketFeed(kind).then(result => { if (active) applyFeed(kind, result); }).catch(() => {
          if (!active) return;
          const cached = (rows: MarketAsset[] | null) => rows?.map(row => ({ ...row, feedMode: "cached" as const })) ?? null;
          if (kind === "crypto") {
            cryptoFeedRef.current = cached(cryptoFeedRef.current);
            setCryptoFeed(cryptoFeedRef.current);
          } else setStockFeed(cached);
          (kind === "crypto" ? setCryptoStatus : setStockStatus)(status => ({ source: "", mode: status?.mode === "live" || status?.mode === "cached" ? "cached" : "fallback" }));
        });
      }, delay);
    });
    return () => { active = false; timers.forEach(timer => window.clearInterval(timer)); };
  }, [applyFeed, directStreamConnected, tab]);

  useEffect(() => {
    const keyword = deferredQuery.trim();
    if (tab === "watchlist" || keyword.length < 2) {
      setRemoteSearch(null);
      return;
    }
    let active = true;
    const refresh = () => {
      if (document.hidden) return;
      fetchMarketFeed(tab, keyword).then((result) => {
        if (active) setRemoteSearch({ kind: tab, query: keyword, assets: quotedAssets(result) });
      }).catch(() => { if (active) setRemoteSearch(null); });
    };
    const timer = window.setTimeout(refresh, 350);
    const interval = window.setInterval(refresh, 30_000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [deferredQuery, tab]);

  const baseAssets = useMemo(() => {
    const keyword = deferredQuery.trim();
    const searchAssets = keyword.length >= 2 && remoteSearch?.kind === tab && remoteSearch.query === keyword ? remoteSearch.assets : null;
    if (tab === "watchlist") return watchQuotes([...(cryptoFeed ?? []), ...(stockFeed ?? [])], watchlistIds);
    const current = (tab === "crypto" ? cryptoFeed : stockFeed) ?? [];
    if (!searchAssets?.length || feedStatus.mode !== "live") return current;
    return Array.from(new Map([...searchAssets, ...current].map(row => [row.id, row])).values());
  }, [cryptoFeed, deferredQuery, remoteSearch, stockFeed, tab, watchlistIds, feedStatus.mode]);

  const sectors = useMemo(() => ["全部", ...Array.from(new Set(baseAssets.map((asset) => asset.sector).filter(Boolean) as string[]))], [baseAssets]);
  const venues = useMemo(() => ["全部交易所", ...Array.from(new Set(baseAssets.map((asset) => asset.venue).filter(Boolean) as string[])).sort()], [baseAssets]);

  const matches = useMemo(() => {
    const keyword = deferredQuery.trim().toLowerCase();
    return baseAssets.filter((asset) => {
      const matchesQuery = !keyword || [asset.symbol, canonicalAssetSymbol(asset), assetNames.get(canonicalAssetId(asset)), asset.name, asset.narrative, asset.sector, asset.venue].some((value) => value?.toLowerCase().includes(keyword));
      const matchesSector = sector === "全部" || asset.sector === sector;
      const matchesVenue = venue === "全部交易所" || asset.venue === venue;
      return matchesQuery && matchesSector && matchesVenue;
    });
  }, [baseAssets, deferredQuery, sector, venue]);

  const filteredAssets = useMemo(() => {
    const term = deferredQuery.trim().toUpperCase();
    const exact = (row: MarketAsset) => !!term && (canonicalAssetSymbol(row) === term || row.symbol.toUpperCase() === term);
    return matches.filter(row => range === null || (row.feedMode === "live" && changeBucket(row.change24h) === range))
      .sort((a,b) => {
        if (a.feedMode !== b.feedMode) return a.feedMode === "live" ? -1 : 1;
        if (exact(a) !== exact(b)) return exact(a) ? -1 : 1;
        if (sort === "loss") return a.change24h - b.change24h;
        if (sort === "move") return Math.abs(b.change24h) - Math.abs(a.change24h);
        if (sort === "symbol") return canonicalAssetSymbol(a).localeCompare(canonicalAssetSymbol(b));
        if (sort === "volume") return b.volume - a.volume;
        return b.change24h - a.change24h;
      });
  }, [matches, deferredQuery, sort, range]);

  const diffs = useMemo(() => venueDifferences(baseAssets), [baseAssets]);
  const visibleAssets = filteredAssets.slice(0, visibleCount);
  const weatherSnapshot = useMemo(() => {
    if (cryptoStatus?.mode !== "live" || stockStatus?.mode !== "live") return null;
    const liveRows = (rows: MarketAsset[] | null) => rows?.filter(row => !row.feedMode || row.feedMode === "live") ?? [];
    const cryptoAssets = liveRows(cryptoFeed);
    const stockAssets = liveRows(stockFeed);
    if (!cryptoAssets.length || !stockAssets.length) return null;
    return buildMarketWeather({
      cryptoAssets, stockAssets,
      cryptoProviders: cryptoStatus.providers,
      stockProviders: stockStatus.providers,
      cryptoMode: cryptoStatus.mode,
      stockMode: stockStatus.mode,
      updatedAt: [cryptoStatus.updatedAt, stockStatus.updatedAt].filter(Boolean).sort()[0],
    });
  }, [cryptoFeed, cryptoStatus, stockFeed, stockStatus]);

  const switchTab = (nextTab: Tab) => {
    setTab(nextTab);
    setRange(null);
    setChartOpen(false);
    setQuery("");
    setSector("全部");
    setVenue("全部交易所");
    setRemoteSearch(null);
    setSort("change");
    setVisibleCount(pageSize);
  };

  const explain = async (asset: MarketAsset) => {
    setSelected(asset);
    setExplanation(null);
    if (!aiUsage.consume()) {
      setExplanationBlocked(true);
      return;
    }
    setExplanationBlocked(false);
    setLoadingId(asset.id);
    const result = await generateCachedAssetExplanation(asset, language);
    setExplanation(result);
    addRecord({ input: `${asset.symbol} · ${asset.venue ?? (en ? "Aggregated feed" : "综合行情")}`, type: "ai", summary: result.plainSummary });
    setLoadingId(null);
  };

  const calm = (asset: MarketAsset) => {
    const text = buildAssetCalmPrompt(asset, language);
    router.push(`/regret?text=${encodeURIComponent(text)}`);
  };

  const displayWeather = weatherSnapshot && localizeMarketWeather(weatherSnapshot, language);

  const connecting = tab === "watchlist" ? !cryptoStatus || !stockStatus : feedStatus.mode === "loading";
  const live = filteredAssets.filter(row => row.feedMode === "live").length;
  const cached = filteredAssets.length - live;
  return (
    <div className="screen-page">
      <header className="screen-heading">
        <h1><ChartBar weight="duotone" />{en ? "Market screener" : "行情筛选器"}</h1>
        <button type="button" onClick={copyScreen}><Copy/>{copyStatus || (en ? "Copy filter link" : "复制筛选链接")}</button>
      </header>
      <section className="screen-overview">
        <div className="screen-weather">
          <a href="/weather"><CloudSun size={20} weight="duotone"/>{displayWeather?.weather ?? (en ? "Market weather" : "市场天气")} <ArrowUpRight size={14} aria-hidden/></a>
          {displayWeather ? <>
            <div>{[en ? "Crypto" : "币圈温度", en ? "Tokens" : "币股温度", "FOMO"].map((name,i) =>
              <span key={name}>{name}<strong>{[displayWeather.cryptoTemperature, displayWeather.stockTemperature, displayWeather.fomoIndex][i]}</strong></span>)}</div>
            <p>{displayWeather.riskNote}</p>
          </> : <p>{en ? "Waiting for live coverage in both markets" : "两类市场实时报价齐备后显示综合评分"}</p>}
        </div>
        <div className="screen-chart" data-open={chartOpen || range !== null}>
          <button type="button" className="chart-toggle" aria-expanded={chartOpen || range !== null}
            onClick={() => { if (range !== null) setRange(null); setChartOpen(!chartOpen && range === null); }}>
            <ChartBar/>{en ? "24h distribution" : "24h 涨跌分布"}<span>{range !== null ? (en ? "Reset & close" : "清除并收起") : chartOpen ? (en ? "Close" : "收起") : (en ? "Filter" : "展开筛选")}</span><CaretDown/>
          </button>
          <ChangeChart rows={matches} active={range} onSelect={setRange}/>
          <div className="map-caption">{en ? "Live quotes before range filter · separate venues" : "按筛选后的实时报价统计，各场所独立计数，未应用区间条件"}</div>
        </div>
      </section>
      <section className="market-workspace">
        <div className="market-toolbar">
          <div className="tab-list" role="tablist" aria-label={en ? "Market category" : "行情类别"}>
            <button aria-selected={tab === "crypto"} onClick={() => switchTab("crypto")} role="tab" type="button">{en ? "Crypto" : "币圈"} <span>{cryptoFeed?.length ?? "—"}</span></button>
            <button aria-selected={tab === "stocks"} onClick={() => switchTab("stocks")} role="tab" type="button">{en ? "Stock tokens" : "币股"} <span>{stockFeed?.length ?? "—"}</span></button>
            <button aria-selected={tab === "watchlist"} onClick={() => switchTab("watchlist")} role="tab" type="button">{en ? "Watchlist" : "自选"} <span>{watchlistIds.length}</span></button>
          </div>
          <label className="market-search"><MagnifyingGlass size={18} /><input type="search" maxLength={60} aria-label={en ? "Search assets" : "搜索资产"} onChange={(event) => { setQuery(event.target.value); setVisibleCount(pageSize); }} placeholder={en ? "Symbol, name, sector…" : "搜索代码、名称、赛道…"} value={query} /></label>
          <div className="market-selectors">
            <label className="market-venue"><span>{en ? "Venue" : "交易所"}</span><select aria-label={en ? "Filter by venue" : "交易所筛选"} onChange={(event) => { setVenue(event.target.value); setVisibleCount(pageSize); }} value={venue}>{venues.map((item) => <option key={item} value={item}>{en && item === "全部交易所" ? "All venues" : item}</option>)}</select></label>
            <label className="market-sort"><span>{en ? "Sort" : "排序"}</span><select aria-label={en ? "Sort markets" : "行情排序"} onChange={(event) => setSort(event.target.value as SortKey)} value={sort}>{tab === "crypto" ? <option value="volume">{en ? "Volume" : "成交量"}</option> : null}<option value="change">{en ? "24h gain" : "24h 涨幅"}</option><option value="loss">{en ? "24h loss" : "24h 跌幅"}</option><option value="move">{en ? "Absolute move" : "涨跌幅绝对值"}</option><option value="symbol">{en ? "Symbol" : "代码"}</option></select></label>
          </div>
        </div>
        {sectors.length > 2 && <div className="market-sector-list" aria-label={en ? "Filter by asset sector" : "资产赛道筛选"}>
          {sectors.map((item) => <button aria-pressed={sector === item} key={item} onClick={() => { setSector(item); setVisibleCount(pageSize); }} type="button">{en ? (sectorTranslations[item] ?? item) : item}</button>)}
        </div>}
        {tab !== "watchlist" && feedStatus.providers?.length ? <details className="venue-details"><summary><CaretDown />{en ? "Venue status" : "交易所状态"} · {feedStatus.providers.filter(p => p.status === "live").length}/{feedStatus.providers.length}</summary><div className="market-provider-strip" aria-label={en ? "Venue feeds; click to filter" : "交易所行情源，点击筛选"}>{feedStatus.providers.map((provider) => {
          const isSelected = venue === provider.name;
          const isUnavailable = provider.status === "unavailable" && provider.count === 0;
          const statusLabel = provider.status === "live" ? (en ? "live" : "在线") : provider.status === "cached" ? (en ? "cached" : "缓存") : provider.status === "catalog" ? (en ? "catalogue" : "目录") : provider.name === "Kraken" && tab === "stocks" ? (en ? "region/API limited" : "地区/API 受限") : (en ? "unavailable" : "暂不可用");
          return <div className="market-provider-card" data-selected={isSelected} data-status={provider.status} key={`${tab}-${provider.name}`}>
            <button aria-label={`${isSelected ? (en ? "Clear" : "取消") : (en ? "Show only" : "只看")} ${provider.name} ${provider.product}`} aria-pressed={isSelected} disabled={isUnavailable} onClick={() => { setVenue(isSelected ? "全部交易所" : provider.name); setVisibleCount(pageSize); }} type="button"><ExchangeLogo name={provider.name} /><span><strong>{provider.name}</strong><small>{en ? englishProductLabel(provider.product) : provider.product} · {provider.count} {en ? "assets" : "个"} · {statusLabel}{typeof provider.latencyMs === "number" ? ` · ${provider.latencyMs}ms` : ""}</small></span></button>
            {provider.docsUrl ? <a aria-label={en ? `${provider.name} official API documentation` : `${provider.name} 官方接口文档`} href={provider.docsUrl} rel="noreferrer" target="_blank">{en ? "API" : "接口"}</a> : null}
          </div>;
        })}</div></details> : null}
        <div className="screen-summary">
          <strong>{filteredAssets.length} {en ? "results" : "条报价"}</strong>
          <span>{connecting ? (en ? "Connecting…" : "连接中…") : (en ? `${live} live · ${cached} cached` : `实时 ${live} · 缓存 ${cached}`)}</span>
          <button type="button" onClick={() => switchTab(tab)}><ArrowCounterClockwise />{en ? "Reset" : "重置筛选"}</button>
        </div>
        {!filteredAssets.length && (tab !== "watchlist" || watchlistIds.length > 0 || connecting) ?
          <div className="screen-empty" role="status">{connecting ? (en ? "Checking quotes…" : "正在核对报价…") :
            !baseAssets.length ? (en ? "No quotes available" : "暂时没有可用报价") : (en ? "No matches. Reset filters to see all quotes." : "没有匹配的报价，可重置筛选条件。")}</div> :
          tab === "watchlist" ? (
          <Watchlist assets={visibleAssets} loadingId={loadingId} onCalm={calm} onExplain={explain} onToggleWatchlist={toggleWatchlist} />
        ) : (
          <MarketTable diffs={diffs} assets={visibleAssets} loadingId={loadingId} onCalm={calm} onExplain={explain} onToggleWatchlist={toggleWatchlist} watchlistIds={watchlistIds} />
        )}
        {filteredAssets.length > visibleCount ? <div className="market-load-more"><button className="button button--secondary" onClick={() => setVisibleCount((count) => count + pageSize)} type="button">{en ? "Load" : "继续加载"} {Math.min(pageSize, filteredAssets.length - visibleCount)} {en ? "more assets" : "个资产"}</button></div> : null}
        {tab === "crypto" ? <MarketIntelligencePanel spreads={feedStatus.spreads ?? []} streaming={feedStatus.streaming} /> : null}
      </section>
      <AIExplanationModal asset={selected} blocked={explanationBlocked} explanation={explanation} onClose={() => setSelected(null)} open={Boolean(selected)} usage={aiUsage} />
    </div>
  );
}
