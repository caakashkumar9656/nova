import { memo, useEffect, useRef } from "react";
import type { NovaState } from "../types/nova";

interface LiveWaveformProps {
  state: NovaState;
  micLevel: number;
  speechLevel: number;
  accentRgb: [number, number, number];
  paused?: boolean;
}

export const LiveWaveform = memo(function LiveWaveform({
  state,
  micLevel,
  speechLevel,
  accentRgb,
  paused = false,
}: LiveWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const micRef = useRef(micLevel);
  const speechRef = useRef(speechLevel);
  const accentRef = useRef(accentRgb);

  stateRef.current = state;
  micRef.current = micLevel;
  speechRef.current = speechLevel;
  accentRef.current = accentRgb;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const barCount = 16;
    const heights = new Float32Array(barCount).fill(0.14);
    let rafId = 0;
    let t = 0;
    let alive = true;

    const drawFrame = () => {
      if (!alive) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const s = stateRef.current;
      const [r, g, b] = accentRef.current;
      const isAmber = s === "thinking";
      const cr = isAmber ? 255 : r;
      const cg = isAmber ? 176 : g;
      const cb = isAmber ? 32 : b;

      t += s === "thinking" ? 0.16 : 0.1;

      const gap = 2;
      const barW = Math.max(1.8, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const centerWeight = 1 - Math.abs((i - (barCount - 1) / 2) / ((barCount - 1) / 2)) * 0.55;
        let target = 0.12;
        if (s === "speaking") {
          const wave = Math.abs(Math.sin(t * 1.4 + i * 0.58)) * 0.7 + 0.3;
          target = (0.18 + Math.max(0.25, speechRef.current * 1.15) * wave) * centerWeight;
        } else if (s === "listening") {
          const live = Math.max(0.18, micRef.current * 1.45);
          const wave = Math.abs(Math.sin(t * 1.2 - i * 0.52)) * 0.65 + 0.35;
          target = (0.15 + live * wave) * centerWeight;
        } else if (s === "thinking") {
          const sweep = (Math.sin(t * 1.8 - i * 0.48) + 1) / 2;
          target = 0.16 + Math.pow(sweep, 2.2) * 0.62;
        } else {
          target = 0.1 + Math.sin(t * 0.45 + i * 0.5) * 0.04;
        }

        heights[i] += (target - heights[i]) * 0.24;
        const barH = Math.max(3, Math.min(h - 2, heights[i] * h));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;
        const alpha = s === "idle" ? 0.38 : 0.55 + heights[i] * 0.42;

        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 1.5);
        ctx.fill();
      }

      if (!paused) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
    };
  }, [paused]);

  return (
    <div
      title={
        state === "listening"
          ? "Live microphone waveform"
          : state === "speaking"
            ? "Voice output waveform"
            : state === "thinking"
              ? "Processing signal"
              : "Standby signal"
      }
      className="hidden h-12 shrink-0 items-center rounded-xl border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(4,14,24,0.88)] px-2.5 sm:flex"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} width={68} height={28} className="block" />
    </div>
  );
});
