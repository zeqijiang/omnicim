import { useState } from "react";
import type { GeoJsonFeatureCollection, Orientation, SiteContextResult } from "../types/cim";

interface SiteMapSvgProps {
  site: SiteContextResult;
  buildings: GeoJsonFeatureCollection | null;
  parcel: GeoJsonFeatureCollection | null;
  height?: number;
}

export function SiteMapSvg({ site, buildings, parcel, height = 320 }: SiteMapSvgProps) {
  const [hovered, setHovered] = useState<{ label: string; heightM: number; role: string } | null>(null);

  const bldgs = buildings?.features || [];
  const parcels = parcel?.features || [];

  const allCoords: [number, number][] = [];
  for (const f of [...parcels, ...bldgs]) {
    const geom = f.geometry;
    const rings =
      geom.type === "Polygon"
        ? [(geom.coordinates as number[][][])[0]]
        : (geom.coordinates as number[][][][]).map((p) => p[0]);
    for (const r of rings) {
      for (const pt of r) allCoords.push([pt[0], pt[1]]);
    }
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of allCoords) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const W = 580;
  const H = height;
  const pad = 22;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;

  const toSvg = ([x, y]: [number, number]): [number, number] => [
    offX + (x - minX) * scale,
    H - (offY + (y - minY) * scale),
  ];

  const polyPath = (ring: number[][]) =>
    ring
      .map((p, i) => {
        const [sx, sy] = toSvg([p[0], p[1]]);
        return `${i === 0 ? "M" : "L"}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(" ") + " Z";

  const orientations: Orientation[] = ["south", "west", "east", "north"];

  return (
    <div className="space-y-3">
      <div className="canvas-stage relative overflow-hidden rounded-xl">
        {allCoords.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-sm text-[var(--text-muted)]">
            暂无场地矢量几何数据
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ height }}>
            {parcels.map((pf, idx) => {
              const ring = (pf.geometry.coordinates as number[][][])[0];
              return (
                <path
                  key={`parcel-${idx}`}
                  d={polyPath(ring)}
                  fill="rgba(16,185,129,0.07)"
                  stroke="var(--accent-emerald)"
                  strokeDasharray="6,4"
                  strokeWidth={1.6}
                />
              );
            })}

            {bldgs.map((bf, idx) => {
              const isTarget = bf.properties.role === "target";
              const h = Number(bf.properties.height_m || 18);
              const rawId = String(bf.properties.id || `B${idx}`);
              const shortLabel = isTarget ? "TARGET" : rawId.replace(/^NB_/, "");
              const ring =
                bf.geometry.type === "Polygon"
                  ? (bf.geometry.coordinates as number[][][])[0]
                  : (bf.geometry.coordinates as number[][][][])[0][0];
              const pts = ring.map((p) => toSvg([p[0], p[1]]));
              const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
              const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;

              const fill = isTarget
                ? "rgba(16,185,129,0.38)"
                : h >= 35
                  ? "rgba(239,68,68,0.28)"
                  : "rgba(56,189,248,0.22)";
              const stroke = isTarget
                ? "var(--accent-emerald)"
                : h >= 35
                  ? "var(--accent-red)"
                  : "var(--accent-sky)";

              return (
                <g
                  key={`bldg-${idx}`}
                  className="cursor-pointer"
                  onMouseEnter={() =>
                    setHovered({
                      label: String(bf.properties.name || rawId),
                      heightM: h,
                      role: isTarget ? "目标优化建筑" : "周边遮挡建筑",
                    })
                  }
                  onMouseLeave={() => setHovered(null)}
                >
                  <path d={polyPath(ring)} fill={fill} stroke={stroke} strokeWidth={isTarget ? 2.4 : 1.5} />
                  <text
                    x={cx.toFixed(1)}
                    y={(cy - 3).toFixed(1)}
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontSize={isTarget ? 9.5 : 8}
                    fontWeight={isTarget ? 700 : 600}
                  >
                    {shortLabel}
                  </text>
                  <text
                    x={cx.toFixed(1)}
                    y={(cy + 8).toFixed(1)}
                    textAnchor="middle"
                    fill="var(--text-secondary)"
                    fontSize={8.5}
                  >
                    {h}m
                  </text>
                </g>
              );
            })}

            <text x={W - 30} y={24} fill="var(--text-secondary)" fontSize={12} fontWeight={700}>
              N ↑
            </text>
          </svg>
        )}

        {hovered && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-1.5 text-xs shadow-md backdrop-blur-sm">
            <span className="font-semibold text-[var(--text-primary)]">{hovered.label}</span>
            <span className="ml-2 text-[var(--text-secondary)]">
              {hovered.role} · 高度 {hovered.heightM}m
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {orientations.map((o) => {
          const ob = site.facade_obstructions[o];
          const heavy = ob.max_obstruction_angle_deg >= 55;
          return (
            <div key={o} className="elevated-box rounded-xl p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                {o} 遮挡仰角
              </div>
              <div
                className="mt-0.5 text-base font-bold tabular-nums"
                style={{ color: heavy ? "var(--accent-amber)" : "var(--accent-sky)" }}
              >
                {ob.max_obstruction_angle_deg.toFixed(1)}°
              </div>
              <div className="text-[11.5px] text-[var(--text-secondary)]">
                得热折减 {ob.solar_reduction_factor.toFixed(2)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
