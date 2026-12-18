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

  const W = 600;
  const H = 310;
  const ml = 54;
  const mr = 24;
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
    <div className="space-y-4">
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
            每平米改造投入 (元/m²)
          </text>
          <text
            x={15}
            y={H / 2}
            textAnchor="middle"
            fill="var(--text-secondary)"
            fontSize={11}
            transform={`rotate(-90 15 ${H / 2})`}
          >
            年耗电量 (kWh/m²·a)
          </text>

          {/* Budget Cap */}
          <line
            x1={sx(budgetCap)}
            y1={mt}
            x2={sx(budgetCap)}
            y2={H - mb}
            stroke="var(--accent-ochre)"
            strokeDasharray="5,4"
            strokeWidth={1.4}
          />
          <text
            x={sx(budgetCap) - 6}
            y={mt + 12}
            textAnchor="end"
            fill="var(--accent-ochre)"
            fontSize={10.5}
            fontWeight={600}
          >
            预算上限 ¥{budgetCap}
          </text>

          {/* Baseline marker */}
          <rect
            x={sx(0) - 4.5}
            y={sy(opt.baseline_eui_kwh_m2) - 4.5}
            width={9}
            height={9}
            rx={2}
            fill="var(--accent-brick)"
            stroke="var(--bg-surface)"
            strokeWidth={1.5}
          />
          <text
            x={sx(0) + 10}
            y={sy(opt.baseline_eui_kwh_m2) + 4}
            fill="var(--accent-brick)"
            fontSize={10.5}
            fontWeight={600}
          >
            改造前 ({opt.baseline_eui_kwh_m2})
          </text>

          {/* Warm terracotta Pareto curve */}
          <path d={lineD} fill="none" stroke="var(--accent-primary)" strokeWidth={2.2} />

          {/* Clickable dots */}
          {ordered.map((s) => {
            const cx = sx(s.incremental_cost_cny_m2);
            const cy = sy(s.annual_eui_kwh_m2);
            const isSel = s.solution_id === selectedSolId;
            const isRec = s.solution_id === opt.recommended_solution_id;
            const r = isSel ? 8 : isRec ? 6 : 4.8;
            const fill = isSel
              ? "var(--accent-sage)"
              : isRec
                ? "var(--accent-ochre)"
                : "var(--accent-primary)";
            return (
              <g key={s.solution_id} className="cursor-pointer" onClick={() => onSelectSolution(s.solution_id)}>
                {isSel && <circle cx={cx} cy={cy} r={13} fill="var(--accent-sage)" opacity={0.2} />}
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
                  <title>{`方案 #${s.solution_id} · 省电 ${s.energy_saving_pct}% · 投入 ¥${s.incremental_cost_cny_m2}/m²`}</title>
                </circle>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Editorial muted warm energy breakdown */}
      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-secondary)]">方案 #{selected.solution_id} 耗电构成</span>
          <span className="font-semibold text-[var(--text-primary)]">
            {selected.annual_eui_kwh_m2.toFixed(2)} kWh/m²·a
          </span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div style={{ width: `${(selected.heating_eui_kwh_m2 / tot) * 100}%`, backgroundColor: "#C86D44" }} />
          <div style={{ width: `${(selected.cooling_eui_kwh_m2 / tot) * 100}%`, backgroundColor: "#5E8B8A" }} />
          <div style={{ width: `${(selected.lighting_eui_kwh_m2 / tot) * 100}%`, backgroundColor: "#D9A85B" }} />
          <div style={{ width: `${(plug / tot) * 100}%`, backgroundColor: "#A69B8D" }} />
        </div>
        <div className="flex flex-wrap gap-5 text-[11.5px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: "#C86D44" }} />
            供暖 {selected.heating_eui_kwh_m2.toFixed(1)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: "#5E8B8A" }} />
            制冷 {selected.cooling_eui_kwh_m2.toFixed(1)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: "#D9A85B" }} />
            照明 {selected.lighting_eui_kwh_m2.toFixed(1)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: "#A69B8D" }} />
            设备 {plug.toFixed(1)}
          </span>
        </div>
      </div>
    </div>
  );
}
