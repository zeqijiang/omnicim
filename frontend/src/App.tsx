import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  FileCheck2,
  FlaskConical,
  Home,
  Layers,
  MapPin,
  Moon,
  Plus,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import type {
  BenchmarkSummary,
  RevitPatchBundle,
  RunDetailPayload,
  RunListItem,
  StaticDemoBundle,
} from "./types/cim";
import { buildRevitPatchClientSide, cn } from "./lib/utils";
import { AnimatedNumber } from "./components/ui/AnimatedNumber";
import { SmoothTabs, type TabOption } from "./components/ui/SmoothTabs";
import { AITaskTimeline } from "./components/ui/AITaskTimeline";
import { SlideToConfirm } from "./components/ui/SlideToConfirm";
import { InfoTip } from "./components/ui/InfoTip";
import { HomeHub } from "./components/HomeHub";
import { SiteMapSvg } from "./components/SiteMapSvg";
import { ParetoChartSvg } from "./components/ParetoChartSvg";
import { CommandPromptDrawer } from "./components/CommandPromptDrawer";
import { BenchmarkView } from "./components/BenchmarkView";

type AppPage = "home" | "project" | "benchmark";

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [page, setPage] = useState<AppPage>("home");
  const [activeTab, setActiveTab] = useState<string>("solutions");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [staticMode, setStaticMode] = useState(false);
  const [staticBundle, setStaticBundle] = useState<StaticDemoBundle | null>(null);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [runDetail, setRunDetail] = useState<RunDetailPayload | null>(null);
  const [selectedSolId, setSelectedSolId] = useState<number>(1);
  const [patchBundle, setPatchBundle] = useState<RevitPatchBundle | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const loadRunDetail = async (
    runId: string,
    isStatic: boolean,
    bundle: StaticDemoBundle | null
  ) => {
    if (!runId) return;
    let payload: RunDetailPayload;
    if (isStatic && bundle) {
      payload = bundle.runs_detail[runId];
    } else {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
      payload = await res.json();
    }
    setSelectedRunId(runId);
    setRunDetail(payload);
    setSelectedSolId(payload.result.optimization.recommended_solution_id);
  };

  const refreshRuns = async (pickRunId?: string) => {
    if (staticMode && staticBundle) {
      setRuns(staticBundle.runs_index);
      const target = pickRunId || staticBundle.runs_index[0]?.run_id;
      if (target) await loadRunDetail(target, true, staticBundle);
      return;
    }
    const r = await fetch("/api/runs").then((res) => res.json());
    setRuns(r.runs || []);
    const target = pickRunId || r.runs?.[0]?.run_id;
    if (target) await loadRunDetail(target, false, null);
  };

  useEffect(() => {
    (async () => {
      try {
        let isStatic = false;
        let bundle: StaticDemoBundle | null = null;
        try {
          const h = await fetch("/api/health", { cache: "no-store" });
          if (!h.ok) isStatic = true;
          else {
            const j = await h.json();
            if (j.status !== "ok") isStatic = true;
          }
        } catch {
          isStatic = true;
        }

        if (isStatic) {
          bundle = await fetch("./demo_data/demo_bundle.json").then((r) => r.json());
          setStaticMode(true);
          setStaticBundle(bundle);
          setRuns(bundle?.runs_index || []);
          setBenchmark(bundle?.benchmark || null);
          const first = bundle?.runs_index?.[0]?.run_id;
          if (first) await loadRunDetail(first, true, bundle);
        } else {
          setStaticMode(false);
          const [runsResp, benchResp] = await Promise.all([
            fetch("/api/runs").then((r) => r.json()),
            fetch("/api/benchmark").then((r) => r.json()),
          ]);
          setRuns(runsResp.runs || []);
          setBenchmark(benchResp.available ? benchResp.summary : null);
          const first = runsResp.runs?.[0]?.run_id;
          if (first) await loadRunDetail(first, false, null);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!runDetail || !selectedRunId) return;
    if (staticMode) {
      setPatchBundle(
        buildRevitPatchClientSide(
          runDetail.result.bim,
          runDetail.result.optimization,
          selectedSolId
        )
      );
      return;
    }
    fetch(
      `/api/runs/${encodeURIComponent(selectedRunId)}/revit-patch?solution_id=${selectedSolId}`
    )
      .then((r) => r.json())
      .then((b) => setPatchBundle(b))
      .catch(() => {});
  }, [runDetail, selectedRunId, selectedSolId, staticMode]);

  const selectedSolution = useMemo(() => {
    if (!runDetail) return null;
    const front = runDetail.result.optimization.pareto_front;
    return front.find((s) => s.solution_id === selectedSolId) || front[0];
  }, [runDetail, selectedSolId]);

  const handleOpenProject = async (runId: string) => {
    if (runId !== selectedRunId || !runDetail) {
      await loadRunDetail(runId, staticMode, staticBundle);
    }
    setActiveTab("solutions");
    setPage("project");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDownloadPatch = () => {
    if (!runDetail || !selectedRunId) return;
    if (staticMode && patchBundle) {
      const blob = new Blob([JSON.stringify(patchBundle, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `omnicim_revit_patch_${selectedRunId}_sol${selectedSolId}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    window.location.href = `/api/runs/${encodeURIComponent(
      selectedRunId
    )}/revit-patch?solution_id=${selectedSolId}&download=true`;
  };

  const data = runDetail?.result;
  const opt = data?.optimization;
  const repairsCount = data
    ? (data.bim.repairs_applied?.length || 0) +
      (data.site.repairs_applied?.length || 0) +
      (data.optimization.relaxed_constraints?.length || 0)
    : 0;
  const plotSrc = staticMode
    ? runDetail?.plot_rel_path || "./demo_data/pareto_xian_cold_demo.png"
    : `/api/runs/${encodeURIComponent(selectedRunId)}/pareto-plot`;

  // Plain-language real money & electricity conversion
  const gfa = data?.bim.gross_floor_area_m2 || 3780;
  const deltaEui = opt && selectedSolution ? Math.max(0, opt.baseline_eui_kwh_m2 - selectedSolution.annual_eui_kwh_m2) : 0;
  const annualKwhSavedWan = (deltaEui * gfa) / 10000;
  const annualMoneySavedWan = (deltaEui * gfa * 0.82) / 10000;

  const detailTabs: TabOption[] = [
    { id: "solutions", label: "省钱 vs 省电方案挑选", icon: BarChart3 },
    { id: "gis", label: "周边高楼遮挡地图", icon: MapPin },
    {
      id: "revit",
      label: "具体改造 & 导回图纸",
      icon: Building2,
      badge: patchBundle ? `${patchBundle.patches.length} 处` : undefined,
    },
    { id: "evidence", label: "专业底层图表与验算", icon: FileCheck2 },
  ];

  // Worst shaded orientation for plain-language GIS insight
  const worstFacade = useMemo(() => {
    if (!data) return null;
    const entries = Object.values(data.site.facade_obstructions);
    return entries.reduce((a, b) =>
      b.max_obstruction_angle_deg > a.max_obstruction_angle_deg ? b : a
    );
  }, [data]);

  const ORIENT_CN: Record<string, string> = {
    south: "南面",
    north: "北面",
    east: "东面",
    west: "西面",
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8">
      {/* App Navigation Bar */}
      <header className="surface-card sticky top-3 z-40 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 backdrop-blur-md sm:px-5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setPage("home")}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-sky-500 text-sm font-black text-slate-950 shadow-sm">
              OC
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                  OmniCIM
                </span>
                {staticMode && (
                  <span className="hidden sm:inline-block rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald)]">
                    Live Demo
                  </span>
                )}
              </div>
              <p className="hidden sm:block text-[11px] text-[var(--text-muted)]">
                AI 建筑节能协同决策工作台
              </p>
            </div>
          </button>

          {/* Primary App Navigation */}
          <nav className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1">
            {[
              { id: "home" as AppPage, label: "首页入口", icon: Home },
              { id: "project" as AppPage, label: "建筑体检报告", icon: Activity },
              { id: "benchmark" as AppPage, label: "AI 评测对比", icon: FlaskConical },
            ].map((nav) => {
              const Icon = nav.icon;
              const active = page === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setPage(nav.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "bg-gradient-to-r from-emerald-600 to-sky-600 text-white shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{nav.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            新建体检任务
          </button>

          <button
            type="button"
            aria-label="切换深浅主题"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="elevated-box inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-primary)] hover:border-[var(--accent-sky)] cursor-pointer transition-colors"
            title={theme === "dark" ? "切换为浅色建筑极简风" : "切换为深色数字孪生风"}
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-sky-600" />}
          </button>
        </div>
      </header>

      {/* AI Command / Upload Drawer */}
      <CommandPromptDrawer
        open={drawerOpen}
        staticMode={staticMode}
        onClose={() => setDrawerOpen(false)}
        onRunCompleted={(newId) => {
          refreshRuns(newId);
          setPage("project");
        }}
      />

      {loading ? (
        <div className="surface-card mt-8 rounded-2xl p-12 text-center text-sm text-[var(--text-muted)]">
          正在加载 OmniCIM 真实三引擎数据...
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {/* PAGE 1: APP HOME ENTRY */}
          {page === "home" && (
            <motion.div
              key="page-home"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <HomeHub
                runs={runs}
                benchmark={benchmark}
                staticMode={staticMode}
                onOpenProject={handleOpenProject}
                onOpenNewTask={() => setDrawerOpen(true)}
                onOpenBenchmark={() => setPage("benchmark")}
              />
            </motion.div>
          )}

          {/* PAGE 2: PROJECT PLAIN-LANGUAGE + REAL DATA WORKBENCH */}
          {page === "project" && data && opt && selectedSolution && (
            <motion.div
              key="page-project"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mt-5 space-y-5"
            >
              {/* Breadcrumb & Building Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPage("home")}
                    className="elevated-box inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    返回首页
                  </button>
                  <div className="text-xs text-[var(--text-muted)]">
                    当前体检项目：
                    <strong className="ml-1 text-[var(--text-primary)]">
                      {data.site.city} · {data.bim.building_name}
                    </strong>{" "}
                    （{data.bim.num_storeys} 层 · {gfa.toLocaleString()} m²）
                  </div>
                </div>

                <div className="elevated-box flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs">
                  <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span className="text-[var(--text-muted)]">切换案例：</span>
                  <select
                    aria-label="选择运行记录"
                    value={selectedRunId}
                    onChange={(e) => loadRunDetail(e.target.value, staticMode, staticBundle)}
                    className="bg-transparent text-xs font-semibold text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    {runs.map((r) => (
                      <option
                        key={r.run_id}
                        value={r.run_id}
                        className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        {r.city} · {r.run_id} (省电 {r.saving_pct.toFixed(1)}%)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Plain-Language Executive Summary Card */}
              <section className="surface-card relative overflow-hidden rounded-2xl border-l-4 border-l-emerald-500 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-4xl space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-emerald)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      一分钟人话体检结论（方案 #{selectedSolution.solution_id}
                      {selectedSolution.solution_id === opt.recommended_solution_id ? " · AI 均衡推荐" : " · 自定义点选"}）
                    </div>
                    <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                      这栋位于 <strong>{data.site.city}</strong> 的 {gfa.toLocaleString()} m² 建筑，按当前选中的{" "}
                      <strong>方案 #{selectedSolution.solution_id}</strong> 调整外墙保温、窗户比例和外遮阳后：每年可为整栋楼省电约{" "}
                      <strong className="text-[var(--accent-emerald)]">
                        {annualKwhSavedWan.toFixed(2)} 万度
                      </strong>
                      （折合省电费约{" "}
                      <strong className="text-[var(--accent-emerald)]">
                        ¥{annualMoneySavedWan.toFixed(2)} 万元/年
                      </strong>
                      ，综合节能 <strong>{selectedSolution.energy_saving_pct.toFixed(1)}%</strong>），每平米额外改造成本{" "}
                      <strong>¥{selectedSolution.incremental_cost_cny_m2.toFixed(1)}</strong>（预算上限 ¥
                      {data.constraints.max_incremental_cost_cny_m2}）。在{" "}
                      <strong>{opt.robustness.mc_samples} 次极端冷冬/酷暑压力测试</strong>下，仍有{" "}
                      <strong className="text-[var(--accent-sky)]">
                        {opt.robustness.prob_meet_target_pct.toFixed(1)}% 概率稳稳达标
                      </strong>
                      。
                    </p>
                  </div>
                </div>
              </section>

              {/* Plain-Language + Professional KPI Strip */}
              <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="surface-card rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      整栋楼每年省电费
                      <InfoTip text="按商办/校园均价 ¥0.82/度，由每平米年耗电量（EUI）降幅 × 总建筑面积实时换算。" />
                    </span>
                    <Activity className="h-4 w-4 text-[var(--accent-emerald)]" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-sm font-bold text-[var(--accent-emerald)]">¥</span>
                    <AnimatedNumber
                      value={annualMoneySavedWan}
                      decimals={2}
                      className="text-2xl font-extrabold tabular-nums text-[var(--accent-emerald)]"
                    />
                    <span className="text-xs text-[var(--text-muted)]">万元/年</span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    EUI {opt.baseline_eui_kwh_m2.toFixed(1)} →{" "}
                    <strong>{selectedSolution.annual_eui_kwh_m2.toFixed(2)}</strong> kWh/m²·a（省{" "}
                    <strong className="text-[var(--accent-emerald)]">
                      {selectedSolution.energy_saving_pct.toFixed(1)}%
                    </strong>
                    ）
                  </div>
                </div>

                <div className="surface-card rounded-2xl p-4">
                  <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                    每平米改造预算花费
                    <InfoTip text="相对于原始建筑方案，升级高性能外窗、加强外墙保温与加装外遮阳板所增加的单方造价。" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-sm font-bold text-[var(--text-primary)]">¥</span>
                    <AnimatedNumber
                      value={selectedSolution.incremental_cost_cny_m2}
                      decimals={1}
                      className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]"
                    />
                    <span className="text-xs text-[var(--text-muted)]">/ m²</span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    预算上限 ¥{data.constraints.max_incremental_cost_cny_m2} · 约{" "}
                    <AnimatedNumber value={selectedSolution.payback_years} decimals={1} suffix=" 年" /> 回本
                  </div>
                </div>

                <div className="surface-card rounded-2xl p-4">
                  <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                    极端天气压测稳不稳
                    <InfoTip text="Monte Carlo 随机仿真：模拟 400~600 种极端寒冬、酷暑和日照波动，验证节能方案不是纸上谈兵。" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <AnimatedNumber
                      value={opt.robustness.prob_meet_target_pct}
                      decimals={1}
                      suffix="%"
                      className="text-2xl font-extrabold tabular-nums text-[var(--accent-sky)]"
                    />
                    <span className="text-xs text-[var(--text-muted)]">概率稳稳达标</span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    最坏 10% 天气下能耗上限 P90 = {opt.robustness.p90_eui_kwh_m2.toFixed(1)} kWh/m²·a
                  </div>
                </div>

                <div className="surface-card rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      AI 防胡编验算 & 自动纠错
                      <InfoTip text="系统会用代码逐个核对报告里所有数字是否 100% 来自 QGIS/MATLAB 真实输出，并记录自动修复的图纸/地图故障。" />
                    </span>
                    <ShieldCheck className="h-4 w-4 text-[var(--accent-emerald)]" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold text-[var(--accent-emerald)]">
                    {data.grounded_check.passed
                      ? `全部属实 (${Object.keys(data.grounded_check.checked_metrics).length}/7)`
                      : "核验未通过"}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    {repairsCount > 0 ? (
                      <span className="font-semibold text-[var(--accent-amber)]">
                        已自动发现并修复 {repairsCount} 项工程问题
                      </span>
                    ) : (
                      "全部三套引擎一次运行通过"
                    )}
                  </div>
                </div>
              </section>

              {/* Smooth Detail Sub-tabs */}
              <SmoothTabs tabs={detailTabs} value={activeTab} onChange={setActiveTab} />

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                >
                  {activeTab === "solutions" && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div className="surface-card rounded-2xl p-5 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                              省钱 vs 省电方案菜单（点圆点亲自挑方案）
                              <InfoTip text="学名 Pareto 最优前沿：越靠左越省钱，越靠右越省电。点任何一个蓝点，上方年省电费和改造清单都会立刻重算。" />
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              越靠左花钱越少，越靠右省电越多 · MATLAB 共为你挑出 {opt.pareto_front.length} 个最划算方案
                            </p>
                          </div>
                          <span
                            id="selectedSolPill"
                            className="rounded-full border border-emerald-500/40 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-[var(--accent-emerald)]"
                          >
                            方案 #{selectedSolution.solution_id}
                            {selectedSolution.solution_id === opt.recommended_solution_id ? " (AI 推荐)" : ""}
                          </span>
                        </div>

                        <ParetoChartSvg
                          opt={opt}
                          budgetCap={data.constraints.max_incremental_cost_cny_m2}
                          selectedSolId={selectedSolution.solution_id}
                          onSelectSolution={setSelectedSolId}
                        />
                      </div>

                      <div className="surface-card rounded-2xl p-5">
                        <AITaskTimeline
                          traces={data.traces}
                          title="AI 是怎么一步步算出这份报告的？（含自动纠错记录）"
                        />
                      </div>
                    </div>
                  )}

                  {activeTab === "gis" && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
                      <div className="surface-card rounded-2xl p-5 lg:col-span-3 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h2 className="text-sm font-bold text-[var(--text-primary)]">
                              周边高楼日照遮挡地图（QGIS 4.4 真实空间计算）
                            </h2>
                            <p className="text-xs text-[var(--text-secondary)]">
                              绿色为当前改造建筑，红色为周边高楼 · 鼠标悬停任意建筑可看楼高
                            </p>
                          </div>
                          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-[var(--accent-emerald)]">
                            距离用地红线 {data.site.min_parcel_setback_m ?? "--"}m (
                            {data.site.setback_compliant ? "合规" : "超限"})
                          </span>
                        </div>
                        <SiteMapSvg
                          site={data.site}
                          buildings={runDetail.site_geometry_utm.buildings}
                          parcel={runDetail.site_geometry_utm.parcel}
                          height={360}
                        />
                      </div>

                      <div className="surface-card rounded-2xl p-5 lg:col-span-2 space-y-4">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">人话解读：周边高楼有什么影响？</h3>
                        {worstFacade && (
                          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
                            这栋楼<strong>{ORIENT_CN[worstFacade.orientation]}</strong>被旁边高楼（
                            <code>{worstFacade.blocking_building_id}</code>）挡得最明显，最大遮挡仰角达{" "}
                            <strong>{worstFacade.max_obstruction_angle_deg.toFixed(1)}°</strong>，导致该立面太阳得热减少约{" "}
                            <strong>{((1 - worstFacade.solar_reduction_factor) * 100).toFixed(0)}%</strong>——因此 MATLAB
                            优化器针对性调整了各朝向窗户比例与遮阳板深度，避免盲目开大窗白白耗电。
                          </div>
                        )}
                        <div className="space-y-2 text-xs">
                          <div className="elevated-box flex justify-between rounded-xl p-3">
                            <span className="text-[var(--text-secondary)]">所在城市与气候区</span>
                            <strong className="text-[var(--text-primary)]">
                              {data.site.city}（{data.site.climate_zone}）
                            </strong>
                          </div>
                          <div className="elevated-box flex justify-between rounded-xl p-3">
                            <span className="text-[var(--text-secondary)]">自动统一的空间投影坐标系</span>
                            <strong className="font-mono text-[var(--accent-sky)]">
                              {data.site.source_crs} → {data.site.working_crs}
                            </strong>
                          </div>
                          <div className="elevated-box flex justify-between rounded-xl p-3">
                            <span className="text-[var(--text-secondary)]">冬季采暖需求强度 (HDD18)</span>
                            <strong className="text-[var(--text-primary)]">{data.site.hdd18} °C·d</strong>
                          </div>
                          <div className="elevated-box flex justify-between rounded-xl p-3">
                            <span className="text-[var(--text-secondary)]">夏季制冷需求强度 (CDD26)</span>
                            <strong className="text-[var(--text-primary)]">{data.site.cdd26} °C·d</strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "revit" && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div className="surface-card rounded-2xl p-5 space-y-4">
                        <div>
                          <h2 className="text-sm font-bold text-[var(--text-primary)]">
                            具体怎么改房子？（方案 #{selectedSolution.solution_id} 改造清单）
                          </h2>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            左列是原图纸现状，右列是 AI 算出的最优改造尺寸与隔热性能
                          </p>
                        </div>

                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                              <th className="py-2">改造部位（通俗说明）</th>
                              <th className="py-2">原图纸现状</th>
                              <th className="py-2">建议改成</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              [
                                "南面窗户占外墙比例 (南向 WWR)",
                                `${(data.bim.facades.south.wwr * 100).toFixed(0)}%`,
                                `${(selectedSolution.design.wwr_south * 100).toFixed(1)}%`,
                              ],
                              [
                                "西面窗户占外墙比例 (防西晒 WWR)",
                                `${(data.bim.facades.west.wwr * 100).toFixed(0)}%`,
                                `${(selectedSolution.design.wwr_west * 100).toFixed(1)}%`,
                              ],
                              [
                                "东面窗户占外墙比例 (东向 WWR)",
                                `${(data.bim.facades.east.wwr * 100).toFixed(0)}%`,
                                `${(selectedSolution.design.wwr_east * 100).toFixed(1)}%`,
                              ],
                              [
                                "北面窗户占外墙比例 (保温防冷风)",
                                `${(data.bim.facades.north.wwr * 100).toFixed(0)}%`,
                                `${(selectedSolution.design.wwr_north * 100).toFixed(1)}%`,
                              ],
                              [
                                "外墙保温隔热性能 U_wall (越小越保暖)",
                                `${data.bim.facades.south.u_wall_w_m2k.toFixed(2)} W/m²·K`,
                                `${selectedSolution.design.u_wall_w_m2k.toFixed(3)} W/m²·K`,
                              ],
                              [
                                "外窗隔热性能 U_window (越小越隔热)",
                                `${data.bim.facades.south.u_window_w_m2k.toFixed(2)} W/m²·K`,
                                `${selectedSolution.design.u_window_w_m2k.toFixed(3)} W/m²·K`,
                              ],
                              [
                                "玻璃遮阳透热系数 SHGC (越小越防晒)",
                                data.bim.facades.south.shgc.toFixed(2),
                                selectedSolution.design.shgc_window.toFixed(3),
                              ],
                              [
                                "南面 / 西面外遮阳板挑出宽度",
                                `${data.bim.facades.south.overhang_depth_m.toFixed(2)}m / ${data.bim.facades.west.overhang_depth_m.toFixed(2)}m`,
                                `${selectedSolution.design.overhang_south_m.toFixed(2)}m / ${selectedSolution.design.overhang_west_m.toFixed(2)}m`,
                              ],
                            ].map(([k, v0, v1]) => (
                              <tr key={k} className="border-b border-[var(--border-subtle)]/60">
                                <td className="py-2.5 text-[var(--text-secondary)]">{k}</td>
                                <td className="py-2.5 tabular-nums text-[var(--text-muted)]">{v0}</td>
                                <td className="py-2.5 font-bold tabular-nums text-[var(--accent-emerald)]">{v1}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="surface-card rounded-2xl p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h2 className="text-sm font-bold text-[var(--text-primary)]">
                              人工审批并一键导回 Revit 2024 图纸
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              避免 AI 私自改图：由设计师确认后右滑导出补丁文件，在 Revit 里一键高亮并更新参数
                            </p>
                          </div>
                          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-emerald)]">
                            {patchBundle?.patches.length ?? 0} 个构件
                          </span>
                        </div>

                        <SlideToConfirm
                          label={`右滑确认导出方案 #${selectedSolution.solution_id} 的 Revit 补丁`}
                          onConfirm={handleDownloadPatch}
                        />

                        <pre className="canvas-stage max-h-[260px] overflow-auto rounded-xl p-3 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                          {patchBundle
                            ? JSON.stringify(patchBundle.patches.slice(0, 5), null, 2) +
                              (patchBundle.patches.length > 5
                                ? `\n... (+${patchBundle.patches.length - 5} more Revit ElementId patches)`
                                : "")
                            : "正在生成补丁预览..."}
                        </pre>
                      </div>
                    </div>
                  )}

                  {activeTab === "evidence" && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div className="surface-card rounded-2xl p-5 space-y-3">
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          MATLAB R2025b 原生导出双子图（Pareto 前沿 + Monte Carlo 压测分布）
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          由本机 MATLAB Global Optimization Toolbox 直接渲染生成，可直接放进工程报告与论文
                        </p>
                        <img
                          src={plotSrc}
                          alt="MATLAB Pareto & Robustness Plot"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-white"
                        />
                      </div>

                      <div className="surface-card rounded-2xl p-5 space-y-3">
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          防幻觉数值溯源验算清单（Groundedness Gate）
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          以下 7 项关键工程数值已由代码自动与 QGIS / MATLAB 原始输出 JSON 逐项比对，确保 0 编造：
                        </p>
                        <div className="space-y-2 text-xs">
                          {Object.entries(data.grounded_check.checked_metrics).map(([k, v]) => (
                            <div
                              key={k}
                              className="elevated-box flex items-center justify-between rounded-xl px-3.5 py-2.5"
                            >
                              <span className="font-mono text-[var(--text-secondary)]">{k}</span>
                              <div className="flex items-center gap-2">
                                <strong className="tabular-nums text-[var(--text-primary)]">{v}</strong>
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-bold text-emerald-500">
                                  已核实
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.div>
          )}

          {/* PAGE 3: STANDALONE BENCHMARK LAB */}
          {page === "benchmark" && (
            <motion.div
              key="page-benchmark"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mt-5"
            >
              <BenchmarkView summary={benchmark} />
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

export default App;
