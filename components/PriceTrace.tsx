"use client";

import { ChartLine } from "@phosphor-icons/react";
import { useState } from "react";
import { useAppState } from "@/components/AppStateProvider";
import { assetVolatility } from "@/services/assetDetail";
import type { MarketCandle } from "@/types/market";

const time = (stamp: number) => new Date(stamp).toLocaleTimeString("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit" });
const price = (value: number) => value.toLocaleString("en-US", { maximumSignificantDigits: 8 });

export function PriceTrace({ candles, venue }: { candles: MarketCandle[]; venue?: string }) {
  const en = useAppState().language === "en";
  const [cursor, setCursor] = useState<number | null>(null);
  const [hours, setHours] = useState(24);
  const points = candles.filter(row => Number.isFinite(row.close) && row.close > 0 && Number.isFinite(row.time) && row.time > 0)
    .sort((a,b) => a.time - b.time).slice(-hours);
  const last = points.length - 1;
  const index = Math.min(last, cursor ?? last);
  const tick = points[index];
  const values = points.map(row => row.close);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (i: number) => 720 * i / (last || 1);
  const y = (i: number) => high === low ? 100 : 180 - 160 * (values[i] - low) / (high - low);
  const line = points.map((_, i) => (i ? "L" : "M") + x(i) + "," + y(i)).join(" ");
  return <article className="asset-price-card price-trace">
    <div className="asset-card-heading">
      <span><ChartLine size={18}/>{en ? "Derivative reference · 1h" : "衍生品参考 · 小时线"}</span>
      {candles.length >= 2 && <div className="mini-switch">{[6,12,24].filter(n => n === 24 || candles.length > n).map(n =>
        <button type="button" key={n} aria-pressed={hours === n} onClick={() => { setHours(n); setCursor(null); }}>{n}H</button>)}</div>}
    </div>
    {last > 0 ? <>
      <div className="trace-info"><strong>{venue} · {price(tick.close)} USDT</strong>
        <span>{time(tick.time)} {en ? "Beijing" : "北京时间"}</span></div>
      <div className="trace-grid" data-direction={values[last] >= values[0] ? "up" : "down"}>
        <svg viewBox="0 0 720 200" preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id="trace-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".21"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
          <path d={line + "L720,200 L0,200 Z"} fill="url(#trace-area)" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
          <path d={`M${x(index)} 0v200`} stroke="currentColor" strokeDasharray="4 4"/>
        </svg>
        <i style={{left: "clamp(6px, " + x(index) / 7.2 + "%, 100% - 6px)", top: y(index) / 2 + "%"}}/>
        <input type="range" min={0} max={last} value={index} aria-label={en ? "Inspect hourly close" : "查看每小时收盘价"}
          aria-valuetext={time(tick.time) + " " + price(tick.close)} onChange={event => setCursor(Number(event.target.value))}
          onPointerMove={event => {
            if (event.pointerType !== "mouse") return;
            const box = event.currentTarget.getBoundingClientRect();
            setCursor(Math.max(0, Math.round((event.clientX - box.left) / box.width * last)));
          }}/>
      </div>
      <div className="trace-info"><span>{time(points[0].time)}</span><span>{en ? "Close range" : "收盘价区间"} {price(low)} – {price(high)}</span><span>{time(points[last].time)}</span></div>
      <footer><span>{points.length} {en ? "hourly candles" : "根小时 K 线"}</span>
        <strong>{en ? "Average hourly move" : "平均小时波动"} {assetVolatility(points).toFixed(2)}%</strong></footer>
    </> : <div className="asset-chart-empty">{en ? "No comparable hourly series for this product." : "当前产品暂无可比较的小时行情。"}</div>}
  </article>;
}
