import { motion } from "motion/react";
import { Check, Loader2, ShieldAlert, Sparkles } from "lucide-react";
import type { AgentStepTrace } from "../../types/cim";
import { cn } from "../../lib/utils";

interface AITaskTimelineProps {
  traces: AgentStepTrace[];
  title?: string;
}

const STEP_LABELS: Record<string, string> = {
  PARSE_INTENT: "自然语言约束解析",
  BIM_EXTRACT: "BIM / IFC4 围护结构提取",
  GIS_SITE_ANALYSIS: "QGIS 4.4 场地投影与遮挡计算",
  MATLAB_OPTIMIZE: "MATLAB R2025b 多目标优化 & Monte Carlo",
  BUILD_REVIT_PATCH: "Revit 2024 ElementId 补丁构建",
  GROUNDED_REPORT: "防幻觉数值溯源门禁校验",
};

/** Animated AI execution task list inspired by SmoothUI ai-task-list. */
export function AITaskTimeline({ traces, title = "Agent 状态机执行轨迹" }: AITaskTimelineProps) {
  const doneCount = traces.filter((t) => t.status === "ok" || t.status === "repaired").length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-sky)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
        </div>
        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
          {doneCount} / {traces.length} 已完成
        </span>
      </div>

      <div className="space-y-2.5">
        {traces.map((tr, idx) => {
          const isRepaired = tr.status === "repaired";
          const isRunning = tr.status === "running";
          const isFailed = tr.status === "failed";
          const isDone = tr.status === "ok" || isRepaired;

          return (
            <motion.div
              key={`${tr.step_name}-${idx}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: idx * 0.04 }}
              className="elevated-box rounded-xl p-3"
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                    isDone && !isRepaired && "border-emerald-500/50 bg-emerald-500/15 text-emerald-500",
                    isRepaired && "border-amber-500/50 bg-amber-500/15 text-amber-500",
                    isRunning && "border-sky-500/50 bg-sky-500/15 text-sky-500",
                    isFailed && "border-red-500/50 bg-red-500/15 text-red-500",
                    tr.status === "pending" && "border-[var(--border-subtle)] text-[var(--text-muted)]"
                  )}
                >
                  {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isDone && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                  {isFailed && <ShieldAlert className="h-3.5 w-3.5" />}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold tracking-wide text-[var(--accent-sky)]">
                        {tr.step_name}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        {STEP_LABELS[tr.step_name] || ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          isRepaired
                            ? "bg-amber-500/15 text-amber-500 border border-amber-500/35"
                            : isDone
                              ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/35"
                              : isRunning
                                ? "bg-sky-500/15 text-sky-500 border border-sky-500/35"
                                : "bg-red-500/15 text-red-500 border border-red-500/35"
                        )}
                      >
                        {isRepaired ? "self-healed" : tr.status}
                      </span>
                      <span className="text-xs tabular-nums text-[var(--text-muted)]">
                        {tr.duration_sec.toFixed(2)}s
                      </span>
                    </div>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {tr.summary}
                  </p>

                  {tr.repairs && tr.repairs.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {tr.repairs.map((r, rIdx) => (
                        <div
                          key={rIdx}
                          className="rounded-lg border-l-2 border-amber-500 bg-amber-500/10 px-2.5 py-1.5 text-[11.5px] text-amber-600 dark:text-amber-300"
                        >
                          ⚡ Self-Heal: {r}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
