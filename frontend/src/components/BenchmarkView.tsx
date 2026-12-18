import type { BenchmarkSummary } from "../types/cim";

interface BenchmarkViewProps {
  summary: BenchmarkSummary | null;
}

export function BenchmarkView({ summary }: BenchmarkViewProps) {
  if (!summary) {
    return (
      <div className="surface-card rounded-2xl p-8 text-center text-sm text-[var(--text-muted)]">
        尚未检测到评测报告，请运行 <code>eval/run_benchmark.py --mode quick</code> 生成 OmniCIM-Bench 数据。
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="surface-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              OmniCIM-Bench 三组消融与对比实验汇总
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              生成时间 {summary.generated_at} · 覆盖 {summary.climate_zones.join(" / ")} · 完整评测库已定义{" "}
              {summary.full_suite_defined_cases} 题
            </p>
          </div>
          <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-500">
            {summary.mode.toUpperCase()} · N={summary.total_cases}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {Object.entries(summary.comparison).map(([name, m]) => {
            const isFull = name.includes("OmniCIM Full");
            return (
              <div
                key={name}
                className={`elevated-box rounded-xl p-4 ${
                  isFull ? "ring-2 ring-emerald-500/50" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{name}</h3>
                  {isFull && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                      OURS
                    </span>
                  )}
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                    <span className="text-[var(--text-secondary)]">端到端成功率</span>
                    <strong className="text-[var(--accent-emerald)]">{m.success_rate_pct.toFixed(1)}%</strong>
                  </div>
                  <div className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                    <span className="text-[var(--text-secondary)]">故障自愈率</span>
                    <strong className="text-[var(--accent-sky)]">{m.fault_recovery_rate_pct.toFixed(1)}%</strong>
                  </div>
                  <div className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                    <span className="text-[var(--text-secondary)]">防幻觉门禁通过率</span>
                    <strong className="text-[var(--text-primary)]">{m.grounded_pass_rate_pct.toFixed(1)}%</strong>
                  </div>
                  <div className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                    <span className="text-[var(--text-secondary)]">平均综合节能率</span>
                    <strong className="text-[var(--accent-emerald)]">{m.avg_saving_pct.toFixed(2)}%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">平均单任务耗时</span>
                    <span className="text-[var(--text-muted)]">{m.avg_runtime_sec.toFixed(1)}s</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="surface-card overflow-x-auto rounded-2xl p-5">
        <h3 className="mb-3 text-sm font-bold text-[var(--text-primary)]">跨气候区逐题真实运行明细</h3>
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
              <th className="py-2.5 pr-3">Case ID</th>
              <th className="py-2.5 pr-3">气候区</th>
              <th className="py-2.5 pr-3">场景与故障注入</th>
              <th className="py-2.5 pr-3">EUI (原 → 优)</th>
              <th className="py-2.5 pr-3">节能率</th>
              <th className="py-2.5 pr-3">No-Repair</th>
              <th className="py-2.5 pr-3">OmniCIM</th>
              <th className="py-2.5">自修复数</th>
            </tr>
          </thead>
          <tbody>
            {summary.cases.map((c) => (
              <tr key={c.case_id} className="border-b border-[var(--border-subtle)]/60">
                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-sky)]">{c.case_id}</td>
                <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{c.climate_zone}</td>
                <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{c.description}</td>
                <td className="py-2.5 pr-3 tabular-nums">
                  {c.baseline_eui.toFixed(1)} → <strong className="text-[var(--text-primary)]">{c.opt_eui.toFixed(1)}</strong>
                </td>
                <td className="py-2.5 pr-3 font-bold text-[var(--accent-emerald)]">{c.saving_pct.toFixed(2)}%</td>
                <td className="py-2.5 pr-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      c.b2_ok ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500"
                    }`}
                  >
                    {c.b2_ok ? "PASS" : "FAIL"}
                  </span>
                </td>
                <td className="py-2.5 pr-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      c.omni_ok ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500"
                    }`}
                  >
                    {c.omni_ok ? "PASS" : "FAIL"}
                  </span>
                </td>
                <td className="py-2.5 font-semibold text-[var(--accent-amber)]">{c.repairs.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
