import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Building2,
  Download,
  FlaskConical,
  Home,
  LogIn,
  LogOut,
  Moon,
  Plus,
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
import { AuthPage, type AuthUser } from "./components/AuthPage";
import { HomeHub } from "./components/HomeHub";
import { SiteMapSvg } from "./components/SiteMapSvg";
import { ParetoChartSvg } from "./components/ParetoChartSvg";
import { CommandPromptDrawer } from "./components/CommandPromptDrawer";
import { BenchmarkView } from "./components/BenchmarkView";

type AppPage = "home" | "auth" | "project" | "benchmark";

const AUTH_STORAGE_KEY = "omnicim_auth_v1";

const SHORT_PROJECT_NAME: Record<string, string> = {
  xian_cold_demo: "西安 · 校园教学楼",
  harbin_bad_geom_selfheal: "哈尔滨 · 严寒教学楼",
  guangzhou_compound_selfheal: "广州 · 南方教学楼",
};

const ORIENT_CN: Record<string, string> = {
  south: "南面",
  north: "北面",
  east: "东面",
  west: "西面",
};

export function App() {
  // Default to warm ivory light theme; toggleable to warm espresso dark theme
  const [theme, setTheme] = useState<"light" | "dark">("light");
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
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string>("");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Restore saved session on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.user && parsed?.token) {
          setCurrentUser(parsed.user);
          setAuthToken(parsed.token);
        }
      }
    } catch {
      // Ignore malformed storage
    }
  }, []);

  const handleAuthSuccess = (user: AuthUser, token: string) => {
    setCurrentUser(user);
    setAuthToken(token);
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ user, token }));
    } catch {
      // Ignore storage quota error
    }
    if (runs[0]) {
      handleOpenProject(runs[0].run_id);
    } else {
      setPage("home");
    }
  };

  const handleLogout = async () => {
    if (!staticMode && authToken) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setCurrentUser(null);
    setAuthToken("");
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setPage("home");
  };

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

  const gfa = data?.bim.gross_floor_area_m2 || 3780;
  const deltaEui =
    opt && selectedSolution
      ? Math.max(0, opt.baseline_eui_kwh_m2 - selectedSolution.annual_eui_kwh_m2)
      : 0;
  const annualKwhSavedWan = (deltaEui * gfa) / 10000;
  const annualMoneySavedWan = (deltaEui * gfa * 0.82) / 10000;

  const worstFacade = useMemo(() => {
    if (!data) return null;
    return Object.values(data.site.facade_obstructions).reduce((a, b) =>
      b.max_obstruction_angle_deg > a.max_obstruction_angle_deg ? b : a
    );
  }, [data]);

  const detailTabs: TabOption[] = [
    { id: "solutions", label: "方案对比" },
    { id: "gis", label: "周边日照" },
    {
      id: "revit",
      label: "改造清单",
      badge: patchBundle ? `${patchBundle.patches.length}` : undefined,
    },
    { id: "records", label: "计算记录" },
  ];

  // PAGE 0: Dedicated Warm Architectural Split-Screen Login / Register Page
  if (page === "auth") {
    return (
      <AuthPage
        staticMode={staticMode}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        onBackHome={() => setPage("home")}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  // PAGE 1: Clean Minimal Warm Landing Page
  if (page === "home") {
    return (
      <div className="min-h-screen">
        <header className="mx-auto flex max-w-[1120px] items-center justify-between px-6 py-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-xs font-bold text-white">
              OC
            </span>
            <span className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              OmniCIM
            </span>
          </div>

          <div className="flex items-center gap-4 text-sm">
            {runs[0] && (
              <button
                type="button"
                onClick={() => handleOpenProject(runs[0].run_id)}
                className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                工作台
              </button>
            )}
            <button
              type="button"
              onClick={() => setPage("benchmark")}
              className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              评测记录
            </button>
            {currentUser ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[10px] font-bold text-white">
                    {currentUser.name.slice(0, 1).toUpperCase()}
                  </span>
                  {currentUser.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  退出
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPage("auth")}
                className="btn-warm-ink inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                登录 / 注册
              </button>
            )}
            <button
              type="button"
              aria-label="切换深浅主题"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              title={theme === "light" ? "切换暖暗色模式" : "切换暖纸浅色模式"}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {loading ? (
          <div className="py-24 text-center text-sm text-[var(--text-muted)]">正在加载项目...</div>
        ) : (
          <HomeHub
            runs={runs}
            benchmark={benchmark}
            staticMode={staticMode}
            onOpenProject={handleOpenProject}
            onOpenNewTask={() => setDrawerOpen(true)}
            onOpenBenchmark={() => setPage("benchmark")}
          />
        )}

        <CommandPromptDrawer
          open={drawerOpen}
          staticMode={staticMode}
          onClose={() => setDrawerOpen(false)}
          onRunCompleted={(newId) => {
            refreshRuns(newId);
            setPage("project");
          }}
        />
      </div>
    );
  }

  // PAGE 2 & 3: Normal Modern App Workspace (Left Sidebar + Clean Warm Canvas)
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Left Workspace Sidebar */}
      <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/75 p-4 md:sticky md:top-0 md:h-screen md:w-[252px] md:border-b-0 md:border-r">
        <div className="space-y-6">
          {/* Brand + Home */}
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setPage("home")}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[11px] font-bold text-white">
                OC
              </span>
              <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                OmniCIM
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPage("home")}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
              title="返回首页"
            >
              <Home className="h-4 w-4" />
            </button>
          </div>

          {/* Primary Action */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="btn-warm-ink flex w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            新建建筑分析
          </button>

          {/* Project List */}
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-medium text-[var(--text-muted)]">
              建筑项目
            </div>
            <div className="space-y-1">
              {runs.map((r) => {
                const active = page === "project" && r.run_id === selectedRunId;
                return (
                  <button
                    key={r.run_id}
                    type="button"
                    onClick={() => handleOpenProject(r.run_id)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                      active
                        ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/60 hover:text-[var(--text-primary)]"
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                      <span className="truncate">
                        {SHORT_PROJECT_NAME[r.run_id] || `${r.city} · ${r.building_name}`}
                      </span>
                    </span>
                    <span className="ml-2 shrink-0 text-[11px] tabular-nums text-[var(--accent-sage)]">
                      -{r.saving_pct.toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sidebar Footer: Account + Benchmark + Theme */}
        <div className="mt-4 space-y-2.5 border-t border-[var(--border-subtle)] pt-3 md:mt-0">
          {currentUser ? (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[11px] font-bold text-white">
                  {currentUser.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {currentUser.name}
                  </div>
                  <div className="truncate text-[10px] text-[var(--text-muted)]">
                    {currentUser.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="退出登录"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPage("auth")}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
            >
              <LogIn className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              登录 / 注册账号
            </button>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPage("benchmark")}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors",
                page === "benchmark"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              精度评测
            </button>

            <button
              type="button"
              aria-label="切换深浅主题"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
              title={theme === "light" ? "切换暖暗色模式" : "切换暖纸浅色模式"}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <main className="min-w-0 flex-1 px-6 py-7 lg:px-10 lg:py-9">
        <div className="mx-auto max-w-[1040px]">
          <AnimatePresence mode="wait">
            {page === "benchmark" && (
              <motion.div
                key="ws-bench"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <BenchmarkView summary={benchmark} />
              </motion.div>
            )}

            {page === "project" && data && opt && selectedSolution && (
              <motion.div
                key={`ws-proj-${selectedRunId}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="space-y-7"
              >
                {/* Clean Editorial Header */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[var(--accent-primary)]">
                      {data.site.city} · {data.bim.num_storeys} 层 · {gfa.toLocaleString()} m²
                    </div>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                      {SHORT_PROJECT_NAME[selectedRunId] || data.bim.building_name}
                    </h1>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadPatch}
                    className="btn-warm-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    导出 Revit 参数（方案 #{selectedSolution.solution_id}）
                  </button>
                </div>

                {/* Single Clean Summary Block (No duplicate KPI stack!) */}
                <section className="surface-card rounded-2xl p-6 space-y-5">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 sm:divide-x sm:divide-[var(--border-subtle)]">
                    <div className="sm:pr-5">
                      <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                        预计整栋楼年省电费
                        <InfoTip text="按商办均价 ¥0.82/度，由每平米年耗电降幅 × 总建筑面积换算。" />
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-1">
                        <span className="text-sm font-semibold text-[var(--accent-sage)]">¥</span>
                        <AnimatedNumber
                          value={annualMoneySavedWan}
                          decimals={2}
                          className="text-3xl font-bold tabular-nums text-[var(--accent-sage)]"
                        />
                        <span className="text-xs text-[var(--text-muted)]">万 / 年</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-secondary)]">
                        省电约 {annualKwhSavedWan.toFixed(2)} 万度（降幅 {selectedSolution.energy_saving_pct.toFixed(1)}%）
                      </div>
                    </div>

                    <div className="sm:px-5">
                      <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                        每平米额外改造投入
                        <InfoTip text="升级外墙保温、高性能门窗与外遮阳板的单方增量造价。" />
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-1">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">¥</span>
                        <AnimatedNumber
                          value={selectedSolution.incremental_cost_cny_m2}
                          decimals={1}
                          className="text-3xl font-bold tabular-nums text-[var(--text-primary)]"
                        />
                        <span className="text-xs text-[var(--text-muted)]">/ m²</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-secondary)]">
                        预算上限 ¥{data.constraints.max_incremental_cost_cny_m2} · 约{" "}
                        {selectedSolution.payback_years.toFixed(1)} 年回本
                      </div>
                    </div>

                    <div className="sm:pl-5">
                      <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                        极端天气压测把握
                        <InfoTip text="经 400~600 次极端冷冬与酷暑随机模拟，验证节能效果稳定性。" />
                      </div>
                      <div className="mt-1.5 flex items-baseline gap-1">
                        <AnimatedNumber
                          value={opt.robustness.prob_meet_target_pct}
                          decimals={1}
                          suffix="%"
                          className="text-3xl font-bold tabular-nums text-[var(--text-primary)]"
                        />
                        <span className="text-xs text-[var(--text-muted)]">达标概率</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-secondary)]">
                        {repairsCount > 0
                          ? `已自动修复 ${repairsCount} 项图纸/地图异常`
                          : "全部数据核验属实"}
                      </div>
                    </div>
                  </div>

                  <p className="border-t border-[var(--border-subtle)] pt-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                    当前正在查看 <strong className="text-[var(--text-primary)]">方案 #{selectedSolution.solution_id}</strong>
                    {selectedSolution.solution_id === opt.recommended_solution_id ? "（综合均衡推荐）" : "（自定义点选）"}
                    ：能耗由改造前 {opt.baseline_eui_kwh_m2.toFixed(1)} 降至{" "}
                    <strong className="text-[var(--text-primary)]">
                      {selectedSolution.annual_eui_kwh_m2.toFixed(2)} kWh/m²·a
                    </strong>
                    ，全部 {Object.keys(data.grounded_check.checked_metrics).length} 项核心数据均直接来自 QGIS 与 MATLAB 实算输出。
                  </p>
                </section>

                {/* Minimal Underline Tabs */}
                <SmoothTabs tabs={detailTabs} value={activeTab} onChange={setActiveTab} />

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                  >
                    {activeTab === "solutions" && (
                      <div className="surface-card rounded-2xl p-6 space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                              省钱与省电的权衡曲线（点击圆点切换方案）
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              越靠左改造预算越低，越靠右省电越多；点选任意方案，上方年省电费与下方改造清单会实时联动
                            </p>
                          </div>
                          <span
                            id="selectedSolPill"
                            className="text-xs font-semibold text-[var(--accent-primary)]"
                          >
                            当前：方案 #{selectedSolution.solution_id}
                            {selectedSolution.solution_id === opt.recommended_solution_id ? "（推荐）" : ""}
                          </span>
                        </div>

                        <ParetoChartSvg
                          opt={opt}
                          budgetCap={data.constraints.max_incremental_cost_cny_m2}
                          selectedSolId={selectedSolution.solution_id}
                          onSelectSolution={setSelectedSolId}
                        />
                      </div>
                    )}

                    {activeTab === "gis" && (
                      <div className="space-y-5">
                        {worstFacade && (
                          <div className="surface-card rounded-2xl p-5 text-xs leading-relaxed text-[var(--text-secondary)]">
                            <strong className="text-[var(--text-primary)]">场地日照结论：</strong>
                            周边共有 {data.site.neighbor_count} 栋建筑，其中{" "}
                            <strong className="text-[var(--accent-primary)]">
                              {ORIENT_CN[worstFacade.orientation]}
                            </strong>{" "}
                            受邻近建筑（{worstFacade.blocking_building_id}）遮挡最明显，最大遮挡仰角{" "}
                            <strong className="text-[var(--text-primary)]">
                              {worstFacade.max_obstruction_angle_deg.toFixed(1)}°
                            </strong>
                            ，使该立面太阳得热减少约 {((1 - worstFacade.solar_reduction_factor) * 100).toFixed(0)}%。
                            建筑距离红线最小退距为 {data.site.min_parcel_setback_m ?? "--"}m（
                            {data.site.setback_compliant ? "符合规范" : "需复核"}）。
                          </div>
                        )}

                        <div className="surface-card rounded-2xl p-6 space-y-3">
                          <div className="flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                              周边建筑布局与遮挡分析
                            </h2>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {data.site.source_crs} → {data.site.working_crs}
                            </span>
                          </div>
                          <SiteMapSvg
                            site={data.site}
                            buildings={runDetail.site_geometry_utm.buildings}
                            parcel={runDetail.site_geometry_utm.parcel}
                            height={360}
                          />
                        </div>
                      </div>
                    )}

                    {activeTab === "revit" && (
                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                        <div className="surface-card rounded-2xl p-6 lg:col-span-3 space-y-4">
                          <div>
                            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                              方案 #{selectedSolution.solution_id} 具体改造部位对照
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              对比原图纸参数与建议改造目标值
                            </p>
                          </div>

                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                                <th className="py-2 font-medium">建筑部位</th>
                                <th className="py-2 font-medium">现状</th>
                                <th className="py-2 font-medium">建议调整为</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-subtle)]/70">
                              {[
                                [
                                  "南向窗墙比",
                                  `${(data.bim.facades.south.wwr * 100).toFixed(0)}%`,
                                  `${(selectedSolution.design.wwr_south * 100).toFixed(1)}%`,
                                ],
                                [
                                  "西向窗墙比（防西晒）",
                                  `${(data.bim.facades.west.wwr * 100).toFixed(0)}%`,
                                  `${(selectedSolution.design.wwr_west * 100).toFixed(1)}%`,
                                ],
                                [
                                  "东向窗墙比",
                                  `${(data.bim.facades.east.wwr * 100).toFixed(0)}%`,
                                  `${(selectedSolution.design.wwr_east * 100).toFixed(1)}%`,
                                ],
                                [
                                  "北向窗墙比",
                                  `${(data.bim.facades.north.wwr * 100).toFixed(0)}%`,
                                  `${(selectedSolution.design.wwr_north * 100).toFixed(1)}%`,
                                ],
                                [
                                  "外墙传热系数 U_wall",
                                  `${data.bim.facades.south.u_wall_w_m2k.toFixed(2)} W/m²·K`,
                                  `${selectedSolution.design.u_wall_w_m2k.toFixed(3)} W/m²·K`,
                                ],
                                [
                                  "外窗传热系数 U_window",
                                  `${data.bim.facades.south.u_window_w_m2k.toFixed(2)} W/m²·K`,
                                  `${selectedSolution.design.u_window_w_m2k.toFixed(3)} W/m²·K`,
                                ],
                                [
                                  "玻璃遮阳系数 SHGC",
                                  data.bim.facades.south.shgc.toFixed(2),
                                  selectedSolution.design.shgc_window.toFixed(3),
                                ],
                                [
                                  "南 / 西向外遮阳挑出",
                                  `${data.bim.facades.south.overhang_depth_m.toFixed(2)}m / ${data.bim.facades.west.overhang_depth_m.toFixed(2)}m`,
                                  `${selectedSolution.design.overhang_south_m.toFixed(2)}m / ${selectedSolution.design.overhang_west_m.toFixed(2)}m`,
                                ],
                              ].map(([k, v0, v1]) => (
                                <tr key={k}>
                                  <td className="py-2.5 text-[var(--text-secondary)]">{k}</td>
                                  <td className="py-2.5 tabular-nums text-[var(--text-muted)]">{v0}</td>
                                  <td className="py-2.5 font-semibold tabular-nums text-[var(--accent-sage)]">{v1}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="surface-card rounded-2xl p-6 lg:col-span-2 space-y-4">
                          <div>
                            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                              导出至 Revit 2024
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              共映射 {patchBundle?.patches.length ?? 0} 个构件，确认无误后滑动导出参数文件
                            </p>
                          </div>

                          <SlideToConfirm
                            label={`右滑导出方案 #${selectedSolution.solution_id} 补丁`}
                            onConfirm={handleDownloadPatch}
                          />

                          <pre className="canvas-stage max-h-[260px] overflow-auto rounded-xl p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                            {patchBundle
                              ? JSON.stringify(patchBundle.patches.slice(0, 4), null, 2) +
                                (patchBundle.patches.length > 4
                                  ? `\n... (+${patchBundle.patches.length - 4} items)`
                                  : "")
                              : "正在准备补丁..."}
                          </pre>
                        </div>
                      </div>
                    )}

                    {activeTab === "records" && (
                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <div className="surface-card rounded-2xl p-6">
                          <AITaskTimeline traces={data.traces} />
                        </div>

                        <div className="surface-card rounded-2xl p-6 space-y-4">
                          <div>
                            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                              MATLAB 原始输出图表与数据溯源
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                              由本机 Global Optimization Toolbox 渲染生成
                            </p>
                          </div>
                          <img
                            src={plotSrc}
                            alt="MATLAB Pareto & Robustness Plot"
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      <CommandPromptDrawer
        open={drawerOpen}
        staticMode={staticMode}
        onClose={() => setDrawerOpen(false)}
        onRunCompleted={(newId) => {
          refreshRuns(newId);
          setPage("project");
        }}
      />
    </div>
  );
}

export default App;
