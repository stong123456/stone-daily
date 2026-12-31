"use client";

import type { MarketAsset } from "@/types/market";
import { AssetRow } from "@/components/AssetRow";
import { useAppState } from "@/components/AppStateProvider";
import { isWatchedAsset } from "@/services/marketWeather";

export function MarketTable({ diffs, assets, watchlistIds, loadingId, onExplain, onCalm, onToggleWatchlist }: {
  diffs: Map<string,number>;
  assets: MarketAsset[];
  watchlistIds: string[];
  loadingId: string | null;
  onExplain: (asset: MarketAsset) => void;
  onCalm: (asset: MarketAsset) => void;
  onToggleWatchlist: (id: string, legacyId?: string) => void;
}) {
  const { language } = useAppState();
  const en = language === "en";
  return (
    <div className="market-table" role="table" aria-label={en ? "Asset markets" : "资产行情"}>
      <div className="market-table__head" role="row">
        <span role="columnheader">{en ? "Asset" : "资产"}</span>
        <span role="columnheader">{en ? "Current price" : "当前价格"}</span>
        <span role="columnheader">{en ? "24h change" : "24h 涨跌"}</span>
        <span role="columnheader">{en ? "Volume" : "成交量"}</span>
        <span role="columnheader" title={en ? "Same asset, product and quote currency · live only" : "同一标的、产品类型及计价币，仅使用实时报价"}>{en ? "Price vs venue median" : "较同类场所中位价"}</span>
        <span role="columnheader">{en ? "Actions" : "操作"}</span>
      </div>
      {assets.map((asset) => (
        <AssetRow
          asset={asset}
          difference={diffs.get(asset.id)}
          isWatched={isWatchedAsset(watchlistIds, asset)}
          key={asset.id}
          loading={loadingId === asset.id}
          onCalm={onCalm}
          onExplain={onExplain}
          onToggleWatchlist={onToggleWatchlist}
        />
      ))}
    </div>
  );
}
