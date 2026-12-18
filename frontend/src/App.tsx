import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  BarChart3,
  Building2,
  FlaskConical,
  Layers,
  MapPin,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type {
  BenchmarkSummary,
  RevitPatchBundle,
  RunDetailPayload,
  RunListItem,
  StaticDemoBundle,
} from "./types/cim";
import { buildRevitPatchClientSide } from "./lib/utils";
import { AnimatedNumber } from "./components/ui/AnimatedNumber";
import { SmoothTabs, type TabOption } from "./components/ui/SmoothTabs";
import { AITaskTimeline } from "./components/ui/AITaskTimeline";
import { SlideToConfirm } from "./components/ui/SlideToConfirm";
import { SiteMapSvg } from "./components/SiteMapSvg";
import { ParetoChartSvg } from "./components/ParetoChartSvg";
import { CommandPromptDrawer } from "./components/CommandPromptDrawer";
import { BenchmarkView } from "./components/BenchmarkView";

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [activeTab, setActiveTab] = useState<string>("overview");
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

  const tabs: TabOption[] = [
    { id: "overview", label: "总览与 Pareto 选型", icon: BarChart3 },
    { id: "gis", label: "GIS 场地与遮挡分析", icon: MapPin },
    {
      id: "revit",
      label: "Revit 审批与回写",
      icon: Building2,
      badge: patchBundle ? `${patchBundle.patches.length}` : undefined,
    },
    {
      id: "bench",
      label: "OmniCIM-Bench 实验室",
      icon: FlaskConical,
      badge: benchmark ? `N=${benchmark.total_cases}` : undefined,
    },
  ];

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

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      {/* Topbar */}
      <header className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-sky-500 text-base font-black text-slate-950 shadow-sm">
            OC
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                OmniCIM
              </h1>
              <span className="rounded-full border border-sky-500/35 bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-sky)]">
                BIM × GIS × MATLAB
              </span>
              {staticMode && (
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-emerald)]">
                  GitHub Pages Live Demo
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Revit/IFC4 · QGIS 4.4 · MATLAB R2025b 闭环建筑性能优化智能体工作台
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="elevated-box flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs">
            <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <select
              aria-label="选择运行记录"
              value={selectedRunId}
              onChange={(e) => loadRunDetail(e.target.value, staticMode, staticBundle)}
              className="bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none cursor-pointer"
            >
              {runs.map((r) => (
                <option key={r.run_id} value={r.run_id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  {r.run_id} · {r.city} (-{r.saving_pct.toFixed(1)}%)
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            新建优化任务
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

      {/* AI Command Drawer */}
      <CommandPromptDrawer
        open={drawerOpen}
        staticMode={staticMode}
        onClose={() => setDrawerOpen(false)}
        onRunCompleted={(newId) => {
          refreshRuns(newId);
        }}
      />

      {loading || !data || !opt || !selectedSolution ? (
        <div className="surface-card mt-6 rounded-2xl p-12 text-center text-sm text-[var(--text-muted)]">
          正在加载 OmniCIM 三引擎决策数据...
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* KPI Strip with Odometer Numbers */}
          <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="surface-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>年综合能耗（EUI）</span>
                <Activity className="h-4 w-4 text-[var(--accent-emerald)]" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <AnimatedNumber
                  value={selectedSolution.annual_eui_kwh_m2}
                  decimals={2}
                  className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]"
                />
                <span className="text-xs text-[var(--text-muted)]">kWh/m²·a</span>
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                基准 {opt.baseline_eui_kwh_m2.toFixed(2)} →{" "}
                <strong className="text-[var(--accent-emerald)]">
                  节能 <AnimatedNumber value={selectedSolution.energy_saving_pct} decimals={2} suffix="%" />
                </strong>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs text-[var(--text-muted)]">增量改造成本</div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <AnimatedNumber
                  value={selectedSolution.incremental_cost_cny_m2}
                  decimals={1}
                  className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]"
                />
                <span className="text-xs text-[var(--text-muted)]">元/m²</span>
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                预算上限 {data.constraints.max_incremental_cost_cny_m2} 元/m² · 回收期{" "}
                <AnimatedNumber value={selectedSolution.payback_years} decimals={1} suffix=" 年" />
              </div>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs text-[var(--text-muted)]">
                Monte Carlo 鲁棒性 (N={opt.robustness.mc_samples})
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-xs font-bold text-[var(--accent-sky)]">P90</span>
                <AnimatedNumber
                  value={opt.robustness.p90_eui_kwh_m2}
                  decimals={2}
                  className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]"
                />
                <span className="text-xs text-[var(--text-muted)]">kWh/m²·a</span>
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                均值 {opt.robustness.mean_eui_kwh_m2.toFixed(2)} ·{" "}
                <strong className="text-[var(--accent-sky)]">
                  达标概率 {opt.robustness.prob_meet_target_pct.toFixed(1)}%
                </strong>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>防幻觉门禁 & 自修复</span>
                <ShieldCheck className="h-4 w-4 text-[var(--accent-emerald)]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[var(--accent-emerald)]">
                {data.grounded_check.passed
                  ? `PASS (${Object.keys(data.grounded_check.checked_metrics).length}/7)`
                  : "FAIL"}
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                {repairsCount > 0 ? (
                  <span className="font-medium text-[var(--accent-amber)]">
                    触发并完成 {repairsCount} 项工程自修复
                  </span>
                ) : (
                  "全部三引擎一次通过无异常"
                )}
              </div>
            </div>
          </section>

          {/* Smooth Tab Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SmoothTabs tabs={tabs} value={activeTab} onChange={setActiveTab} />
            <span className="text-xs text-[var(--text-muted)]">
              当前建筑：{data.bim.building_name}（{data.bim.gross_floor_area_m2} m² · {data.site.city} ·{" "}
              {data.site.working_crs}）
            </span>
          </div>

          {/* Animated Tab Content */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              {activeTab === "overview" && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="surface-card rounded-2xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          MATLAB Pareto 最优前沿（点击圆点动态切换方案）
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {opt.solver_used} · {opt.pareto_front.length} 个非支配解 · 耗时 {opt.runtime_sec}s
                        </p>
                      </div>
                      <span
                        id="selectedSolPill"
                        className="rounded-full border border-emerald-500/40 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-[var(--accent-emerald)]"
                      >
                        Solution #{selectedSolution.solution_id}
                        {selectedSolution.solution_id === opt.recommended_solution_id ? " (推荐)" : ""}
                      </span>
                    </div>

                    <ParetoChartSvg
                      opt={opt}
                      budgetCap={data.constraints.max_incremental_cost_cny_m2}
                      selectedSolId={selectedSolution.solution_id}
                      onSelectSolution={setSelectedSolId}
                    />

                    <div className="space-y-1.5 pt-1">
                      <div className="text-xs font-medium text-[var(--text-muted)]">
                        MATLAB R2025b 原生导出双子图（Pareto + Monte Carlo 分布）
                      </div>
                      <img
                        src={plotSrc}
                        alt="MATLAB Pareto & Robustness Plot"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-white"
                      />
                    </div>
                  </div>

                  <div className="surface-card rounded-2xl p-5">
                    <AITaskTimeline traces={data.traces} />
                  </div>
                </div>
              )}

              {activeTab === "gis" && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
                  <div className="surface-card rounded-2xl p-5 lg:col-span-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          QGIS 4.4 空间投影与周边建筑遮挡分析
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {data.site.source_crs} → {data.site.working_crs} · {data.site.neighbor_count} 栋邻近建筑
                        </p>
                      </div>
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-[var(--accent-emerald)]">
                        红线最小退距 {data.site.min_parcel_setback_m ?? "--"}m (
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
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">场地与气象边界条件</h3>
                    <div className="space-y-2.5 text-xs">
                      <div className="elevated-box flex justify-between rounded-xl p-3">
                        <span className="text-[var(--text-secondary)]">热工气候分区</span>
                        <strong className="text-[var(--text-primary)]">{data.site.climate_zone}</strong>
                      </div>
                      <div className="elevated-box flex justify-between rounded-xl p-3">
                        <span className="text-[var(--text-secondary)]">采暖度日数 HDD18</span>
                        <strong className="text-[var(--text-primary)]">{data.site.hdd18} °C·d</strong>
                      </div>
                      <div className="elevated-box flex justify-between rounded-xl p-3">
                        <span className="text-[var(--text-secondary)]">空调度日数 CDD26</span>
                        <strong className="text-[var(--text-primary)]">{data.site.cdd26} °C·d</strong>
                      </div>
                      <div className="elevated-box rounded-xl p-3">
                        <div className="mb-1.5 text-[var(--text-secondary)]">已调用的 QGIS 算法链</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(data.site.qgis_algorithms_used || []).map((alg, i) => (
                            <span
                              key={i}
                              className="rounded-md bg-sky-500/12 px-2 py-0.5 font-mono text-[11px] text-[var(--accent-sky)]"
                            >
                              {alg}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "revit" && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="surface-card rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                          围护结构优化参数矩阵（Solution #{selectedSolution.solution_id}）
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          BIM 原始基准值 → MATLAB Pareto 推荐值
                        </p>
                      </div>
                    </div>

                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                          <th className="py-2">围护结构参数</th>
                          <th className="py-2">BIM 原始基准</th>
                          <th className="py-2">Pareto #{selectedSolution.solution_id} 推荐值</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          ["南向窗墙比 (WWR)", data.bim.facades.south.wwr.toFixed(2), selectedSolution.design.wwr_south.toFixed(3)],
                          ["西向窗墙比 (WWR)", data.bim.facades.west.wwr.toFixed(2), selectedSolution.design.wwr_west.toFixed(3)],
                          ["东向窗墙比 (WWR)", data.bim.facades.east.wwr.toFixed(2), selectedSolution.design.wwr_east.toFixed(3)],
                          ["北向窗墙比 (WWR)", data.bim.facades.north.wwr.toFixed(2), selectedSolution.design.wwr_north.toFixed(3)],
                          ["外墙传热系数 U_wall (W/m²·K)", data.bim.facades.south.u_wall_w_m2k.toFixed(2), selectedSolution.design.u_wall_w_m2k.toFixed(3)],
                          ["外窗传热系数 U_window (W/m²·K)", data.bim.facades.south.u_window_w_m2k.toFixed(2), selectedSolution.design.u_window_w_m2k.toFixed(3)],
                          ["外窗太阳得热系数 SHGC", data.bim.facades.south.shgc.toFixed(2), selectedSolution.design.shgc_window.toFixed(3)],
                          [
                            "南向 / 西向外遮阳挑出 (m)",
                            `${data.bim.facades.south.overhang_depth_m.toFixed(2)} / ${data.bim.facades.west.overhang_depth_m.toFixed(2)}`,
                            `${selectedSolution.design.overhang_south_m.toFixed(2)} / ${selectedSolution.design.overhang_west_m.toFixed(2)}`,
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
                          Human-in-the-Loop · Revit 2024 原子事务回写审批
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          核对构件变更后滑动确认导出 `revit_patch.json`，在 Revit 中一键高亮并写回参数
                        </p>
                      </div>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-emerald)]">
                        {patchBundle?.patches.length ?? 0} 个构件
                      </span>
                    </div>

                    <SlideToConfirm
                      label={`右滑审批并导出 Solution #${selectedSolution.solution_id} Revit 补丁`}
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

              {activeTab === "bench" && <BenchmarkView summary={benchmark} />}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

export default App;
