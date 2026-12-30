"use client";

import { ArrowRight, ArrowsDownUp, ChartBar, ClockClockwise, Pulse, CaretDown, CaretUp, CloudSun, HandPalm, Gauge, MagnifyingGlass, Sparkle, Star, TrendDown, TrendUp, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppState } from "@/components/AppStateProvider";
import { AssetLogo } from "@/components/AssetLogo";
import { expandedCryptoData, expandedStockData } from "@/data/expandedMarket";
import { buildAssetCalmPrompt } from "@/services/aiAnalysis";
import { buildDailyRankings } from "@/services/dailyMarket";
import { formatPercent } from "@/services/format";
import { searchQuotes } from "@/services/homeMarket";
import type { MarketFeedResult } from "@/services/marketProviders";
import { canonicalAssetId, canonicalAssetSymbol, isWatchedAsset, type LiveMarketWeather } from "@/services/marketWeather";
import type { MarketAsset } from "@/types/market";

const names = new Map([...expandedCryptoData, ...expandedStockData].map(row => [canonicalAssetId(row), row.name]));
type Feed = MarketFeedResult | null | undefined;
type Tab = "crypto" | "stocks" | "saved";
type Props = {
  crypto: MarketAsset[];
  stocks: MarketAsset[];
  quotes: MarketAsset[];
  sample: MarketAsset[];
  medians: Record<MarketAsset["market"], number | null>;
  weather: LiveMarketWeather | null;
  cryptoFeed: Feed;
  stockFeed: Feed;
  loadingId: string | null;
  onExplain: (row: MarketAsset) => void;
  usage: { remaining: number; limit: number };
};

function Dial({ value, label }: { value?: number; label: string }) {
  const angle = (value ?? 0) * 2.4 - 120;
  return <div className="pulse-dial">
    <span>{label}</span>
    <svg viewBox="0 0 120 100" aria-hidden="true">
      {Array.from({ length: 41 }, (_, i) => {
        const color = ["#46cebc", "#86d698", "#f7d169", "#f6a267", "#f97e79"][Math.min(4, Math.floor(i / 8))];
        return <path key={i} d="M60 4V15" transform={`rotate(${i * 6 - 120} 60 60)`}
          stroke={value == null ? "#546980" : color} strokeWidth="2.8" strokeLinecap="round" />;
      })}
      {value != null && <path d="M60 20l-4 7h8Z" transform={`rotate(${angle} 60 60)`} fill="white" />}
    </svg>
    <strong>{value ?? "—"}<small>/ 100</small></strong>
  </div>;
}

function WeatherStrip({ weather, sample, loading }: Pick<Props, "weather" | "sample"> & { loading: boolean }) {
  const en = useAppState().language === "en";
  const up = sample.filter(row => row.change24h > 0).length;
  const down = sample.filter(row => row.change24h < 0).length;
  const flat = sample.length - up - down;
  const breadth = sample.length ? Math.round(100 * up / sample.length) : null;
  return <section className="pulse-strip">
    <Link href="/weather" className="pulse-report">
      <span><CloudSun size={20} weight="duotone" />{en ? "Market weather" : "市场天气"}<ArrowRight size={15} /></span>
      <h1>{weather?.weather ?? (loading ? (en ? "Checking quotes…" : "正在核对行情") : (en ? "Partial coverage" : "行情覆盖不足"))}</h1>
      <p>{weather ? (en ? `Median absolute move · ${weather.volatility}%` : `24h 中位波动 ${weather.volatility}%`)
        : (en ? "Requires both markets" : "综合评分需币圈与币股行情齐备")}</p>
    </Link>
    <div className="pulse-breadth">
      <span>{en ? "Advancing · 24h" : "24h 上涨占比"} <b>{breadth == null ? "—" : breadth + "%"}</b></span>
      <div><i style={{ flex: up }} /><i style={{ flex: flat }} /><i style={{ flex: down }} /></div>
      <small><b>{en ? "Up" : "上涨"} {up.toLocaleString("en-US")}</b><span>{en ? "Flat" : "平盘"} {flat}</span><b>{en ? "Down" : "下跌"} {down.toLocaleString("en-US")}</b></small>
    </div>
    <Dial label={en ? "Sentiment" : "情绪温度"} value={weather?.score} />
    <Dial label={en ? "FOMO index" : "FOMO 指数"} value={weather?.fomoIndex} />
  </section>;
}

function FeedLabel({ feed, title }: { feed: Feed; title: string }) {
  const en = useAppState().language === "en";
  const providers = feed?.providers ?? [];
  const count = providers.filter(p => p.status === "live").length;
  const time = feed && Number.isFinite(Date.parse(feed.updatedAt)) ?
    new Date(feed.updatedAt).toLocaleTimeString("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit" }) : "";
  const label = feed === undefined ? (en ? "Checking" : "检查中") :
    !feed || feed.mode === "fallback" ? (en ? "Unavailable" : "暂无报价") :
    feed.mode === "cached" ? (en ? "Cached" : "缓存") :
    providers.length ? `${count}/${providers.length} ${en ? "feeds" : "源"}` : (en ? "Updated" : "已更新");
  return <span data-live={feed?.mode === "live" && count === providers.length}>{title} {label} {feed && feed.mode === "live" && time}</span>;
}

function Ranking({ rows, kind }: { rows: MarketAsset[]; kind: "gain" | "loss" | "volume" }) {
  const en = useAppState().language === "en";
  const Icon = kind === "gain" ? TrendUp : kind === "loss" ? TrendDown : Gauge;
  const magnitude = (row: MarketAsset) => Math.abs(kind === "volume" ? row.volumeChange : row.change24h);
  const peak = Math.max(1, ...rows.map(magnitude));
  const title = kind === "gain" ? (en ? "Gainers" : "涨幅榜") : kind === "loss" ? (en ? "Decliners" : "跌幅榜") : (en ? "Volume changes" : "成交量异动");
  return <section className="pulse-ranking" data-kind={kind} data-testid={`home-ranking-${kind}`}>
    <h3><Icon size={18} weight="bold" />{title}<small>TOP {kind === "volume" ? 5 : 15}</small></h3>
    {rows.length ? <ol tabIndex={0} aria-label={title}>
      {rows.map((row, i) => <li key={canonicalAssetId(row)}>
        <Link href={assetHref(row)} prefetch={false} title={`${row.symbol} · ${row.venue}`}>
          <i aria-hidden="true" style={{ width: `${magnitude(row) / peak * 100}%` }} />
          <small>{i + 1}</small><b>{canonicalAssetSymbol(row)}</b>
          <strong>{formatPercent(kind === "volume" ? row.volumeChange : row.change24h)}</strong>
        </Link>
      </li>)}
    </ol> : <p>{kind === "volume" ? (en ? "No comparable volume data" : "暂无可比成交量数据") : (en ? "No matches" : "暂无符合条件的行情")}</p>}
  </section>;
}

function assetHref(row: MarketAsset) {
  return `/asset/${encodeURIComponent(canonicalAssetSymbol(row))}?instrument=${encodeURIComponent(row.id)}`;
}

function price(row: MarketAsset) {
  const digits = row.price >= 1 ? 2 : Math.min(14, Math.max(4, 3 - Math.floor(Math.log10(row.price))));
  const value = row.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: digits });
  return row.quoteCurrency && !["USD", "USDC", "USDT"].includes(row.quoteCurrency) ? `${value} ${row.quoteCurrency}` : "$" + value;
}

function QuoteRow({ row, median, loadingId, onExplain }: Pick<Props, "loadingId" | "onExplain"> & { row: MarketAsset; median: number | null }) {
  const { language, toggleWatchlist, watchlistIds } = useAppState();
  const en = language === "en";
  const symbol = canonicalAssetSymbol(row);
  const watched = isWatchedAsset(watchlistIds, row);
  const cached = row.feedMode === "cached";
  const quoted = cached || row.feedMode === "live";
  const type = row.market === "crypto" ? (en ? "Crypto" : "加密现货") : row.productType === "tokenized-perpetual" ? (en ? "Perp" : "永续") :
    row.productType === "tokenized-onchain" ? (en ? "Onchain" : "链上") : (en ? "Stock token" : "币股现货");
  const spread = !cached && quoted && median != null ? Number((row.change24h - median).toFixed(2)) : null;
  const compare = spread == null ? "—" : spread === 0 ? (en ? "At median" : "持平") :
    (en ? `${spread > 0 ? "+" : ""}${spread.toFixed(2)} pp` : `${spread > 0 ? "高" : "低"} ${Math.abs(spread).toFixed(2)} 个百分点`);
  return <div className="quote-row" data-testid={`home-market-${symbol}`}>
    <div className="quote-name">
      <button type="button" aria-pressed={watched} aria-label={en ? `Watch ${symbol}` : `${symbol} 自选`} onClick={() => toggleWatchlist(canonicalAssetId(row), row.id)}>
        <Star size={18} weight={watched ? "fill" : "regular"} />
      </button>
      <Link href={quoted ? assetHref(row) : `/asset/${encodeURIComponent(symbol)}`} prefetch={false}>
        <AssetLogo asset={row} size={32} />
        <span><b>{symbol}</b><small title={quoted ? `${row.venue ?? "—"} · ${type}` : undefined}>{quoted ? `${row.venue ?? "—"} · ${type}` : (en ? "Catalogue" : "仅目录")}</small></span>
      </Link>
    </div>
    <div className="quote-price" title={row.asOf}>{quoted ? price(row) : "—"}<small>{cached ? (en ? "Cached" : "缓存") : quoted ? row.quoteCurrency : (en ? "No quote" : "暂无报价")}</small></div>
    <strong data-side={!quoted || row.change24h === 0 ? "flat" : row.change24h > 0 ? "up" : "down"}>{quoted ? formatPercent(row.change24h) : "—"}</strong>
    <div className="quote-compare" title={en ? "Difference from the 24h median within this market. Scale ±2.5 pp." : "与同类资产 24 小时涨跌幅中位数之差，图示范围 ±2.5 个百分点"}>
      <div aria-hidden="true">{spread != null && <i data-up={spread > 0} style={{width: Math.min(50, Math.abs(spread) * 20) + "%"}} />}</div>
      <small>{compare}</small>
    </div>
    <div className="quote-actions">
      <button type="button" disabled={!quoted || loadingId === row.id} onClick={() => onExplain(row)}><Sparkle size={16} weight="fill" />{en ? "AI brief" : "AI 解读"}</button>
      <Link prefetch={false} href={quoted ? `/regret?text=${encodeURIComponent(buildAssetCalmPrompt(row, language))}` : "/regret"}><HandPalm size={16} />{en ? "Pause" : "帮我冷静"}</Link>
    </div>
  </div>;
}

export function HomeMarketBoard({ crypto, stocks, quotes, sample, medians, weather, cryptoFeed, stockFeed, loadingId, onExplain, usage }: Props) {
  const { language, watchlistIds } = useAppState();
  const en = language === "en";
  const [tab, setTab] = useState<Tab>("crypto");
  const [sort, setSort] = useState<0 | 1 | -1>(0);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim();
  const [scope, setScope] = useState<"all" | MarketAsset["market"]>("all");
  const ranked = useMemo(() => scope === "all" ? sample : sample.filter(row => row.market === scope), [sample, scope]);
  const ranks = useMemo(() => buildDailyRankings(ranked, 15), [ranked]);
  const saved = useMemo(() => searchQuotes(quotes.filter(row => isWatchedAsset(watchlistIds, row)), "", names), [watchlistIds, quotes]);
  const results = useMemo(() => {
    const rows = term
      ? searchQuotes(quotes, term, names, tab === "stocks" ? "stock" : "crypto")
      : tab === "saved" ? saved : tab === "crypto" ? crypto : stocks;
    if (!sort) return rows;
    return [...rows].sort((a, b) => Number(Boolean(b.feedMode)) - Number(Boolean(a.feedMode)) || sort * (a.change24h - b.change24h));
  }, [crypto, stocks, quotes, saved, tab, term, sort]);
  const loading = cryptoFeed === undefined || stockFeed === undefined;
  const stockSearch = term ? results[0]?.market === "stock" || (!results.length && tab === "stocks") : tab === "stocks";
  const params = new URLSearchParams();
  if (stockSearch) params.set("kind", "stocks");
  if (term) params.set("q", term);
  const marketsHref = params.size ? "/markets?" + params : "/markets";
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement || document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const SortIcon = !sort ? ArrowsDownUp : sort === 1 ? CaretUp : CaretDown;
  return <>
    <WeatherStrip weather={weather} sample={sample} loading={loading} />
    <div className="pulse-status">
      <FeedLabel title={en ? "Crypto" : "币圈"} feed={cryptoFeed} />
      <FeedLabel title={en ? "Tokens" : "币股"} feed={stockFeed} />
      <small><ClockClockwise size={15} />{en ? "Beijing time · 1 min refresh" : "北京时间 · 每分钟刷新"}</small>
      <Link href="/trust">{en ? "Data sources" : "数据来源"}<ArrowRight size={13} /></Link>
    </div>
    <div className="pulse-layout">
      <section className="quote-board" aria-label={en ? "Markets" : "行情看板"}>
        <header>
          <div className="quote-tabs">
            {(["crypto", "stocks", "saved"] as const).map((item, i) =>
              <button type="button" key={item} aria-pressed={!term && item === tab} onClick={() => {setTab(item); setQuery(""); setSort(0);}}>
                {item === "saved" && <Star weight="duotone" size={16} />}
                {(en ? ["Crypto", "Stock tokens", "Saved"] : ["热门币", "热门币股", "自选"])[i]}
              </button>)}
          </div>
          <small className="quote-credit">AI {usage.remaining}/{usage.limit}</small>
          <div className="quote-search">
            <MagnifyingGlass size={17} />
            <input ref={input} value={query} maxLength={60} aria-label={en ? "Search assets" : "搜索资产"} placeholder={en ? "Search quotes" : "搜索币种或币股"} onChange={event => {setQuery(event.target.value); setSort(0);}} onKeyDown={event => {if (event.key === "Escape") {setQuery(""); input.current?.blur();}}} />
            {query ? <button type="button" aria-label={en ? "Clear" : "清空搜索"} onClick={() => {setQuery(""); input.current?.focus();}}><X size={16} /></button> : <kbd>/</kbd>}
          </div>
        </header>
        <div className="quote-cols">
          <span>{term ? (en ? "Results" : "匹配资产") : (en ? "Asset / venue" : "资产 / 来源")}</span>
          <span>{en ? "Price" : "最新价"}</span>
          <button type="button" data-sorted={sort !== 0} aria-label={en ? `24h change · ${sort === -1 ? "descending" : sort ? "ascending" : "default"}` : `24h 涨跌 · ${sort === -1 ? "降序" : sort ? "升序" : "默认顺序"}`} onClick={() => setSort(sort === 0 ? -1 : sort === -1 ? 1 : 0)}>{en ? "24h" : "24h 涨跌"}<SortIcon size={13} /></button>
          <span><ChartBar size={15} />{en ? "vs. market median" : "相对同类中位数"}</span>
          <span><Sparkle weight="fill" size={14} />{en ? "Briefs left" : "今日解读剩余"} {usage.remaining}/{usage.limit}</span>
        </div>
        {results.slice(0, 12).map(row => <QuoteRow key={canonicalAssetId(row)} row={row} median={medians[row.market]} loadingId={loadingId} onExplain={onExplain} />)}
        {!results.length && <p className="quote-empty" role="status">{loading ? (en ? "Checking quotes…" : "行情加载中…") :
          term ? (en ? "No matches in this snapshot. Try the full market." : "当前快照没有匹配项，可在全部行情中继续搜索。") :
          watchlistIds.length ? (en ? "No quotes available for your saved assets." : "自选资产暂无可用报价。") : (en ? "Star an asset to see it here." : "点击资产旁的星标，就能在这里查看自选。")}</p>}
        <footer>
          <span>{term ? (en ? `Showing ${Math.min(results.length, 12)} of ${results.length}` : `匹配 ${results.length} 项，显示 ${Math.min(12, results.length)} 项`) :
            tab === "stocks" ? (en ? "Tokens do not confer shareholder rights" : "币股不等同于持有登记股票") :
            tab === "saved" ? (en ? "Up to 12 quoted assets" : "最多展示 12 个有报价的自选资产") :
            (en ? "One quote per asset" : "每个资产展示一个交易场所的报价")}</span>
          <Link href={tab === "saved" && !term ? "/watchlist" : marketsHref}>{tab === "saved" && !term ? (en ? "Manage" : "管理自选") : (en ? "All markets" : "全部行情")}<ArrowRight size={15} /></Link>
        </footer>
      </section>
      <aside className="pulse-leaders">
        <header>
          <h2><Pulse size={22} weight="bold" />{en ? "Movers" : "市场异动"}</h2>
          <nav aria-label={en ? "Filter movers" : "异动榜市场范围"}>
            {(["all", "crypto", "stock"] as const).map((value, i) =>
              <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}>
                {(en ? ["All", "Crypto", "Tokens"] : ["全部", "币圈", "币股"])[i]}
              </button>)}
          </nav>
        </header>
        <div key={scope}><Ranking rows={ranks.gainers} kind="gain" /><Ranking rows={ranks.losers} kind="loss" /></div>
        <Ranking rows={ranks.volumeSurges.slice(0, 5)} kind="volume" />
        <footer>{en ? `24h · ${ranked.length.toLocaleString("en-US")} unique assets` : `24h · 去重后 ${ranked.length.toLocaleString("en-US")} 个资产`}<Link href={scope === "stock" ? "/markets?kind=stocks" : "/markets"}>{en ? "Markets" : "查看行情"}<ArrowRight size={14}/></Link></footer>
      </aside>
    </div>
  </>;
}
