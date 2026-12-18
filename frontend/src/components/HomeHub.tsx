import { motion } from "motion/react";
import { ArrowRight, Plus } from "lucide-react";
import type { BenchmarkSummary, RunListItem } from "../types/cim";

interface HomeHubProps {
  runs: RunListItem[];
  benchmark: BenchmarkSummary | null;
  staticMode: boolean;
  onOpenProject: (runId: string) => void;
  onOpenNewTask: () => void;
  onOpenBenchmark: () => void;
}

const CASE_META: Record<string, { cityTag: string; title: string; summary: string }> = {
  xian_cold_demo: {
    cityTag: "西安 · 寒冷地区",
    title: "校园教学楼常规节能改造",
    summary: "结合周边五栋建筑遮挡，在每平米 260 元预算内平衡采暖、制冷与采光。",
  },
  harbin_bad_geom_selfheal: {
    cityTag: "哈尔滨 · 严寒地区",
    title: "严寒教学楼（地图拓扑纠错）",
    summary: "自动修复场地邻建自相交错误，重点优化外墙保温与南向得热。",
  },
  guangzhou_compound_selfheal: {
    cityTag: "广州 · 夏热冬暖",
    title: "南方教学楼（复合约束自愈）",
    summary: "图纸缺失热工参数且预算受限时，自动识别气候物理上限并输出可行方案。",
  },
};

export function HomeHub({
  runs,
  benchmark,
  staticMode,
  onOpenProject,
  onOpenNewTask,
  onOpenBenchmark,
}: HomeHubProps) {
  const firstRunId = runs[0]?.run_id;
  const fullRate = benchmark?.comparison?.["OmniCIM Full (Self-Heal + Gate)"]?.success_rate_pct;

  return (
    <div className="mx-auto max-w-[1120px] px-6 py-12 sm:py-16 space-y-16">
      {/* Editorial Warm Hero */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="max-w-2xl space-y-6"
      >
        <p className="text-xs font-semibold tracking-widest uppercase text-[var(--accent-primary)]">
          OmniCIM · 建筑节能协同设计工作台
        </p>

        <h1 className="text-3xl font-bold leading-[1.2] tracking-tight text-[var(--text-primary)] sm:text-5xl">
          让建筑节能改造，
          <br />
          每一笔预算都算得明明白白
        </h1>

        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          连接 Revit 图纸、周边场地日照与数值优化求解，帮设计师和甲方在动手改造前，先看清不同窗户、保温与遮阳方案究竟能省多少电、花多少钱。
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {firstRunId && (
            <button
              type="button"
              onClick={() => onOpenProject(firstRunId)}
              className="btn-warm-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer"
            >
              打开示范项目
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
          >
            <Plus className="h-4 w-4" />
            新建建筑分析
          </button>
          <button
            type="button"
            onClick={onOpenBenchmark}
            className="px-3 py-3 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            查看评测记录{fullRate ? ` (${fullRate.toFixed(0)}% 通过)` : ""}
          </button>
        </div>
      </motion.section>

      {/* Clean Project Portfolio Cards */}
      <section className="space-y-5">
        <div className="flex items-end justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">示范建筑项目</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              选择一个真实案例，进入工作台查看改造方案、日照遮挡与具体参数
            </p>
          </div>
          <span className="text-xs text-[var(--text-muted)]">{runs.length} 个项目</span>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {runs.map((r, idx) => {
            const meta = CASE_META[r.run_id];
            const deltaEui = Math.max(0, r.baseline_eui - r.recommended_eui);
            const annualMoneyWan = ((deltaEui * 3780 * 0.82) / 10000).toFixed(2);

            return (
              <motion.button
                key={r.run_id}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.05 }}
                onClick={() => onOpenProject(r.run_id)}
                className="surface-card group flex flex-col justify-between rounded-2xl p-6 text-left hover:border-[var(--accent-primary)] cursor-pointer transition-all hover:-translate-y-0.5"
              >
                <div className="space-y-3">
                  <div className="text-xs font-medium text-[var(--accent-primary)]">
                    {meta?.cityTag || r.city}
                  </div>
                  <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors">
                    {meta?.title || `${r.city} · ${r.building_name}`}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {meta?.summary || `基准能耗 ${r.baseline_eui} → 优化后 ${r.recommended_eui} kWh/m²·a`}
                  </p>
                </div>

                <div className="mt-6 space-y-4">
                  <div className="grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-4">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">估算年省电费</div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--accent-sage)]">
                        ¥{annualMoneyWan} 万
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">节能幅度</div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                        {r.saving_pct.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                    <span>进入工作台</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Quiet Editorial 4-Step Strip */}
      <section className="grid grid-cols-1 gap-6 border-t border-[var(--border-subtle)] pt-10 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["01", "读取图纸", "解析 Revit 导出的 IFC 门窗与墙体热工参数，缺失项按规范补全。"],
          ["02", "周边日照", "通过 QGIS 空间投影与遮挡计算，量化旁边高楼对每个立面的影响。"],
          ["03", "方案寻优", "调用 MATLAB 求解成本与能耗权衡曲线，并用 600 次天气扰动做压测。"],
          ["04", "回写模型", "逐项核对计算数据确保真实可溯源，一键导出 Revit 参数更新文件。"],
        ].map(([num, title, desc]) => (
          <div key={num} className="space-y-1.5">
            <div className="font-mono text-xs text-[var(--text-muted)]">{num}</div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">{title}</div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{desc}</p>
          </div>
        ))}
      </section>

      {staticMode && (
        <footer className="text-xs text-[var(--text-muted)]">
          当前展示基于真实 IfcOpenShell + QGIS 4.4 + MATLAB R2025b 离线运行快照；本地启动服务可上传任意 Revit 模型实时计算。
        </footer>
      )}
    </div>
  );
}
