import type { BenchmarkSummary } from "../types/cim";

interface BenchmarkViewProps {
  summary: BenchmarkSummary | null;
}

export function BenchmarkView({ summary }: BenchmarkViewProps) {
  if (!summary) {
    return (
      <div className="surface-card rounded-2xl p-8 text-center text-sm text-[var(--text-muted)]">
        尚未生成评测记录，请在本地运行 <code>eval/run_benchmark.py --mode quick</code>。
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
          系统可靠性验证
        </p>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">
          跨气候区与故障注入对比评测
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]">
          我们在全国 5 大热工气候区中刻意加入了图纸缺属性、地图多边形自相交和预算冲突等常见工程问题，对比纯经验估算、无纠错流水线与完整 OmniCIM 的真实运行表现。
        </p>
      </div>

      {/* 3 clean comparison cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {Object.entries(summary.comparison).map(([name, m]) => {
          const isOurs = name.includes("OmniCIM Full");
          return (
            <div
              key={name}
              className={`surface-card rounded-2xl p-5 ${
                isOurs ? "border-[var(--accent-primary)]" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{name}</h3>
                {isOurs && (
                  <span className="text-[11px] font-semibold text-[var(--accent-primary)]">
                    当前版本
                  </span>
                )}
              </div>
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between border-b border-[var(--border-subtle)] pb-2">
                  <span className="text-[var(--text-secondary)]">端到端成功率</span>
                  <strong className="tabular-nums text-[var(--accent-sage)]">{m.success_rate_pct.toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between border-b border-[var(--border-subtle)] pb-2">
                  <span className="text-[var(--text-secondary)]">故障自动修复率</span>
                  <strong className="tabular-nums text-[var(--text-primary)]">{m.fault_recovery_rate_pct.toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between border-b border-[var(--border-subtle)] pb-2">
                  <span className="text-[var(--text-secondary)]">数值核验通过率</span>
                  <strong className="tabular-nums text-[var(--text-primary)]">{m.grounded_pass_rate_pct.toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between border-b border-[var(--border-subtle)] pb-2">
                  <span className="text-[var(--text-secondary)]">平均节能率</span>
                  <strong className="tabular-nums text-[var(--accent-primary)]">{m.avg_saving_pct.toFixed(2)}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">平均单次耗时</span>
                  <span className="tabular-nums text-[var(--text-muted)]">{m.avg_runtime_sec.toFixed(1)}s</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Case table */}
      <div className="surface-card overflow-x-auto rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">逐项测试明细</h2>
          <span className="text-xs text-[var(--text-muted)]">
            样本 {summary.total_cases} 项（全量评测库已定义 {summary.full_suite_defined_cases} 项）
          </span>
        </div>
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
              <th className="py-2.5 pr-4 font-medium">测试编号</th>
              <th className="py-2.5 pr-4 font-medium">气候区</th>
              <th className="py-2.5 pr-4 font-medium">测试场景</th>
              <th className="py-2.5 pr-4 font-medium">能耗变化</th>
              <th className="py-2.5 pr-4 font-medium">节能率</th>
              <th className="py-2.5 pr-4 font-medium">无纠错基线</th>
              <th className="py-2.5 pr-4 font-medium">OmniCIM</th>
              <th className="py-2.5 font-medium">自动纠错</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]/70">
            {summary.cases.map((c) => (
              <tr key={c.case_id}>
                <td className="py-3 pr-4 font-mono text-[var(--text-primary)]">{c.case_id}</td>
                <td className="py-3 pr-4 text-[var(--text-secondary)]">{c.climate_zone}</td>
                <td className="py-3 pr-4 text-[var(--text-secondary)]">{c.description}</td>
                <td className="py-3 pr-4 tabular-nums text-[var(--text-secondary)]">
                  {c.baseline_eui.toFixed(1)} → <strong className="text-[var(--text-primary)]">{c.opt_eui.toFixed(1)}</strong>
                </td>
                <td className="py-3 pr-4 font-semibold tabular-nums text-[var(--accent-sage)]">
                  {c.saving_pct.toFixed(2)}%
                </td>
                <td className="py-3 pr-4 text-[var(--text-muted)]">{c.b2_ok ? "通过" : "失败"}</td>
                <td className="py-3 pr-4 font-semibold text-[var(--accent-sage)]">
                  {c.omni_ok ? "通过" : "失败"}
                </td>
                <td className="py-3 tabular-nums text-[var(--accent-ochre)]">{c.repairs.length} 项</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
