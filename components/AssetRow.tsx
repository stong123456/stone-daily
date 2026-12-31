"use client";

import { Brain, FirstAid, Star } from "@phosphor-icons/react";
import Link from "next/link";
import { AssetLogo } from "@/components/AssetLogo";
import { useAppState } from "@/components/AppStateProvider";
import { formatCompact, formatPercent } from "@/services/format";
import { instrumentLink, quotePrice } from "@/services/discovery";
import { assetProductLabel } from "@/services/assetDetail";
import { localizeAssetCopy } from "@/services/localization";
import { canonicalAssetId, canonicalAssetSymbol } from "@/services/marketWeather";
import type { MarketAsset } from "@/types/market";

export function AssetRow({
  asset,
  difference,
  isWatched,
  onExplain,
  onCalm,
  onToggleWatchlist,
  loading = false,
  compact = false,
}: {
  asset: MarketAsset;
  difference?: number;
  isWatched: boolean;
  onExplain: (asset: MarketAsset) => void;
  onCalm: (asset: MarketAsset) => void;
  onToggleWatchlist: (id: string, legacyId?: string) => void;
  loading?: boolean;
  compact?: boolean;
}) {
  const { language } = useAppState();
  const en = language === "en";
  const copy = localizeAssetCopy(asset, language);
  return (
    <div className={`asset-row ${compact ? "asset-row--compact" : ""}`} role="row">
      <Link className="asset-cell asset-cell--name asset-cell--link" prefetch={false} href={instrumentLink(asset)} role="cell">
        <AssetLogo asset={asset} />
        <span><strong>{canonicalAssetSymbol(asset)}</strong><small>{asset.venue ?? copy.name} · {asset.quoteCurrency ?? asset.symbol}</small></span>
      </Link>
      <div className="asset-cell asset-cell--price" role="cell"><strong>{quotePrice(asset)}</strong><small>{asset.feedMode === "cached" ? (en ? "Cached" : "缓存") : assetProductLabel(asset, language)}</small></div>
      <div className={`asset-cell asset-change ${asset.change24h >= 0 ? "is-positive" : "is-negative"}`} role="cell">{formatPercent(asset.change24h)}</div>
      {compact ? null : <div className="asset-cell asset-cell--volume" role="cell">{asset.volume > 0 ? (en ? asset.volume.toLocaleString("en-US", {notation:"compact"}) : formatCompact(asset.volume)) : "—"}</div>}
      {!compact && <div className="asset-cell asset-cell--ai venue-gap" role="cell">
        {difference == null ? <small>{en ? "No comparable quote" : "暂无可比报价"}</small> : <>
          <div aria-hidden="true"><i data-above={difference > 0} style={{width: Math.min(50, Math.abs(difference) * 100) + "%"}}/></div>
          <small>{Math.abs(difference) < .005 ? (en ? "At median" : "接近中位价") : formatPercent(difference)}</small>
        </>}
      </div>}
      <div className="asset-cell asset-actions" role="cell">
        <button className="row-action" disabled={loading} onClick={() => onExplain(asset)} type="button"><Brain size={16} /> {en ? "AI brief" : "AI 解读"}</button>
        <button className="row-action" onClick={() => onCalm(asset)} type="button"><FirstAid size={16} /> {en ? "Help me pause" : "帮我冷静"}</button>
        <button aria-label={isWatched ? (en ? `Remove ${asset.symbol} from watchlist` : `移除 ${asset.symbol} 自选`) : (en ? `Add ${asset.symbol} to watchlist` : `将 ${asset.symbol} 加入自选`)} className="row-action row-action--icon" data-active={isWatched} onClick={() => onToggleWatchlist(canonicalAssetId(asset), asset.id)} type="button"><Star size={17} weight={isWatched ? "fill" : "regular"} /></button>
      </div>
    </div>
  );
}
