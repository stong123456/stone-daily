"use client";

import {
  ArrowRight,
  Brain,
  CalendarCheck,
  CalendarDots,
  ClockCounterClockwise,
  ImageSquare,
  Star,
  ChartLineUp,
  CheckCircle,
  Broadcast,
  FirstAid,
  Leaf,
  ListChecks,
  Newspaper,
  NotePencil,
  Scales,
  ShieldCheck,
  Sparkle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { AIExplanationModal } from "@/components/AIExplanationModal";
import { useAppState } from "@/components/AppStateProvider";
import { AssetLogo } from "@/components/AssetLogo";
import { FeatureCard } from "@/components/FeatureCard";
import { MarketTemperatureCard } from "@/components/MarketTemperatureCard";
import { ShareCardButton } from "@/components/ShareCardButton";
import { expandedCryptoData, expandedStockData } from "@/data/expandedMarket";
import { useAIUsage } from "@/hooks/useAIUsage";
import { buildAssetCalmPrompt, generateCachedAssetExplanation } from "@/services/aiAnalysis";
import { buildFocusShortlist, featuredCryptoSymbols, featuredStockSymbols, selectFeaturedAssets } from "@/services/dailyMarket";
import { formatPercent } from "@/services/format";
import { HomeMarketBoard } from "@/components/HomeMarketBoard";
import { marketSample, quotedAssets } from "@/services/homeMarket";
import { fetchMarketFeed, type MarketFeedResult } from "@/services/marketProviders";
import { buildMarketWeather, canonicalAssetId, canonicalAssetSymbol, isWatchedAsset, type LiveMarketWeather } from "@/services/marketWeather";
import { localizeAssetCopy, localizeMarketWeather } from "@/services/localization";
import { buildMarketShareContent } from "@/services/shareCard";
import type { AIExplanation, MarketAsset } from "@/types/market";

function useHomeFeed(kind: "crypto" | "stocks") {
  const [feed, setFeed] = useState<MarketFeedResult | null>();
  useEffect(() => {
    let active = true;
    const load = () => fetchMarketFeed(kind)
      .then(value => { if (active) setFeed(value); })
      .catch(() => { if (active) setFeed(null); });
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [kind]);
  return feed;
}

function useBoardData() {
  const cryptoFeed = useHomeFeed("crypto");
  const stockFeed = useHomeFeed("stocks");
  return useMemo(() => {
    const crypto = quotedAssets(cryptoFeed);
    const stocks = quotedAssets(stockFeed);
    const cryptoSample = marketSample(crypto);
    const stockSample = marketSample(stocks);
    const sample = [...cryptoSample.representatives, ...stockSample.representatives];
    const weather = cryptoSample.representatives.length && stockSample.representatives.length && cryptoFeed && stockFeed
      ? buildMarketWeather({
        cryptoAssets: cryptoSample.representatives, stockAssets: stockSample.representatives,
        cryptoProviders: cryptoFeed.providers, stockProviders: stockFeed.providers,
        cryptoMode: cryptoFeed.mode, stockMode: stockFeed.mode,
        updatedAt: [cryptoFeed.updatedAt, stockFeed.updatedAt].sort()[0],
      }) : null;
    return {
      cryptoFeed, stockFeed, sample, weather, quotes: [...crypto, ...stocks],
      crypto: selectFeaturedAssets([...crypto, ...expandedCryptoData], featuredCryptoSymbols),
      stocks: selectFeaturedAssets([...stocks, ...expandedStockData], featuredStockSymbols),
      medians: { crypto: cryptoSample.median, stock: stockSample.median },
    };
  }, [cryptoFeed, stockFeed]);
}

function DailyFocusBoard({ assets, loadingId, onExplain }: { assets: MarketAsset[]; loadingId: string | null; onExplain: (asset: MarketAsset) => void }) {
  const { language } = useAppState();
  const en = language === "en";
  const focusAssets = buildFocusShortlist(assets);
  return (
    <section className="daily-focus-board" aria-label={en ? "Today's focus list" : "今日关注清单"} data-testid="home-focus-board">
      <div className="daily-focus-board__main">
        <header className="daily-focus-board__heading"><div><span>{en ? "Today’s shortlist" : "今日关注清单"}</span><h2>{en ? `Start with these ${focusAssets.length} moves` : `先看这 ${focusAssets.length} 个异动`}</h2><p>{en ? "Selected from the popular crypto and tokenized-stock board by absolute 24-hour move. A move is a clue, not a recommendation." : "从热门币与热门币股中按 24 小时绝对振幅筛选。异动只是线索，不是推荐。"}</p></div><Link href="/markets">{en ? "Open all markets" : "查看完整行情"}<ArrowRight size={15} /></Link></header>
        <div className="daily-focus-list">{focusAssets.map((asset, index) => {
          const copy = localizeAssetCopy(asset, language);
          return <article className="daily-focus-item" key={canonicalAssetId(asset)}>
            <b>{String(index + 1).padStart(2, "0")}</b>
            <AssetLogo asset={asset} size={38} />
            <div className="daily-focus-item__asset"><span><strong>{canonicalAssetSymbol(asset)}</strong><small>{asset.venue ?? copy.name}</small></span><em className={asset.change24h >= 0 ? "is-positive" : "is-negative"}>{formatPercent(asset.change24h)}</em></div>
            <p>{copy.aiHint}</p>
            <div className="daily-focus-item__actions"><button className="row-action" disabled={loadingId === asset.id} onClick={() => onExplain(asset)} type="button"><Brain size={15} />{en ? "AI brief" : "AI 解读"}</button><Link className="row-action" href={`/asset/${encodeURIComponent(canonicalAssetSymbol(asset))}`}>{en ? "Evidence" : "查看依据"}<ArrowRight size={13} /></Link></div>
          </article>;
        })}</div>
      </div>
      <aside className="decision-checklist"><header><ListChecks size={25} weight="duotone" /><div><span>{en ? "One-minute check" : "一分钟决策检查"}</span><h2>{en ? "Before you act" : "行动之前，先核对三件事"}</h2></div></header><ol><li><Broadcast size={19} /><span><strong>{en ? "Check the source" : "先看来源"}</strong><small>{en ? "Is this one venue, a cached quote or a truly comparable market?" : "这是单一交易所、缓存报价，还是可比较的同类市场？"}</small></span></li><li><Scales size={19} /><span><strong>{en ? "Check confirmation" : "再看共振"}</strong><small>{en ? "Did related assets and volume confirm the move, or is it isolated?" : "相关资产与量能是否同步，还是只有一个标的在动？"}</small></span></li><li><NotePencil size={19} /><span><strong>{en ? "Write the invalidation" : "写下失效条件"}</strong><small>{en ? "Define what would prove your current idea wrong before committing." : "行动前先写清楚：出现什么情况，说明自己判断错了？"}</small></span></li></ol><Link className="button button--soft" href="/regret"><FirstAid size={17} />{en ? "Run the pause check" : "做一次冷静检查"}<ArrowRight size={15} /></Link>
      </aside>
    </section>
  );
}

function LensDashboard({ previewAssets, weather }: { previewAssets: MarketAsset[]; weather: LiveMarketWeather }) {
  const { language } = useAppState();
  const en = language === "en";
  return (
    <section className="lens-dashboard" aria-label={en ? "Signal lens" : "信号透镜"}>
      <article className="plain-briefing">
        <div className="section-heading"><div><span>{en ? "Generated by Stone Daily AI" : "Stone Daily AI 生成"}</span><h2>{en ? "Today's market, in plain language" : "今天的市场，人话版"}</h2></div><span className="status-tag">{en ? "AI brief" : "AI 早报"}</span></div>
        <p className="plain-briefing__lead">{weather.headline}</p>
        <div className="plain-briefing__points"><article><ChartLineUp size={21} /><div><h3>{en ? "What happened" : "发生了什么"}</h3><p>{en ? `Breadth is ${weather.breadth}% and the median representative move is ${weather.volatility}%.` : `全市场上涨广度 ${weather.breadth}%，代表资产中位振幅 ${weather.volatility}%。`}</p></div></article><article><Sparkle size={21} /><div><h3>{en ? "What may matter" : "可能相关的因素"}</h3><p>{en ? "Venue flows, product structure and macro expectations can move together, but correlation is not proof of cause." : "平台资金、产品结构与宏观预期可能共同作用，但相关不等于因果。"}</p></div></article><article><ShieldCheck size={21} /><div><h3>{en ? "Do not overread it" : "别过度解读"}</h3><p>{en ? "One data point does not define a trend, and a rebound is not automatically a reversal." : "一次数据不决定趋势，反弹也不等于反转。"}</p></div></article></div>
        <div className="plain-briefing__note"><Leaf size={18} />{en ? "Risk note: stay diversified and leave room between information and action." : "风险提醒：保持分散，给决定留一点缓冲。"}</div>
      </article>
      <aside className="lens-meters">
        <MarketTemperatureCard detail={en ? `Breadth ${weather.stockBreadth}%; underlying symbols deduplicated.` : `上涨广度 ${weather.stockBreadth}%，基础标的已去重。`} label={en ? "Tokenized stocks" : "币股温度"} value={weather.stockTemperature} />
        <MarketTemperatureCard detail={en ? `Breadth ${weather.cryptoBreadth}%; symbols deduplicated.` : `上涨广度 ${weather.cryptoBreadth}%，币种代码已去重。`} label={en ? "Crypto" : "币圈温度"} value={weather.cryptoTemperature} />
        <MarketTemperatureCard detail={en ? `${weather.highVolatilityShare}% of representative assets moved more than 5%.` : `${weather.highVolatilityShare}% 的代表资产振幅超过 5%。`} kind="fomo" label={en ? "FOMO index" : "FOMO 指数"} value={weather.fomoIndex} />
      </aside>
      <div className="ticker-rail">{previewAssets.map((asset) => <span key={asset.id}><small>{asset.symbol}</small><strong>{asset.price.toLocaleString()}</strong><em className={asset.change24h >= 0 ? "is-positive" : "is-negative"}>{formatPercent(asset.change24h)}</em></span>)}</div>
      <div className="lens-table"><div className="section-heading"><div><span>{en ? "Core assets" : "核心资产"}</span><h2>{en ? "Signal quality matters as much as direction" : "不只看涨跌，也看信号质量"}</h2></div><Link href="/markets">{en ? "Full markets" : "完整行情"} <ArrowRight size={16} /></Link></div>{previewAssets.map((asset) => { const copy = localizeAssetCopy(asset, language); return <div className="lens-row" key={asset.id}><strong>{asset.symbol}</strong><span>{copy.name}</span><em>{formatPercent(asset.change24h)}</em><p>{copy.aiHint}</p><span className="status-tag">{copy.aiTag}</span></div>; })}</div>
    </section>
  );
}

function CalmDashboard({ cryptoAssets, stockAssets, weather }: { cryptoAssets: MarketAsset[]; stockAssets: MarketAsset[]; weather: LiveMarketWeather }) {
  const { language } = useAppState();
  const en = language === "en";
  return (
    <section className="calm-dashboard" aria-label={en ? "Calm check-in" : "冷静打卡"}>
      <article className="calm-checkin">
        <img alt={weather.weather} src="/assets/market-weather.png" />
        <div className="calm-checkin__weather"><strong>{weather.weather}</strong><span>{en ? "Market breadth" : "全市场上涨广度"} {weather.breadth}%</span></div>
        <div className="calm-checkin__main"><h2>{en ? "Could today's market pull you into an impulsive decision?" : "今天的市场，会让你上头吗？"}</h2><div className="calm-meter"><span>{en ? "Market FOMO index" : "市场 FOMO 指数"}</span><strong>{weather.fomoIndex}<small>/100</small></strong><div className="meter"><span style={{ width: `${weather.fomoIndex}%` }} /></div><div><small>{en ? "Clear" : "理性"}</small><small>{en ? "Neutral" : "中性"}</small><small>{en ? "Impulsive" : "容易上头"}</small></div></div></div>
        <div className="calm-checkin__quote"><span>{en ? "One line from AI" : "AI 今日一句话"}</span><p>{weather.headline}</p></div>
        <div className="calm-checkin__bottom"><p><ShieldCheck size={17} />{en ? "A quote is information, not an instruction. Understand first, decide second." : "行情只是信息，不是行动指令。先看清，再决定。"}</p><Link href="/regret"><FirstAid size={17} />{en ? "Pause button" : "后悔药按钮"}</Link></div>
      </article>
      <div className="calm-markets"><MarketMini title={en ? "Tokenized stocks" : "币股"} assets={stockAssets.slice(0, 4)} /><MarketMini title={en ? "Crypto" : "币圈"} assets={cryptoAssets.slice(0, 4)} /></div>
      <Link className="detox-strip" href="/detox"><span className="detox-strip__icon"><Brain size={26} weight="duotone" /></span><span><strong>{en ? "Hype detox" : "热点拆弹器"}</strong><small>{en ? "Give AI a bold claim and separate its facts, inference and emotional pressure." : "把让你心动的“暴论”交给 AI，拆出事实、推测与情绪。"}</small></span><span className="detox-strip__input">{en ? "Paste the market claim you saw…" : "把你看到的热点观点贴在这里…"}</span><span className="button button--warning">{en ? "Analyze" : "拆解一下"}</span></Link>
    </section>
  );
}

function MarketMini({ title, assets }: { title: string; assets: MarketAsset[] }) {
  const { language } = useAppState();
  const en = language === "en";
  return <section className="market-mini"><div className="section-heading"><div><span>{en ? "Intraday updates" : "盘中更新"}</span><h2>{title}</h2></div><Link href="/markets">{en ? "More" : "更多"} <ArrowRight size={14} /></Link></div>{assets.map((asset) => { const copy = localizeAssetCopy(asset, language); return <div className="market-mini__row" key={asset.id}><AssetLogo asset={asset} size={28} /><span><strong>{asset.symbol}</strong><small>{copy.name}</small></span><strong>${asset.price.toLocaleString()}</strong><em className={asset.change24h >= 0 ? "is-positive" : "is-negative"}>{formatPercent(asset.change24h)}</em><p>{copy.aiHint}</p></div>; })}</section>;
}

export function HomeDashboard() {
  const { language, mode, addRecord, records, watchlistIds } = useAppState();
  const en = language === "en";
  const aiUsage = useAIUsage();
  const board = useBoardData();
  const cryptoAssets = board.crypto.filter(row => row.feedMode === "live");
  const stockAssets = board.stocks.filter(row => row.feedMode === "live");
  const previewAssets = [...cryptoAssets.slice(0, 3), ...stockAssets.slice(0, 2)];
  const watched = board.sample.filter(row => isWatchedAsset(watchlistIds, row)).slice(0, 4);
  const displayWeather = board.weather && localizeMarketWeather(board.weather, language);
  const requestId = useRef(0);
  const [selected, setSelected] = useState<MarketAsset | null>(null);
  const [explanation, setExplanation] = useState<AIExplanation | null>(null);
  const [explanationBlocked, setExplanationBlocked] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const explain = async (asset: MarketAsset) => {
    const request = ++requestId.current;
    setSelected(asset);
    setExplanation(null);
    if (!aiUsage.consume()) {
      setExplanationBlocked(true);
      return;
    }
    setExplanationBlocked(false);
    setLoadingId(asset.id);
    const result = await generateCachedAssetExplanation(asset, language);
    if (request !== requestId.current) return;
    setExplanation(result);
    addRecord({ input: `${asset.symbol} · ${asset.venue ?? (en ? "Aggregated feed" : "综合行情")}`, type: "ai", summary: result.plainSummary });
    setLoadingId(null);
  };

  return (
    <>
      <section className="daily-command">
        <HomeMarketBoard {...board} weather={displayWeather} loadingId={loadingId} onExplain={explain} usage={aiUsage} />
        <footer className="daily-command__personal"><section><header><h3><Star aria-hidden size={19} weight="duotone" />{en ? `Watchlist (${watchlistIds.length})` : `自选资产（${watchlistIds.length}）`}</h3><Link href="/watchlist">{en ? "Manage" : "管理"}</Link></header>{watched.length ? <div>{watched.map((asset) => <Link href={`/asset/${encodeURIComponent(canonicalAssetSymbol(asset))}`} key={canonicalAssetId(asset)}><AssetLogo asset={asset} size={23} /><strong>{canonicalAssetSymbol(asset)}</strong><em className={asset.change24h >= 0 ? "is-positive" : "is-negative"}>{formatPercent(asset.change24h)}</em></Link>)}</div> : <p>{en ? "Star a few assets you genuinely follow." : "先给真正需要持续关注的资产点亮星标。"}</p>}</section><section><header><h3><ClockCounterClockwise aria-hidden size={19} weight="duotone" />{en ? "Recent AI / pause records" : "最近 AI / 冷静记录"}</h3><Link href="/history">{en ? "View all" : "查看全部"}</Link></header>{records.length ? <ol>{records.slice(0, 3).map((record) => <li key={record.id}><span>{record.type === "ai" ? (en ? "AI" : "解读") : record.type === "regret" ? (en ? "Pause" : "冷静") : (en ? "Detox" : "拆弹")}</span><p>{record.summary}</p></li>)}</ol> : <p>{en ? "Your daily market journal starts with the first AI brief." : "第一次 AI 解读后，你的市场冷静日记就会从这里开始。"}</p>}</section><section className="daily-share"><header><h3><ImageSquare aria-hidden size={19} weight="duotone" />{en ? "Share today’s context" : "生成今日分享图"}</h3></header><p>{en ? "Share weather, breadth, leaders, laggards and risk context in one X-ready image." : "把天气、市场广度、领涨领跌与风险线索合成一张适合发 X 的图片。"}</p>{displayWeather ? <ShareCardButton compact content={buildMarketShareContent(displayWeather, language)} /> : <p>{en ? "Waiting for both markets" : "等待两类市场报价齐备"}</p>}</section></footer>
      </section>
      {mode === "brief" ? (previewAssets.length > 0 && <DailyFocusBoard assets={[...cryptoAssets, ...stockAssets]} loadingId={loadingId} onExplain={explain} />) :
        displayWeather && (mode === "lens" ? <LensDashboard previewAssets={previewAssets} weather={displayWeather} /> : <CalmDashboard cryptoAssets={cryptoAssets} stockAssets={stockAssets} weather={displayWeather} />)}
      <section className="daily-entry-grid" aria-label={en ? "Daily content" : "每日内容入口"}>
        <Link className="daily-entry-card daily-entry-card--hot" href="/hotspots"><span><Newspaper size={24} weight="duotone" /></span><div><small>Daily pulse</small><h2>{en ? "Daily Pulse" : "每日热点"}</h2><p>{en ? "Understand the themes moving tokenized stocks, crypto and sentiment in three minutes." : "三分钟看懂今天真正影响币股、币圈和市场情绪的主线。"}</p></div><ArrowRight size={18} /></Link>
        <Link className="daily-entry-card" href="/calendar"><span><CalendarCheck size={24} weight="duotone" /></span><div><small>Macro schedule</small><h2>{en ? "Economic Calendar" : "财经日历"}</h2><p>{en ? "View central-bank decisions, inflation, jobs and growth releases in Beijing time." : "按北京时间查看央行决议、通胀、就业和增长数据等高影响事件。"}</p></div><ArrowRight size={18} /></Link>
        <Link className="daily-entry-card" href="/today"><span><CalendarDots size={24} weight="duotone" /></span><div><small>Market memory</small><h2>{en ? "On This Day" : "历史上的今天"}</h2><p>{en ? "Use past institutions, crises and cycles as reference points for understanding today." : "从过去的制度、危机和周期里，找到理解今天的参照物。"}</p></div><ArrowRight size={18} /></Link>
      </section>
      <section className="home-section"><div className="section-intro"><span>{en ? "Three things are enough" : "三件事，足够了"}</span><h2>{en ? "Understand the market. Remove noise. Slow impulse." : "看懂行情，拆掉噪音，拦住冲动"}</h2><p>{en ? "Stone Daily does not decide for you. It makes information clearer and emotion more visible." : "Stone Daily 不试图替你决定，只把信息变得更清楚，把情绪变得更可见。"}</p></div><div className="feature-grid"><FeatureCard Icon={ChartLineUp} number="01" title={en ? "Search the whole market" : "全市场行情搜索"}>{en ? "Explore crypto and tokenized-stock catalogues while keeping spot, onchain tokens and perpetuals distinct." : "覆盖币圈与币股目录，并明确区分现货、链上代币和永续合约。"}</FeatureCard><FeatureCard Icon={Brain} number="02" title={en ? "AI move explanations" : "AI 涨跌解释"}>{en ? "See not only how much an asset moved, but possible context and common interpretation errors." : "不只告诉你动了多少，还用人话解释可能原因和常见误区。"}</FeatureCard><FeatureCard Icon={FirstAid} number="03" title={en ? "Decision pause button" : "后悔药按钮"}>{en ? "Before acting, let your future self challenge the reasons driving you now." : "做决定之前，让未来的自己回来提醒现在的自己。"}</FeatureCard></div></section>
      <section className="principles"><div><span>{en ? "Our principles" : "我们的原则"}</span><h2>{en ? "Protect understanding before optimizing speed" : "先保护理解，再谈速度"}</h2></div><ul><li><CheckCircle size={19} />{en ? "No investment advice" : "不提供投资建议"}</li><li><CheckCircle size={19} />{en ? "No promised returns" : "不承诺任何收益"}</li><li><CheckCircle size={19} />{en ? "No manufactured anxiety" : "不制造焦虑"}</li><li><CheckCircle size={19} />{en ? "No decisions made for users" : "不替用户做决定"}</li><li><CheckCircle size={19} />{en ? "Only clearer information, visible risk and slower impulse" : "只帮助理解信息、识别风险、延迟冲动"}</li></ul></section>
      <AIExplanationModal asset={selected} blocked={explanationBlocked} explanation={explanation} onClose={() => setSelected(null)} open={Boolean(selected)} usage={aiUsage} />
    </>
  );
}
