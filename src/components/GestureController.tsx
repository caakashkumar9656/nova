import { memo, useEffect, useRef, useState } from "react";
import { Hand, X } from "lucide-react";

export type AirGesture =
  | "OPEN_PALM"
  | "PINCH"
  | "SWIPE_LEFT"
  | "SWIPE_RIGHT"
  | "THUMBS_OR_PEACE"
  | "CLOSED_FIST";

interface GestureControllerProps {
  enabled: boolean;
  onGesture: (gesture: AirGesture) => void;
  onDisable: () => void;
  onLog?: (tag: string, message: string) => void;
}

interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist(a: LandmarkPoint, b: LandmarkPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function classifyStaticGesture(lm: LandmarkPoint[]): AirGesture | null {
  const wrist = lm[0];
  const palmSize = Math.max(0.05, dist(wrist, lm[9]));

  const isExtended = (tipIdx: number, pipIdx: number) =>
    dist(wrist, lm[tipIdx]) > dist(wrist, lm[pipIdx]) + palmSize * 0.14;

  const indexUp = isExtended(8, 6);
  const middleUp = isExtended(12, 10);
  const ringUp = isExtended(16, 14);
  const pinkyUp = isExtended(20, 18);
  const thumbUp = dist(lm[4], lm[5]) > palmSize * 0.62 && lm[4].y < lm[3].y;

  // Pinch: thumb tip #4 close to index tip #8
  if (dist(lm[4], lm[8]) < palmSize * 0.34 && (middleUp || ringUp)) {
    return "PINCH";
  }

  // Closed fist: all 4 main fingers curled
  if (!indexUp && !middleUp && !ringUp && !pinkyUp && !thumbUp) {
    return "CLOSED_FIST";
  }

  // Thumbs up or Peace (V-sign)
  if ((thumbUp && !indexUp && !middleUp && !ringUp && !pinkyUp) || (indexUp && middleUp && !ringUp && !pinkyUp)) {
    return "THUMBS_OR_PEACE";
  }

  // Open palm: all 4 fingers extended
  if (indexUp && middleUp && ringUp && pinkyUp) {
    return "OPEN_PALM";
  }

  return null;
}

export const GestureController = memo(function GestureController({
  enabled,
  onGesture,
  onDisable,
  onLog,
}: GestureControllerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const onGestureRef = useRef(onGesture);
  const onLogRef = useRef(onLog);
  onGestureRef.current = onGesture;
  onLogRef.current = onLog;

  const [status, setStatus] = useState<"idle" | "loading" | "active" | "error">("idle");
  const [statusText, setStatusText] = useState("STANDBY");
  const [lastGesture, setLastGesture] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setStatus("idle");
      setLastGesture(null);
      return;
    }

    let alive = true;
    let rafId = 0;
    let stream: MediaStream | null = null;
    let landmarker: {
      detectForVideo: (video: HTMLVideoElement, tsMs: number) => { landmarks?: LandmarkPoint[][] };
      close: () => void;
    } | null = null;

    const lastFiredRef: Record<string, number> = {};
    let prevWristX: number | null = null;
    let prevSwipeTs = 0;

    const emitGesture = (g: AirGesture, label: string, cooldownMs = 1300) => {
      const now = Date.now();
      if (now - (lastFiredRef[g] ?? 0) < cooldownMs) return;
      lastFiredRef[g] = now;
      setLastGesture(label);
      onGestureRef.current(g);
    };

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (landmarker) {
        try {
          landmarker.close();
        } catch {
          // Ignore close errors
        }
        landmarker = null;
      }
    };

    (async () => {
      setStatus("loading");
      setStatusText("LOADING VISION...");
      onLogRef.current?.("GESTURE", "LAZY-LOADING MEDIAPIPE...");

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera unavailable in this browser.");
        }

        // Request webcam permission ONLY after user explicitly clicked GESTURES
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: "user" },
          audio: false,
        });

        if (!alive) {
          cleanup();
          return;
        }

        const video = videoRef.current;
        if (!video) {
          cleanup();
          return;
        }
        video.srcObject = stream;
        await video.play();

        // Dynamically import MediaPipe Tasks Vision only when toggled ON
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );
        landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
          },
          runningMode: "VIDEO",
          numHands: 1,
        });

        if (!alive) {
          cleanup();
          return;
        }

        setStatus("active");
        setStatusText("TRACKING");
        onLogRef.current?.("GESTURE", "CAMERA AIR-GESTURES LIVE");

        let lastVideoTime = -1;
        const loop = () => {
          if (!alive || !videoRef.current || !landmarker) return;

          const v = videoRef.current;
          const canvas = overlayRef.current;
          if (v.readyState >= 2 && v.currentTime !== lastVideoTime) {
            lastVideoTime = v.currentTime;
            const nowMs = performance.now();
            const res = landmarker.detectForVideo(v, nowMs);
            const hand = res.landmarks?.[0];

            if (canvas) {
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                if (hand && hand.length === 21) {
                  // Mirror X coordinate so preview feels natural
                  ctx.strokeStyle = "rgba(0, 240, 255, 0.85)";
                  ctx.lineWidth = 1.6;
                  for (const [a, b] of HAND_CONNECTIONS) {
                    const p1 = hand[a];
                    const p2 = hand[b];
                    ctx.beginPath();
                    ctx.moveTo((1 - p1.x) * canvas.width, p1.y * canvas.height);
                    ctx.lineTo((1 - p2.x) * canvas.width, p2.y * canvas.height);
                    ctx.stroke();
                  }
                  ctx.fillStyle = "#ffffff";
                  for (const p of hand) {
                    ctx.beginPath();
                    ctx.arc((1 - p.x) * canvas.width, p.y * canvas.height, 2.2, 0, Math.PI * 2);
                    ctx.fill();
                  }
                }
              }
            }

            if (hand && hand.length === 21) {
              const wristX = 1 - hand[0].x; // Mirrored left->right in screen space
              if (prevWristX !== null) {
                const dx = wristX - prevWristX;
                const dt = nowMs - prevSwipeTs;
                if (Math.abs(dx) > 0.14 && dt < 220) {
                  if (dx > 0) {
                    emitGesture("SWIPE_RIGHT", "SWIPE RIGHT", 900);
                  } else {
                    emitGesture("SWIPE_LEFT", "SWIPE LEFT", 900);
                  }
                  prevWristX = wristX;
                  prevSwipeTs = nowMs;
                } else if (dt > 120) {
                  prevWristX = wristX;
                  prevSwipeTs = nowMs;
                }
              } else {
                prevWristX = wristX;
                prevSwipeTs = nowMs;
              }

              const staticG = classifyStaticGesture(hand);
              if (staticG === "OPEN_PALM") emitGesture("OPEN_PALM", "OPEN PALM", 1800);
              else if (staticG === "PINCH") emitGesture("PINCH", "PINCH", 1200);
              else if (staticG === "CLOSED_FIST") emitGesture("CLOSED_FIST", "FIST MUTE", 1400);
              else if (staticG === "THUMBS_OR_PEACE") emitGesture("THUMBS_OR_PEACE", "THEME / OK", 1600);
            } else {
              prevWristX = null;
            }
          }

          rafId = requestAnimationFrame(loop);
        };

        rafId = requestAnimationFrame(loop);
      } catch (err) {
        if (!alive) return;
        const msg = err instanceof Error ? err.message : "Gesture tracking failed.";
        setStatus("error");
        setStatusText("CAMERA DENIED / ERR");
        onLogRef.current?.("ERROR", msg.slice(0, 26).toUpperCase());
        cleanup();
      }
    })();

    return () => {
      alive = false;
      cleanup();
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      aria-label="Webcam air-gesture preview"
      className="nova-glass fixed right-4 top-20 z-30 w-44 overflow-hidden rounded-xl border border-[rgba(var(--nova-accent-rgb),0.45)] p-1.5"
    >
      <div className="mb-1 flex items-center justify-between px-1 font-mono text-[9px] tracking-[0.12em]">
        <span className="flex items-center gap-1 text-[var(--nova-accent)]">
          <Hand className="h-3 w-3" />
          <span>{status === "active" ? "LIVE" : statusText}</span>
        </span>
        <button
          type="button"
          onClick={onDisable}
          aria-label="Disable webcam gestures"
          className="rounded p-0.5 text-[var(--nova-muted)] hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      <div className="relative h-24 w-full overflow-hidden rounded-lg bg-[#020812]">
        <video
          ref={videoRef}
          muted
          playsInline
          className="h-full w-full -scale-x-100 object-cover opacity-35"
        />
        <canvas
          ref={overlayRef}
          width={168}
          height={96}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#020812]/80 font-mono text-[9px] text-[var(--nova-accent)]">
            INITIALIZING...
          </div>
        )}
        {status === "error" && (
          <div className="absolute inset-0 flex items-center justify-center bg-rose-950/80 px-2 text-center font-mono text-[9px] text-rose-200">
            Camera unavailable
          </div>
        )}
      </div>

      <div className="mt-1 flex items-center justify-between px-1 font-mono text-[9px] text-[var(--nova-muted)]">
        <span className="truncate">{lastGesture || "Palm · Pinch · Swipe · Fist"}</span>
      </div>
    </div>
  );
});
