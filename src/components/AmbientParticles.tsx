import { memo, useEffect, useRef } from "react";

interface AmbientParticlesProps {
  accentRgb: [number, number, number];
  paused?: boolean;
}

interface AmbientDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
}

export const AmbientParticles = memo(function AmbientParticles({
  accentRgb,
  paused = false,
}: AmbientParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentRef = useRef(accentRgb);
  accentRef.current = accentRgb;

  useEffect(() => {
    if (paused) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const count = 42;
    let w = window.innerWidth;
    let h = window.innerHeight;
    canvas.width = w;
    canvas.height = h;

    const dots: AmbientDot[] = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.08 - Math.random() * 0.18,
      r: 0.9 + Math.random() * 1.4,
      a: 0.12 + Math.random() * 0.34,
    }));

    const onResize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
    };
    window.addEventListener("resize", onResize, { passive: true });

    let rafId = 0;
    let alive = true;

    const render = () => {
      if (!alive) return;
      ctx.clearRect(0, 0, w, h);
      const [r, g, b] = accentRef.current;

      for (const d of dots) {
        d.x += d.vx;
        d.y += d.vy;
        if (d.y < -6) {
          d.y = h + 6;
          d.x = Math.random() * w;
        }
        if (d.x < -6) d.x = w + 6;
        if (d.x > w + 6) d.x = -6;

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${d.a})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [paused]);

  if (paused) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-75"
    />
  );
});
