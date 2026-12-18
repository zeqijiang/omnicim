import { useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { ArrowRight, Check, Download } from "lucide-react";

interface SlideToConfirmProps {
  label: string;
  confirmedLabel?: string;
  onConfirm: () => void;
}

/** Human-in-the-loop slide-to-confirm control inspired by Kokonut UI slide-to-confirm. */
export function SlideToConfirm({
  label,
  confirmedLabel = "已确认并触发下载 revit_patch.json",
  onConfirm,
}: SlideToConfirmProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [confirmed, setConfirmed] = useState(false);

  const labelOpacity = useTransform(x, [0, 140], [1, 0.15]);

  const handleDragEnd = () => {
    const trackWidth = trackRef.current?.offsetWidth ?? 260;
    const maxTravel = Math.max(80, trackWidth - 56);
    if (x.get() >= maxTravel * 0.72) {
      animate(x, maxTravel, { type: "spring", stiffness: 380, damping: 30 });
      setConfirmed(true);
      onConfirm();
      setTimeout(() => {
        animate(x, 0, { type: "spring", stiffness: 300, damping: 28 });
        setConfirmed(false);
      }, 2600);
    } else {
      animate(x, 0, { type: "spring", stiffness: 420, damping: 28 });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        ref={trackRef}
        className="relative flex h-12 min-w-[280px] flex-1 items-center overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 select-none"
      >
        <motion.div
          style={{ opacity: labelOpacity }}
          className="pointer-events-none w-full text-center text-xs font-semibold text-[var(--text-secondary)] pl-8 pr-4"
        >
          {confirmed ? confirmedLabel : label}
        </motion.div>

        <motion.div
          drag={confirmed ? false : "x"}
          dragConstraints={trackRef}
          dragElastic={0.04}
          onDragEnd={handleDragEnd}
          style={{ x }}
          whileTap={{ scale: 0.96 }}
          className="absolute left-1 flex h-10 w-10 cursor-grab items-center justify-center rounded-full bg-gradient-to-r from-emerald-500 to-sky-500 text-white shadow-md active:cursor-grabbing"
        >
          {confirmed ? <Check className="h-5 w-5" /> : <ArrowRight className="h-5 w-5" />}
        </motion.div>
      </div>

      <button
        type="button"
        onClick={onConfirm}
        className="inline-flex h-12 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-emerald)] cursor-pointer transition-colors"
      >
        <Download className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
        快捷直接下载
      </button>
    </div>
  );
}
