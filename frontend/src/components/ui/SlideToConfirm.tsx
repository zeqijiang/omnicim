import { useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { ArrowRight, Check, Download } from "lucide-react";

interface SlideToConfirmProps {
  label: string;
  confirmedLabel?: string;
  onConfirm: () => void;
}

/** Tactile warm slide-to-confirm control for Revit parameter export. */
export function SlideToConfirm({
  label,
  confirmedLabel = "已确认，正在下载 revit_patch.json",
  onConfirm,
}: SlideToConfirmProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [confirmed, setConfirmed] = useState(false);

  const labelOpacity = useTransform(x, [0, 140], [1, 0.2]);

  const handleDragEnd = () => {
    const trackWidth = trackRef.current?.offsetWidth ?? 260;
    const maxTravel = Math.max(80, trackWidth - 52);
    if (x.get() >= maxTravel * 0.72) {
      animate(x, maxTravel, { type: "spring", stiffness: 360, damping: 30 });
      setConfirmed(true);
      onConfirm();
      setTimeout(() => {
        animate(x, 0, { type: "spring", stiffness: 280, damping: 28 });
        setConfirmed(false);
      }, 2400);
    } else {
      animate(x, 0, { type: "spring", stiffness: 400, damping: 28 });
    }
  };

  return (
    <div className="space-y-2">
      <div
        ref={trackRef}
        className="relative flex h-11 w-full min-w-0 items-center overflow-hidden rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1 select-none"
      >
        <motion.div
          style={{ opacity: labelOpacity }}
          className="pointer-events-none w-full text-center text-xs font-medium text-[var(--text-secondary)] pl-9 pr-4"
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
          className="absolute left-1 flex h-9 w-9 cursor-grab items-center justify-center rounded-full bg-[var(--accent-primary)] text-white shadow-sm active:cursor-grabbing"
        >
          {confirmed ? <Check className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
        </motion.div>
      </div>

      <button
        type="button"
        onClick={onConfirm}
        className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
      >
        <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
        直接下载
      </button>
    </div>
  );
}
