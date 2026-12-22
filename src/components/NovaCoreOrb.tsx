import { memo, useEffect, useRef } from "react";
import type { NovaState } from "../types/nova";

interface NovaCoreOrbProps {
  state: NovaState;
  micLevel: number;
  speechLevel: number;
  accentRgb: [number, number, number];
  paused?: boolean; // Media Focus Mode: stops Canvas rAF loop while YouTube video plays
  compact?: boolean;
  onOrbClick?: () => void;
}

interface Particle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
}

function createParticles(count: number): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      angle: (Math.PI * 2 * i) / count + Math.random() * 0.4,
      radius: 0.52 + Math.random() * 0.44,
      speed: (0.002 + Math.random() * 0.006) * (i % 2 === 0 ? 1 : -1),
      size: 1 + Math.random() * 1.8,
      alpha: 0.25 + Math.random() * 0.55,
    });
  }
  return list;
}

export const NovaCoreOrb = memo(function NovaCoreOrb({
  state,
  micLevel,
  speechLevel,
  accentRgb,
  paused = false,
  compact = false,
  onOrbClick,
}: NovaCoreOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<NovaState>(state);
  const micRef = useRef(micLevel);
  const speechRef = useRef(speechLevel);
  const accentRef = useRef<[number, number, number]>(accentRgb);

  stateRef.current = state;
  micRef.current = micLevel;
  speechRef.current = speechLevel;
  accentRef.current = accentRgb;

  useEffect(() => {
    // Smart Media Focus Mode: completely stop Canvas/rAF loop while media is playing
    if (paused) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const particles = createParticles(42);
    const barCount = 68;
    const barHeights = new Float32Array(barCount);

    let rafId = 0;
    let time = 0;
    let colorMix = 0;
    let expansionMix = 0;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      const baseR = Math.min(w, h) * 0.31;

      ctx.clearRect(0, 0, w, h);

      const curState = stateRef.current;
      const dt = prefersReduced ? 0.004 : curState === "thinking" ? 0.045 : 0.018;
      time += dt;

      const targetColorMix = curState === "thinking" ? 0.78 : 0;
      colorMix += (targetColorMix - colorMix) * 0.08;

      const targetExpansion =
        curState === "listening"
          ? 0.14 + micRef.current * 0.12
          : curState === "speaking"
            ? 0.06 + speechRef.current * 0.09
            : curState === "thinking"
              ? 0.04
              : Math.sin(time * 1.4) * 0.025;
      expansionMix += (targetExpansion - expansionMix) * 0.12;

      const [ar, ag, ab] = accentRef.current;
      // Blend toward warm amber during thinking
      const rVal = Math.round(ar + (255 - ar) * colorMix);
      const gVal = Math.round(ag + (176 - ag) * colorMix);
      const bVal = Math.round(ab + (32 - ab) * colorMix);
      const rgba = (a: number) => `rgba(${rVal}, ${gVal}, ${bVal}, ${a})`;
      const primaryRgba = (a: number) => `rgba(${ar}, ${ag}, ${ab}, ${a})`;

      const dynamicR = baseR * (1 + expansionMix);

      // 1. Soft atmospheric radial halo
      const haloGrad = ctx.createRadialGradient(
        cx,
        cy,
        dynamicR * 0.08,
        cx,
        cy,
        dynamicR * 1.65
      );
      haloGrad.addColorStop(0, rgba(curState === "speaking" ? 0.34 : 0.22));
      haloGrad.addColorStop(0.38, rgba(curState === "listening" ? 0.15 : 0.09));
      haloGrad.addColorStop(0.68, primaryRgba(0.03));
      haloGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, dynamicR * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // 2. Listening expanding radar pulse waves
      if (curState === "listening") {
        for (let p = 0; p < 3; p++) {
          const progress = (time * 0.9 + p / 3) % 1;
          const pr = baseR * (0.9 + progress * 0.72);
          ctx.strokeStyle = primaryRgba((1 - progress) * 0.48);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, pr, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 3. Radial equalizer bars
      const innerBarR = dynamicR * 0.72;
      for (let i = 0; i < barCount; i++) {
        const theta = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        let targetBar = 0.08;

        if (curState === "speaking") {
          const wave =
            Math.abs(Math.sin(theta * 6 + time * 8)) * 0.55 +
            Math.abs(Math.cos(theta * 11 - time * 10)) * 0.45;
          targetBar = 0.14 + wave * (0.45 + speechRef.current * 0.75);
        } else if (curState === "listening") {
          const live = Math.max(0.18, micRef.current * 1.4);
          const wave = Math.abs(Math.sin(theta * 8 - time * 6)) * 0.55 + 0.45;
          targetBar = 0.12 + wave * live * 0.82;
        } else if (curState === "thinking") {
          const sweep = (Math.sin(theta * 3 - time * 5) + 1) / 2;
          targetBar = 0.1 + Math.pow(sweep, 3) * 0.52;
        } else {
          targetBar = 0.06 + (Math.sin(theta * 4 + time * 1.8) + 1) * 0.045;
        }

        barHeights[i] += (targetBar - barHeights[i]) * 0.22;
        const barLen = baseR * 0.28 * barHeights[i];

        const x1 = cx + Math.cos(theta) * innerBarR;
        const y1 = cy + Math.sin(theta) * innerBarR;
        const x2 = cx + Math.cos(theta) * (innerBarR + barLen);
        const y2 = cy + Math.sin(theta) * (innerBarR + barLen);

        ctx.strokeStyle =
          curState === "thinking" && i % 2 === 0
            ? primaryRgba(0.35 + barHeights[i] * 0.5)
            : rgba(0.28 + barHeights[i] * 0.65);
        ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.25;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // 4. High-speed sweep arcs while thinking
      if (curState === "thinking") {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(time * 2.8);
        ctx.strokeStyle = "rgba(255, 176, 32, 0.85)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 1.09, -0.5, 0.95);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 1.09, Math.PI - 0.5, Math.PI + 0.7);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Orbiting telemetry particles
      const speedMult =
        curState === "thinking"
          ? 3.8
          : curState === "speaking"
            ? 2.1
            : curState === "listening"
              ? 1.8
              : 0.7;

      for (const p of particles) {
        if (!prefersReduced) {
          p.angle += p.speed * speedMult;
        }
        const pr = dynamicR * (p.radius + (curState === "thinking" ? 0.14 : 0.25));
        const px = cx + Math.cos(p.angle) * pr;
        const py = cy + Math.sin(p.angle) * pr;

        ctx.fillStyle = rgba(p.alpha * (curState === "idle" ? 0.55 : 0.88));
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Central plasma core
      const coreScale =
        curState === "speaking"
          ? 0.34 + speechRef.current * 0.14
          : curState === "listening"
            ? 0.32 + micRef.current * 0.1
            : curState === "thinking"
              ? 0.3 + Math.sin(time * 5) * 0.04
              : 0.29 + Math.sin(time * 1.8) * 0.025;

      const coreR = baseR * coreScale;
      const coreGrad = ctx.createRadialGradient(
        cx,
        cy,
        coreR * 0.05,
        cx,
        cy,
        coreR * 1.65
      );
      coreGrad.addColorStop(0, "#ffffff");
      coreGrad.addColorStop(0.24, rgba(0.95));
      coreGrad.addColorStop(0.55, rgba(0.42));
      coreGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 1.65, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = rgba(curState === "speaking" ? 0.95 : 0.72);
      ctx.lineWidth = curState === "speaking" ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (0.46 + expansionMix * 0.4), 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [paused]);

  const outerSpinClass =
    state === "thinking"
      ? "animate-nova-spin-fast"
      : state === "listening" || state === "speaking"
        ? "animate-nova-spin-med"
        : "animate-nova-spin-slow";
  const reverseSpinClass =
    state === "thinking" ? "animate-nova-spin-reverse-fast" : "animate-nova-spin-reverse";

  const sizeClass = compact
    ? "h-[240px] w-[240px] sm:h-[290px] sm:w-[290px] lg:h-[320px] lg:w-[320px]"
    : "h-[270px] w-[270px] sm:h-[320px] sm:w-[320px] lg:h-[380px] lg:w-[380px]";

  const ringStroke = state === "thinking" ? "var(--nova-amber)" : "var(--nova-accent)";

  return (
    <button
      type="button"
      onClick={onOrbClick}
      aria-label={
        state === "listening"
          ? "Pause listening"
          : state === "speaking"
            ? "Interrupt speech"
            : "Resume voice command"
      }
      className={`group relative ${sizeClass} flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)]/60`}
    >
      {/* Layer 1: Static degree tick ring */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        viewBox="0 0 400 400"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="200" cy="200" r="192" stroke={ringStroke} strokeWidth="0.8" strokeOpacity="0.55" />
        {Array.from({ length: 48 }).map((_, idx) => {
          const angle = (idx * 360) / 48;
          const isMajor = idx % 6 === 0;
          return (
            <line
              key={idx}
              x1="200"
              y1={isMajor ? "12" : "18"}
              x2="200"
              y2={isMajor ? "26" : "24"}
              stroke={ringStroke}
              strokeWidth={isMajor ? "1.6" : "0.9"}
              transform={`rotate(${angle} 200 200)`}
            />
          );
        })}
      </svg>

      {/* Layer 2: Rotating segmented precision arc ring */}
      <svg
        className={`pointer-events-none absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)] ${outerSpinClass}`}
        viewBox="0 0 360 360"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="180"
          cy="180"
          r="158"
          stroke={ringStroke}
          strokeWidth="2.2"
          strokeOpacity="0.72"
          strokeDasharray="78 46 24 46 110 46"
          strokeLinecap="round"
        />
        <circle
          cx="180"
          cy="180"
          r="146"
          stroke="var(--nova-accent)"
          strokeWidth="1"
          strokeOpacity="0.38"
          strokeDasharray="4 14"
        />
      </svg>

      {/* Layer 3: Counter-rotating beveled tech ring */}
      <svg
        className={`pointer-events-none absolute inset-10 h-[calc(100%-5rem)] w-[calc(100%-5rem)] ${reverseSpinClass}`}
        viewBox="0 0 300 300"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="150"
          cy="150"
          r="122"
          stroke={ringStroke}
          strokeWidth="1.5"
          strokeOpacity="0.58"
          strokeDasharray="36 22 8 22"
        />
        <circle
          cx="150"
          cy="150"
          r="102"
          stroke="var(--nova-accent)"
          strokeWidth="3"
          strokeOpacity="0.4"
          strokeDasharray="12 32"
        />
        <path
          d="M150 20L155 32H145L150 20Z M150 280L155 268H145L150 280Z M20 150L32 145V155L20 150Z M280 150L268 145V155L280 150Z"
          fill={ringStroke}
          fillOpacity="0.72"
        />
      </svg>

      {/* Layer 4: Inner breathing hexagonal iris */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full animate-nova-breathe"
        viewBox="0 0 400 400"
        fill="none"
        aria-hidden="true"
      >
        <polygon
          points="200,132 259,166 259,234 200,268 141,234 141,166"
          stroke={ringStroke}
          strokeWidth="0.9"
          strokeOpacity="0.34"
        />
      </svg>

      {/* Layer 5: Canvas equalizer + core (paused automatically during Media Focus Mode) */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none relative z-10 h-full w-full"
        aria-hidden="true"
      />

      {/* Subtle paused core ring shown when Canvas loop pauses in Media Focus Mode */}
      {paused && (
        <div
          className="pointer-events-none absolute h-20 w-20 rounded-full border-2"
          style={{
            borderColor: "var(--nova-accent)",
            background: "radial-gradient(circle, rgba(var(--nova-accent-rgb), 0.35), transparent 72%)",
          }}
          aria-hidden="true"
        />
      )}
    </button>
  );
});
