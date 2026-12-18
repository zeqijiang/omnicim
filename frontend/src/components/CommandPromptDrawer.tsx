import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FileUp, Play, UploadCloud, X } from "lucide-react";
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
    label: "西安教学楼 · 常规改造",
    prompt: "针对西安校园教学楼，在增量改造成本不超过260元/m2的前提下，结合周边建筑遮挡优化各朝向窗墙比、保温与外遮阳，目标综合节能15%以上。",
    fault: false,
  },
  {
    label: "哈尔滨严寒 · 地图故障测试",
    prompt: "针对哈尔滨校园教学楼，预算不超过260元/m2，结合周边建筑遮挡优化围护结构，目标综合节能16%以上。",
    fault: true,
  },
  {
    label: "上海夏热冬冷 · 紧预算权衡",
    prompt: "针对上海教学楼，预算不超过105元/m2，目标综合节能16%以上，兼顾能耗与成本。",
    fault: true,
  },
];

const INITIAL_STEPS: AgentStepTrace[] = [
  { step_name: "PARSE_INTENT", status: "pending", duration_sec: 0, summary: "等待开始..." },
  { step_name: "BIM_EXTRACT", status: "pending", duration_sec: 0, summary: "等待读取 IFC..." },
  { step_name: "GIS_SITE_ANALYSIS", status: "pending", duration_sec: 0, summary: "等待 QGIS 空间分析..." },
  { step_name: "MATLAB_OPTIMIZE", status: "pending", duration_sec: 0, summary: "等待 MATLAB 求解..." },
  { step_name: "BUILD_REVIT_PATCH", status: "pending", duration_sec: 0, summary: "等待生成更新文件..." },
  { step_name: "GROUNDED_REPORT", status: "pending", duration_sec: 0, summary: "等待核验结果..." },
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
        "当前为在线展示版，使用真实离线快照。如需上传自己的 Revit .ifc 图纸实时计算，请在本地启动 python -m cimopt.api.server。"
      );
      return;
    }

    setRunning(true);
    setLiveTraces(INITIAL_STEPS.map((s) => ({ ...s })));
    setStatusMsg("正在连接实时计算引擎...");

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
        setStatusMsg("文件上传成功，正在调度三引擎分析...");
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
      if (!runRes.ok) throw new Error(`启动失败: ${await runRes.text()}`);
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
          setStatusMsg("分析完成，已自动打开新报告。");
          onRunCompleted(ev.run_id);
          onClose();
        } else if (ev.type === "job_failed") {
          es.close();
          setRunning(false);
          setStatusMsg(`运行中止：${ev.message}`);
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
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="surface-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">新建建筑节能分析</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  输入改造目标与预算，可选上传你自己的 Revit .ifc 与场地 .geojson 文件
                </p>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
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
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              placeholder="描述你的城市、改造预算和期望节能幅度..."
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="elevated-box flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs hover:border-[var(--accent-primary)]">
                <UploadCloud className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                <span className="truncate text-[var(--text-secondary)]">
                  {ifcFile ? `已选 IFC：${ifcFile.name}` : "上传 Revit .ifc 模型（可选）"}
                </span>
                <input
                  type="file"
                  accept=".ifc"
                  className="hidden"
                  onChange={(e) => setIfcFile(e.target.files?.[0] || null)}
                />
              </label>

              <label className="elevated-box flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs hover:border-[var(--accent-primary)]">
                <FileUp className="h-4 w-4 shrink-0 text-[var(--accent-sage)]" />
                <span className="truncate text-[var(--text-secondary)]">
                  {siteFile ? `已选场地：${siteFile.name}` : "上传场地 .geojson（可选）"}
                </span>
                <input
                  type="file"
                  accept=".geojson,.json"
                  className="hidden"
                  onChange={(e) => setSiteFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as typeof provider)}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                >
                  <option value="mock">离线确定性解析</option>
                  <option value="auto">自动检测模型 Key</option>
                  <option value="openai">OpenAI 兼容 (DeepSeek/Qwen)</option>
                  <option value="gemini">Gemini API</option>
                </select>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={faultTest}
                    onChange={(e) => setFaultTest(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  模拟异常图纸与地图
                </label>
              </div>

              <button
                type="button"
                disabled={running}
                onClick={handleStart}
                className="btn-warm-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                {running ? "正在计算..." : "开始分析"}
              </button>
            </div>

            {statusMsg && (
              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                {statusMsg}
              </div>
            )}

            {liveTraces && <AITaskTimeline traces={liveTraces} title="实时计算进度" />}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
