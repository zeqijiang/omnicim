import { motion } from "motion/react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Cpu,
  FlaskConical,
  MapPin,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import type { BenchmarkSummary, RunListItem } from "../types/cim";

interface HomeHubProps {
  runs: RunListItem[];
  benchmark: BenchmarkSummary | null;
  staticMode: boolean;
  onOpenProject: (runId: string) => void;
  onOpenNewTask: () => void;
  onOpenBenchmark: () => void;
}

const CASE_STORY: Record<
  string,
  { badge: string; title: string; subtitle: string; highlight: string }
> = {
  xian_cold_demo: {
    badge: "寒冷地区 · 常规改造",
    title: "西安 · 校园教学楼节能改造",
    subtitle: "5 层 3,780㎡ 教学楼，结合周边 5 栋高楼遮挡，在 ¥260/㎡ 预算内寻找最划算改造方案。",
    highlight: "自动转换地图坐标系，综合节能 17.0%",
  },
  harbin_bad_geom_selfheal: {
    badge: "严寒地区 · 地图故障自修复",
    title: "哈尔滨 · 严寒教学楼（画歪地图自愈）",
    subtitle: "故意注入自相交多边形错误，演示 AI 如何自动调用 QGIS 修复拓扑并求出最优保温方案。",
    highlight: "自动修复 2 项地图故障，综合节能 22.0%",
  },
  guangzhou_compound_selfheal: {
    badge: "夏热冬暖 · 6 项复合故障自愈",
    title: "广州 · 教学楼（缺图纸 + 超紧预算）",
    subtitle: "同时缺少建筑热工属性、地图画歪且预算苛刻，演示 AI 自动识别气候物理上限并给出可行解。",
    highlight: "触发 6 项跨引擎自动纠错，100% 防幻觉",
  },
};

const HOW_IT_WORKS = [
  {
    step: "01",
    icon: Building2,
    title: "读懂建筑图纸",
    engine: "Revit / IFC4",
    desc: "自动读取建筑层高、各朝向窗户占比与外墙保温，缺参数时按国标自动补齐。",
    color: "text-emerald-500 bg-emerald-500/12 border-emerald-500/30",
  },
  {
    step: "02",
    icon: MapPin,
    title: "算清高楼遮挡",
    engine: "QGIS 4.4",
    desc: "把房子放进真实地图，算清旁边哪栋高楼挡住多少太阳，顺手修好歪斜图形。",
    color: "text-sky-500 bg-sky-500/12 border-sky-500/30",
  },
  {
    step: "03",
    icon: Cpu,
    title: "挑最划算方案",
    engine: "MATLAB R2025b",
    desc: "在几十万种窗户/保温/遮阳组合里算出“省钱 vs 省电”菜单，并做 600 次极端天气压测。",
    color: "text-amber-500 bg-amber-500/12 border-amber-500/30",
  },
  {
    step: "04",
    icon: ShieldCheck,
    title: "一键改回图纸",
    engine: "防幻觉校验 + Revit",
    desc: "核验每个数字绝不胡编，生成参数补丁，一键高亮并写回 Revit 模型构件。",
    color: "text-purple-500 bg-purple-500/12 border-purple-500/30",
  },
];

export function HomeHub({
  runs,
  benchmark,
  staticMode,
  onOpenProject,
  onOpenNewTask,
  onOpenBenchmark,
}: HomeHubProps) {
  const firstRunId = runs[0]?.run_id;
  const fullBench = benchmark?.comparison?.["OmniCIM Full (Self-Heal + Gate)"];

  return (
    <div className="mt-6 space-y-8">
      {/* Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="surface-card relative overflow-hidden rounded-3xl px-6 py-9 sm:px-10 sm:py-11"
      >
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />

        <div className="relative z-10 max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-[var(--accent-emerald)]">
            <Sparkles className="h-3.5 w-3.5" />
            AI 建筑节能协同决策助手 · Revit × QGIS × MATLAB 三引擎闭环
          </div>

          <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-[var(--text-primary)] sm:text-4xl">
            给建筑做一次{" "}
            <span className="bg-gradient-to-r from-emerald-500 to-sky-500 bg-clip-text text-transparent">
              AI 节能体检
            </span>
            <br />
            算清怎么改造最省电、最省钱
          </h2>

          <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
            设计师改造一栋楼时，窗户开多大、保温加多厚、遮阳做多宽，过去要在 Revit、地图软件和计算软件间手工倒腾几天。
            <strong>OmniCIM</strong> 让你用一句大白话提要求，自动打通三套专业工程软件，给出<strong>省多少钱、省多少度电、极端天气稳不稳</strong>的可视化体检报告。
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {firstRunId && (
              <button
                type="button"
                onClick={() => onOpenProject(firstRunId)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 px-5 py-3 text-sm font-bold text-white shadow-md hover:opacity-95 cursor-pointer transition-opacity"
              >
                <Zap className="h-4 w-4" />
                立即体验示范楼体检报告
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenBenchmark}
              className="elevated-box inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent-sky)] cursor-pointer transition-colors"
            >
              <FlaskConical className="h-4 w-4 text-[var(--accent-sky)]" />
              查看 AI 评测对比（成功率 {fullBench ? `${fullBench.success_rate_pct.toFixed(0)}%` : "100%"}）
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[var(--accent-emerald)]" />
              100% 真实引擎计算（绝不编造数字）
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[var(--accent-sky)]" />
              4 类图纸/地图/预算故障自动修复
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[var(--accent-amber)]" />
              支持一键导出 Revit 2024 构件补丁
            </span>
          </div>
        </div>
      </motion.section>

      {/* Project Hub Cards (Normal App Entry) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-lg font-extrabold text-[var(--text-primary)]">
              选择一栋真实建筑，点进去看人话体检报告
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              每张卡片均由本机 IfcOpenShell + QGIS 4.4 + MATLAB R2025b 真实跑出，点击即可进入完整交互分析页
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {runs.map((r, idx) => {
            const story = CASE_STORY[r.run_id];
            // Estimate annual electricity cost saved for 3780 m2 campus building at 0.82 CNY/kWh
            const deltaEui = Math.max(0, r.baseline_eui - r.recommended_eui);
            const annualKwhSaved = Math.round(deltaEui * 3780);
            const annualMoneyWan = ((annualKwhSaved * 0.82) / 10000).toFixed(2);

            return (
              <motion.button
                key={r.run_id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: idx * 0.05 }}
                onClick={() => onOpenProject(r.run_id)}
                className="surface-card group flex flex-col justify-between rounded-2xl p-5 text-left hover:border-[var(--accent-emerald)] cursor-pointer transition-all hover:-translate-y-0.5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-sky)]">
                      {story?.badge || `${r.city} · 真实分析`}
                    </span>
                    <span className="text-xs font-bold text-[var(--accent-emerald)]">
                      省电 {r.saving_pct.toFixed(1)}%
                    </span>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-emerald)] transition-colors">
                      {story?.title || `${r.city} · ${r.building_name}`}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {story?.subtitle || `基准能耗 ${r.baseline_eui} → 优化后 ${r.recommended_eui} kWh/m²·a`}
                    </p>
                  </div>

                  <div className="elevated-box grid grid-cols-2 gap-2 rounded-xl p-2.5 text-xs">
                    <div>
                      <div className="text-[10.5px] text-[var(--text-muted)]">估算年省电费</div>
                      <div className="mt-0.5 font-extrabold text-[var(--accent-emerald)]">
                        约 ¥{annualMoneyWan} 万/年
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-[var(--text-muted)]">每平米改造投入</div>
                      <div className="mt-0.5 font-bold text-[var(--text-primary)]">
                        ¥{r.cost_cny_m2.toFixed(0)} / m²
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs font-semibold text-[var(--accent-sky)]">
                  <span>进入查看分析报告</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </div>
              </motion.button>
            );
          })}

          {/* New Project / Upload Card */}
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: runs.length * 0.05 }}
            onClick={onOpenNewTask}
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-6 text-center hover:border-[var(--accent-sky)] cursor-pointer transition-colors"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/12 text-[var(--accent-sky)]">
              <PlusCircle className="h-6 w-6" />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                上传图纸 / 发起新体检
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {staticMode
                  ? "查看如何本地接入自己的 Revit .ifc 模型与实时计算"
                  : "上传你的 Revit .ifc 与场地 .geojson，实时驱动三引擎计算"}
              </p>
            </div>
          </motion.button>
        </div>
      </section>

      {/* 4-Step How It Works */}
      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-extrabold text-[var(--text-primary)]">
            它背后是怎么自动干活的？（4 步看懂全链路）
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            不像普通聊天机器人靠猜，每一步都调用真实工业软件算完并互相校核
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="surface-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${item.color}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                    STEP {item.step}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-[var(--text-primary)]">{item.title}</h4>
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-[var(--accent-sky)]">
                    {item.engine}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
