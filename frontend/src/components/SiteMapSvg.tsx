import { useState } from "react";
import type { GeoJsonFeatureCollection, Orientation, SiteContextResult } from "../types/cim";

interface SiteMapSvgProps {
  site: SiteContextResult;
  buildings: GeoJsonFeatureCollection | null;
  parcel: GeoJsonFeatureCollection | null;
  height?: number;
}

const ORIENT_LABEL: Record<Orientation, string> = {
  south: "南面",
  west: "西面",
  east: "东面",
  north: "北面",
};

export function SiteMapSvg({ site, buildings, parcel, height = 340 }: SiteMapSvgProps) {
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
  const pad = 24;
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
    <div className="space-y-4">
      <div className="canvas-stage relative overflow-hidden rounded-xl">
        {allCoords.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-sm text-[var(--text-muted)]">
            暂无场地矢量图
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ height }}>
            {parcels.map((pf, idx) => {
              const ring = (pf.geometry.coordinates as number[][][])[0];
              return (
                <path
                  key={`parcel-${idx}`}
                  d={polyPath(ring)}
                  fill="rgba(61,115,86,0.06)"
                  stroke="var(--accent-sage)"
                  strokeDasharray="6,4"
                  strokeWidth={1.4}
                />
              );
            })}

            {bldgs.map((bf, idx) => {
              const isTarget = bf.properties.role === "target";
              const h = Number(bf.properties.height_m || 18);
              const rawId = String(bf.properties.id || `B${idx}`);
              const shortLabel = isTarget ? "改造建筑" : rawId.replace(/^NB_/, "");
              const ring =
                bf.geometry.type === "Polygon"
                  ? (bf.geometry.coordinates as number[][][])[0]
                  : (bf.geometry.coordinates as number[][][][])[0][0];
              const pts = ring.map((p) => toSvg([p[0], p[1]]));
              const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
              const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;

              const fill = isTarget
                ? "rgba(61,115,86,0.28)"
                : h >= 35
                  ? "rgba(194,89,52,0.24)"
                  : "rgba(181,122,43,0.16)";
              const stroke = isTarget
                ? "var(--accent-sage)"
                : h >= 35
                  ? "var(--accent-primary)"
                  : "var(--accent-ochre)";

              return (
                <g
                  key={`bldg-${idx}`}
                  className="cursor-pointer"
                  onMouseEnter={() =>
                    setHovered({
                      label: String(bf.properties.name || rawId),
                      heightM: h,
                      role: isTarget ? "当前改造建筑" : "周边建筑",
                    })
                  }
                  onMouseLeave={() => setHovered(null)}
                >
                  <path d={polyPath(ring)} fill={fill} stroke={stroke} strokeWidth={isTarget ? 2.2 : 1.3} />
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

            <text x={W - 30} y={24} fill="var(--text-muted)" fontSize={11.5} fontWeight={600}>
              N ↑
            </text>
          </svg>
        )}

        {hovered && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-1.5 text-xs shadow-sm">
            <span className="font-semibold text-[var(--text-primary)]">{hovered.label}</span>
            <span className="ml-2 text-[var(--text-secondary)]">
              {hovered.role} · 楼高 {hovered.heightM}m
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {orientations.map((o) => {
          const ob = site.facade_obstructions[o];
          return (
            <div key={o} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">{ORIENT_LABEL[o]}遮挡仰角</div>
              <div className="mt-1 text-base font-bold tabular-nums text-[var(--text-primary)]">
                {ob.max_obstruction_angle_deg.toFixed(1)}°
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                日照留存 {(ob.solar_reduction_factor * 100).toFixed(0)}%
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
