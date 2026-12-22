import { useState } from "react";
import type { FormEvent } from "react";
import { Eye, EyeOff, Lock, ArrowRight, ShieldAlert } from "lucide-react";

interface LockScreenProps {
  onUnlocked: (token: string) => void;
}

export function LockScreen({ onUnlocked }: LockScreenProps) {
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed || isVerifying) return;

    setIsVerifying(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: trimmed }),
      });

      const data = (await response.json()) as {
        verified?: boolean;
        token?: string;
        error?: string;
      };

      if (!response.ok || !data.verified || !data.token) {
        setError(data.error || "Access denied. Invalid authorization passcode.");
        setShakeKey((prev) => prev + 1);
        setPasscode("");
        return;
      }

      onUnlocked(data.token);
    } catch {
      setError("Unable to reach authorization server. Please try again.");
      setShakeKey((prev) => prev + 1);
    } finally {
      setIsVerifying(false);
    }
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden nova-grid-bg px-6 py-12">
      {/* Ambient rotating geometric reticle behind the lock terminal */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        aria-hidden="true"
      >
        <svg
          className="h-[680px] w-[680px] max-w-[140vw] text-[#00f0ff]/[0.09] animate-nova-spin-slow"
          viewBox="0 0 600 600"
          fill="none"
        >
          <circle cx="300" cy="300" r="275" stroke="currentColor" strokeWidth="1" strokeDasharray="6 14" />
          <circle cx="300" cy="300" r="245" stroke="currentColor" strokeWidth="0.75" strokeDasharray="90 36 20 36" />
          <circle cx="300" cy="300" r="210" stroke="currentColor" strokeWidth="0.75" />
          <path d="M300 12V48M300 552V588M12 300H48M552 300H588" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <svg
          className="absolute h-[520px] w-[520px] max-w-[115vw] text-[#00f0ff]/[0.07] animate-nova-spin-reverse"
          viewBox="0 0 500 500"
          fill="none"
        >
          <circle cx="250" cy="250" r="190" stroke="currentColor" strokeWidth="1.2" strokeDasharray="40 28 8 28" />
          <circle cx="250" cy="250" r="158" stroke="currentColor" strokeWidth="0.75" strokeDasharray="4 10" />
        </svg>
      </div>

      {/* Subtle corner brackets framing the viewport */}
      <div className="pointer-events-none fixed inset-5 hidden sm:block" aria-hidden="true">
        <div className="absolute left-0 top-0 h-8 w-8 border-l border-t border-[#00f0ff]/35" />
        <div className="absolute right-0 top-0 h-8 w-8 border-r border-t border-[#00f0ff]/35" />
        <div className="absolute bottom-0 left-0 h-8 w-8 border-b border-l border-[#00f0ff]/35" />
        <div className="absolute bottom-0 right-0 h-8 w-8 border-b border-r border-[#00f0ff]/35" />
      </div>

      <div
        key={shakeKey}
        className={`relative z-10 w-full max-w-md nova-glass rounded-xl p-8 sm:p-10 ${
          shakeKey > 0 && error ? "animate-nova-shake border-rose-500/45" : ""
        }`}
      >
        {/* Top corner precision accents */}
        <div className="pointer-events-none absolute -left-px -top-px h-4 w-4 border-l-2 border-t-2 border-[#00f0ff]" />
        <div className="pointer-events-none absolute -right-px -top-px h-4 w-4 border-r-2 border-t-2 border-[#00f0ff]" />
        <div className="pointer-events-none absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-[#00f0ff]" />
        <div className="pointer-events-none absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-[#00f0ff]" />

        <div className="mb-8 flex flex-col items-center text-center">
          <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-full border border-[#00f0ff]/45 bg-[#00f0ff]/[0.06] shadow-[0_0_28px_rgba(0,240,255,0.2)]">
            <div className="absolute inset-1.5 rounded-full border border-dashed border-[#00f0ff]/35 animate-nova-spin-slow" />
            <Lock className="h-6 w-6 text-[#00f0ff]" strokeWidth={1.8} />
          </div>

          <p className="font-mono text-[11px] tracking-[0.22em] text-[#00f0ff]/85">
            SYSTEM LOCKED // AUTHORIZATION REQUIRED
          </p>

          <h1
            className="mt-3 text-4xl font-semibold tracking-[0.18em] text-[#e6f7ff]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            N.O.V.A.
          </h1>
          <p className="mt-1.5 text-sm text-[#8bb3c9]">
            Neural Omni-Virtual Assistant
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="nova-passcode"
              className="mb-2 block text-xs font-medium tracking-wider text-[#8bb3c9]"
            >
              Authorization Passcode
            </label>
            <div className="relative">
              <input
                id="nova-passcode"
                type={showPasscode ? "text" : "password"}
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter creator passcode"
                autoFocus
                autoComplete="current-password"
                disabled={isVerifying}
                className="w-full rounded-lg border border-[#00f0ff]/40 bg-[#030a13]/90 py-3.5 pl-4 pr-12 font-mono text-sm tracking-widest text-[#e6f7ff] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#4e7287] shadow-[0_0_18px_rgba(0,240,255,0.12),inset_0_0_14px_rgba(0,240,255,0.06)] transition-all duration-200 focus:border-[#00f0ff] focus:outline-none focus:shadow-[0_0_26px_rgba(0,240,255,0.28),inset_0_0_16px_rgba(0,240,255,0.1)]"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#7da6bd] transition-colors hover:text-[#00f0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f0ff]"
              >
                {showPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying || !passcode.trim()}
            className="group flex w-full items-center justify-center gap-2.5 rounded-lg border border-[#00f0ff]/80 bg-[#00f0ff]/15 px-5 py-3 text-sm font-semibold tracking-wider text-[#e6f7ff] shadow-[0_0_22px_rgba(0,240,255,0.22)] transition-all duration-200 hover:bg-[#00f0ff]/25 hover:shadow-[0_0_32px_rgba(0,240,255,0.38)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f0ff] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
            style={{ fontFamily: "var(--font-display)" }}
          >
            <span>{isVerifying ? "Verifying..." : "Unlock System"}</span>
            <ArrowRight className="h-4 w-4 text-[#00f0ff] transition-transform duration-200 group-hover:translate-x-0.5" />
          </button>
        </form>

        <p className="mt-7 text-center text-xs text-[#61869c]">
          Restricted access · Exclusive terminal for C.A. Akash Kumar
        </p>
      </div>

      {/* Requested corner watermark */}
      <footer className="pointer-events-none fixed bottom-4 left-5 z-10 font-mono text-[10px] tracking-[0.2em] text-[#5c8299]/80">
        N.O.V.A. // BUILT FOR C.A. AKASH KUMAR
      </footer>
    </div>
  );
}
