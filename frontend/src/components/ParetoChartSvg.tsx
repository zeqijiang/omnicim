import type { MatlabOptResult, ParetoSolution } from "../types/cim";

interface ParetoChartSvgProps {
  opt: MatlabOptResult;
  budgetCap: number;
  selectedSolId: number;
  onSelectSolution: (solId: number) => void;
}

export function ParetoChartSvg({
  opt,
  budgetCap,
  selectedSolId,
  onSelectSolution,
}: ParetoChartSvgProps) {
  const sols = opt.pareto_front;
  const selected: ParetoSolution =
    sols.find((s) => s.solution_id === selectedSolId) || sols[0];

  const W = 580;
  const H = 310;
  const ml = 56;
  const mr = 22;
  const mt = 20;
  const mb = 44;

  const maxCost = Math.max(budgetCap * 1.12, ...sols.map((s) => s.incremental_cost_cny_m2)) * 1.05;
  const minEui = Math.min(...sols.map((s) => s.annual_eui_kwh_m2)) - 1.5;
  const maxEui = Math.max(opt.baseline_eui_kwh_m2, ...sols.map((s) => s.annual_eui_kwh_m2)) + 1.5;

  const sx = (c: number) => ml + (c / maxCost) * (W - ml - mr);
  const sy = (e: number) => H - mb - ((e - minEui) / (maxEui - minEui)) * (H - mt - mb);

  const ordered = [...sols].sort((a, b) => a.incremental_cost_cny_m2 - b.incremental_cost_cny_m2);
  const lineD = ordered
    .map((s, i) => `${i === 0 ? "M" : "L"}${sx(s.incremental_cost_cny_m2).toFixed(1)},${sy(s.annual_eui_kwh_m2).toFixed(1)}`)
    .join(" ");

  const plug = Math.max(
    0,
    selected.annual_eui_kwh_m2 -
      selected.heating_eui_kwh_m2 -
      selected.cooling_eui_kwh_m2 -
      selected.lighting_eui_kwh_m2
  );
  const tot = Math.max(1, selected.annual_eui_kwh_m2);

  return (
    <div className="space-y-3">
      <div className="canvas-stage overflow-hidden rounded-xl">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-[310px] w-full">
          {[0, 1, 2, 3, 4].map((i) => {
            const val = minEui + ((maxEui - minEui) * i) / 4;
            const y = sy(val);
            return (
              <g key={`gy-${i}`}>
                <line x1={ml} y1={y} x2={W - mr} y2={y} stroke="var(--grid-line)" strokeWidth={1} />
                <text x={ml - 8} y={y + 4} textAnchor="end" fill="var(--text-muted)" fontSize={10.5}>
                  {val.toFixed(1)}
                </text>
              </g>
            );
          })}
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const val = (maxCost * i) / 5;
            const x = sx(val);
            return (
              <g key={`gx-${i}`}>
                <line x1={x} y1={mt} x2={x} y2={H - mb} stroke="var(--grid-line)" strokeWidth={1} />
                <text x={x} y={H - mb + 16} textAnchor="middle" fill="var(--text-muted)" fontSize={10.5}>
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}

          <text x={W / 2} y={H - 8} textAnchor="middle" fill="var(--text-secondary)" fontSize={11}>
            增量改造成本 (CNY/m²)
          </text>
          <text
            x={15}
            y={H / 2}
            textAnchor="middle"
            fill="var(--text-secondary)"
            fontSize={11}
            transform={`rotate(-90 15 ${H / 2})`}
          >
            年综合能耗 EUI (kWh/m²·a)
          </text>

          {/* Budget Cap */}
          <line
            x1={sx(budgetCap)}
            y1={mt}
            x2={sx(budgetCap)}
            y2={H - mb}
            stroke="var(--accent-amber)"
            strokeDasharray="5,4"
            strokeWidth={1.6}
          />
          <text
            x={sx(budgetCap) - 5}
            y={mt + 12}
            textAnchor="end"
            fill="var(--accent-amber)"
            fontSize={10.5}
            fontWeight={600}
          >
            预算上限 {budgetCap}
          </text>

          {/* Baseline marker */}
          <rect
            x={sx(0) - 5}
            y={sy(opt.baseline_eui_kwh_m2) - 5}
            width={10}
            height={10}
            fill="var(--accent-red)"
            stroke="var(--bg-surface)"
            strokeWidth={1.5}
          />
          <text
            x={sx(0) + 10}
            y={sy(opt.baseline_eui_kwh_m2) + 4}
            fill="var(--accent-red)"
            fontSize={10.5}
            fontWeight={600}
          >
            Baseline ({opt.baseline_eui_kwh_m2})
          </text>

          {/* Pareto curve */}
          <path d={lineD} fill="none" stroke="var(--accent-sky)" strokeWidth={2.3} />

          {/* Clickable dots */}
          {ordered.map((s) => {
            const cx = sx(s.incremental_cost_cny_m2);
            const cy = sy(s.annual_eui_kwh_m2);
            const isSel = s.solution_id === selectedSolId;
            const isRec = s.solution_id === opt.recommended_solution_id;
            const r = isSel ? 8.5 : isRec ? 6.5 : 5;
            const fill = isSel
              ? "var(--accent-emerald)"
              : isRec
                ? "var(--accent-amber)"
                : "var(--accent-sky)";
            return (
              <g key={s.solution_id} className="cursor-pointer" onClick={() => onSelectSolution(s.solution_id)}>
                {isSel && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={13}
                    fill="var(--accent-emerald)"
                    opacity={0.22}
                  />
                )}
                <circle
                  className="pareto-dot"
                  data-sol-id={s.solution_id}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={fill}
                  stroke="var(--bg-canvas)"
                  strokeWidth={2}
                >
                  <title>{`Solution #${s.solution_id} | EUI ${s.annual_eui_kwh_m2} (-${s.energy_saving_pct}%) | Cost ${s.incremental_cost_cny_m2} CNY/m²`}</title>
                </circle>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Stacked energy breakdown */}
      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-medium text-[var(--text-secondary)]">
            Solution #{selected.solution_id} 分项能耗构成
          </span>
          <span className="font-semibold text-[var(--accent-emerald)]">
            合计 {selected.annual_eui_kwh_m2.toFixed(2)} kWh/m²·a
          </span>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <div style={{ width: `${(selected.heating_eui_kwh_m2 / tot) * 100}%` }} className="bg-orange-500" />
          <div style={{ width: `${(selected.cooling_eui_kwh_m2 / tot) * 100}%` }} className="bg-sky-400" />
          <div style={{ width: `${(selected.lighting_eui_kwh_m2 / tot) * 100}%` }} className="bg-yellow-400" />
          <div style={{ width: `${(plug / tot) * 100}%` }} className="bg-slate-500" />
        </div>
        <div className="flex flex-wrap gap-4 text-[11.5px] text-[var(--text-secondary)]">
          <span>🟠 供暖 {selected.heating_eui_kwh_m2.toFixed(2)}</span>
          <span>🔵 制冷 {selected.cooling_eui_kwh_m2.toFixed(2)}</span>
          <span>🟡 照明 {selected.lighting_eui_kwh_m2.toFixed(2)}</span>
          <span>⚪ 设备 {plug.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}
