import { motion } from "motion/react";
import { Check, Loader2, AlertCircle } from "lucide-react";
import type { AgentStepTrace } from "../../types/cim";
import { cn } from "../../lib/utils";

interface AITaskTimelineProps {
  traces: AgentStepTrace[];
  title?: string;
}

const STEP_LABELS: Record<string, string> = {
  PARSE_INTENT: "理解设计需求与预算",
  BIM_EXTRACT: "读取建筑图纸参数 (IFC)",
  GIS_SITE_ANALYSIS: "计算周边高楼遮挡 (QGIS)",
  MATLAB_OPTIMIZE: "求解最优节能方案 (MATLAB)",
  BUILD_REVIT_PATCH: "生成 Revit 构件更新包",
  GROUNDED_REPORT: "核验计算结果与报告",
};

/** Restrained warm editorial execution timeline without noisy badges. */
export function AITaskTimeline({ traces, title = "计算步骤与自动纠错记录" }: AITaskTimelineProps) {
  const doneCount = traces.filter((t) => t.status === "ok" || t.status === "repaired").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
        <span className="text-xs text-[var(--text-muted)]">
          已完成 {doneCount} / {traces.length}
        </span>
      </div>

      <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {traces.map((tr, idx) => {
          const isRepaired = tr.status === "repaired";
          const isRunning = tr.status === "running";
          const isFailed = tr.status === "failed";
          const isDone = tr.status === "ok" || isRepaired;

          return (
            <motion.div
              key={`${tr.step_name}-${idx}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18, delay: idx * 0.03 }}
              className="p-3.5"
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                    isDone && !isRepaired && "border-[var(--accent-sage)]/40 bg-[var(--accent-sage)]/10 text-[var(--accent-sage)]",
                    isRepaired && "border-[var(--accent-ochre)]/50 bg-[var(--accent-ochre)]/12 text-[var(--accent-ochre)]",
                    isRunning && "border-[var(--accent-primary)]/50 text-[var(--accent-primary)]",
                    isFailed && "border-[var(--accent-brick)]/50 text-[var(--accent-brick)]",
                    tr.status === "pending" && "border-[var(--border-subtle)] text-[var(--text-muted)]"
                  )}
                >
                  {isRunning && <Loader2 className="h-3 w-3 animate-spin" />}
                  {isDone && <Check className="h-3 w-3" strokeWidth={2.5} />}
                  {isFailed && <AlertCircle className="h-3 w-3" />}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {STEP_LABELS[tr.step_name] || tr.step_name}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      {isRepaired && (
                        <span className="font-medium text-[var(--accent-ochre)]">已自动修复</span>
                      )}
                      <span className="tabular-nums text-[var(--text-muted)]">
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
                          className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] border-l-2 border-[var(--accent-ochre)]"
                        >
                          自动纠错：{r}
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
