"use client";

import { ArrowUpRight, ChartBar, SquaresFour } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { useAppState } from "@/components/AppStateProvider";
import { AssetLogo } from "@/components/AssetLogo";
import { changeBucket, distribution, instrumentLink, ranges } from "@/services/discovery";
import { canonicalAssetSymbol } from "@/services/marketWeather";
import { formatPercent } from "@/services/format";
import type { MarketAsset } from "@/types/market";

export function ChangeChart({ rows, active, onSelect }: {
  rows: MarketAsset[]; active: number | null; onSelect: (index: number | null) => void;
}) {
  const en = useAppState().language === "en";
  const counts = distribution(rows);
  const peak = Math.max(1, ...counts);
  return <div className="change-chart">
    <div className="map-heading">
      <h2><ChartBar weight="duotone" />{en ? "24h distribution" : "24h 涨跌分布"}</h2>
      <button type="button" onClick={() => onSelect(null)} disabled={active === null}>
        {active === null ? (en ? "Select a range" : "点击区间筛选") : (en ? "Clear range ×" : "清除区间 ×")}
      </button>
    </div>
    <div className="change-bars">
      {counts.map((count, i) => <button type="button" key={i} data-zone={i} aria-pressed={active === i}
        disabled={!count && i !== active} onClick={() => onSelect(active === i ? null : i)}>
        <b>{count}</b><i style={{height: count ? 4 + 56 * count / peak : 1}}/><span>{ranges[i]}</span>
      </button>)}
    </div>
  </div>;
}

export function MarketMap({ crypto, stocks, sample }: { crypto: MarketAsset[]; stocks: MarketAsset[]; sample: MarketAsset[] }) {
  const en = useAppState().language === "en";
  const [side, setSide] = useState<"crypto" | "stock">("crypto");
  const [bucket, setBucket] = useState<number | null>(null);
  const universe = sample.filter(row => row.market === side);
  const tiles = bucket === null ? (side === "crypto" ? crypto : stocks).filter(row => row.feedMode === "live") :
    universe.filter(row => changeBucket(row.change24h) === bucket)
      .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h)).slice(0, 8);
  const params = new URLSearchParams({ kind: side === "stock" ? "stocks" : "crypto" });
  if (bucket !== null) params.set("range", String(bucket));
  return <section className="market-map" id="map">
    <div>
      <div className="map-heading">
        <h2><SquaresFour weight="fill" />{en ? "Market heatmap" : "行情热力图"}</h2>
        <div className="mini-switch">{(["crypto", "stock"] as const).map((market,i) =>
          <button type="button" key={market} aria-pressed={market === side}
            onClick={() => { setSide(market); setBucket(null); }}>{(en ? ["Crypto", "Tokens"] : ["币圈", "币股"])[i]}</button>)}</div>
      </div>
      <div className="map-tiles">
        {tiles.map(row => <Link href={instrumentLink(row)} key={row.id} data-zone={changeBucket(row.change24h)} prefetch={false}
          title={`${row.venue} · ${row.quoteCurrency ?? row.symbol}`}>
          <AssetLogo asset={row} size={23}/><b>{canonicalAssetSymbol(row)}</b><strong>{formatPercent(row.change24h)}</strong>
        </Link>)}
        {!tiles.length && <p>{en ? "No live quotes in this selection" : "当前范围暂无实时报价"}</p>}
      </div>
      <div className="map-caption"><span>{bucket === null ? (en ? "Featured · 24h" : "热门标的 · 24h 涨跌") :
        (en ? "Largest absolute moves · up to 8" : "按涨跌幅绝对值取前 8 项")}</span>
        <Link href={"/markets?" + params}>{en ? "Explore quotes" : "查看场所报价"}<ArrowUpRight/></Link>
      </div>
    </div>
    <div><ChangeChart rows={universe} active={bucket} onSelect={setBucket}/>
      <div className="map-caption">{en ? `${universe.length} distinct assets · live only` : `去重后 ${universe.length} 个标的 · 仅统计实时行情`}</div>
    </div>
  </section>;
}
