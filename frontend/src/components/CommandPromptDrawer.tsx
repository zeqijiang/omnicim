import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FileUp, Play, Sparkles, UploadCloud, X } from "lucide-react";
import type { AgentStepTrace } from "../types/cim";
import { AITaskTimeline } from "./ui/AITaskTimeline";

interface CommandPromptDrawerProps {
  open: boolean;
  staticMode: boolean;
  onClose: () => void;
  onRunCompleted: (runId: string) => void;
}

const PRESET_PROMPTS = [
  {
    label: "西安教学楼 · 均衡优化",
    prompt: "针对西安校园教学楼，在增量改造成本不超过260元/m2的前提下，结合周边建筑遮挡优化各朝向窗墙比、保温与外遮阳，目标综合节能15%以上。",
    fault: false,
  },
  {
    label: "哈尔滨严寒 · 故障自修复演示",
    prompt: "针对哈尔滨校园教学楼，预算不超过260元/m2，结合周边建筑遮挡优化围护结构，目标综合节能16%以上。",
    fault: true,
  },
  {
    label: "上海严苛预算 · 双根因松弛",
    prompt: "针对上海教学楼，预算不超过105元/m2，目标综合节能16%以上，兼顾能耗与成本。",
    fault: true,
  },
];

const INITIAL_STEPS: AgentStepTrace[] = [
  { step_name: "PARSE_INTENT", status: "pending", duration_sec: 0, summary: "等待开始..." },
  { step_name: "BIM_EXTRACT", status: "pending", duration_sec: 0, summary: "等待 IfcOpenShell..." },
  { step_name: "GIS_SITE_ANALYSIS", status: "pending", duration_sec: 0, summary: "等待 QGIS 4.4 CLI..." },
  { step_name: "MATLAB_OPTIMIZE", status: "pending", duration_sec: 0, summary: "等待 MATLAB R2025b..." },
  { step_name: "BUILD_REVIT_PATCH", status: "pending", duration_sec: 0, summary: "等待生成 Revit Patch..." },
  { step_name: "GROUNDED_REPORT", status: "pending", duration_sec: 0, summary: "等待防幻觉校验..." },
];

export function CommandPromptDrawer({
  open,
  staticMode,
  onClose,
  onRunCompleted,
}: CommandPromptDrawerProps) {
  const [prompt, setPrompt] = useState(PRESET_PROMPTS[0].prompt);
  const [provider, setProvider] = useState<"mock" | "auto" | "openai" | "gemini">("mock");
  const [faultTest, setFaultTest] = useState(false);
  const [ifcFile, setIfcFile] = useState<File | null>(null);
  const [siteFile, setSiteFile] = useState<File | null>(null);
  const [running, setRunning] = useState(false);
  const [liveTraces, setLiveTraces] = useState<AgentStepTrace[] | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");

  const handleStart = async () => {
    if (staticMode) {
      setStatusMsg(
        "当前为 GitHub Pages 静态在线演示模式（展示真实三引擎运行快照）。克隆仓库后本地运行 python -m cimopt.api.server 即可上传真实 Revit IFC 并实时驱动 QGIS 4.4 + MATLAB R2025b！"
      );
      return;
    }

    setRunning(true);
    setLiveTraces(INITIAL_STEPS.map((s) => ({ ...s })));
    setStatusMsg("正在初始化任务与 SSE 实时事件流...");

    try {
      let uploadId: string | null = null;
      if (ifcFile || siteFile) {
        const fd = new FormData();
        if (ifcFile) fd.append("ifc_file", ifcFile);
        if (siteFile) fd.append("site_file", siteFile);
        const upRes = await fetch("/api/upload", { method: "POST", body: fd });
        if (!upRes.ok) throw new Error(`上传失败: ${await upRes.text()}`);
        const upData = await upRes.json();
        uploadId = upData.upload_id;
        setStatusMsg(`已上传模型文件 (${uploadId})，正在启动三引擎状态机...`);
      }

      const runRes = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          fault_test: faultTest,
          provider,
          upload_id: uploadId,
        }),
      });
      if (!runRes.ok) throw new Error(`启动任务失败: ${await runRes.text()}`);
      const { job_id } = await runRes.json();

      const es = new EventSource(`/api/jobs/${job_id}/events`);
      es.onmessage = (e) => {
        const ev = JSON.parse(e.data);
        if (ev.type === "step_start" || ev.type === "step_done" || ev.type === "self_heal") {
          setLiveTraces((prev) => {
            if (!prev) return prev;
            return prev.map((item) => {
              if (item.step_name !== ev.step) return item;
              const existingRepairs = item.repairs || [];
              const newRepairs =
                ev.type === "self_heal"
                  ? [...existingRepairs, ev.message]
                  : ev.repairs || existingRepairs;
              return {
                ...item,
                status: ev.type === "step_start" ? "running" : ev.status,
                duration_sec: ev.duration_sec ?? item.duration_sec,
                summary: ev.type === "self_heal" ? item.summary : ev.message,
                repairs: newRepairs,
              };
            });
          });
        } else if (ev.type === "job_completed") {
          es.close();
          setRunning(false);
          setStatusMsg(`全链路闭环完成！已加载新记录 ${ev.run_id}`);
          onRunCompleted(ev.run_id);
        } else if (ev.type === "job_failed") {
          es.close();
          setRunning(false);
          setStatusMsg(`执行失败：${ev.message}`);
        }
      };
      es.onerror = () => {
        es.close();
        setRunning(false);
      };
    } catch (err) {
      setRunning(false);
      setStatusMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          <div className="surface-card mt-4 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-emerald)]" />
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  AI 空间优化指令台（支持自然语言 + 上传真实 Revit IFC / 场地 GeoJSON + SSE 实时流）
                </h2>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESET_PROMPTS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setPrompt(p.prompt);
                    setFaultTest(p.fault);
                  }}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-sky)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-sky)]"
              placeholder="输入建筑气候区、预算上限与节能目标..."
            />

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <label className="elevated-box flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs">
                <UploadCloud className="h-4 w-4 shrink-0 text-[var(--accent-sky)]" />
                <span className="truncate text-[var(--text-secondary)]">
                  {ifcFile ? `IFC: ${ifcFile.name}` : "上传 Revit .ifc (可选)"}
                </span>
                <input
                  type="file"
                  accept=".ifc"
                  className="hidden"
                  onChange={(e) => setIfcFile(e.target.files?.[0] || null)}
                />
              </label>

              <label className="elevated-box flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs">
                <FileUp className="h-4 w-4 shrink-0 text-[var(--accent-emerald)]" />
                <span className="truncate text-[var(--text-secondary)]">
                  {siteFile ? `GIS: ${siteFile.name}` : "上传场地 .geojson (可选)"}
                </span>
                <input
                  type="file"
                  accept=".geojson,.json"
                  className="hidden"
                  onChange={(e) => setSiteFile(e.target.files?.[0] || null)}
                />
              </label>

              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as typeof provider)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="mock">Mock (离线确定性)</option>
                <option value="auto">Auto (自动探测 Key)</option>
                <option value="openai">OpenAI 兼容 (DeepSeek/Qwen)</option>
                <option value="gemini">Gemini API</option>
              </select>

              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={faultTest}
                    onChange={(e) => setFaultTest(e.target.checked)}
                    className="accent-amber-500"
                  />
                  注入故障测试
                </label>

                <button
                  type="button"
                  disabled={running}
                  onClick={handleStart}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {running ? "调度中..." : "立即运行"}
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-600 dark:text-sky-300">
                {statusMsg}
              </div>
            )}

            {liveTraces && <AITaskTimeline traces={liveTraces} title="SSE 实时执行进度流" />}
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
