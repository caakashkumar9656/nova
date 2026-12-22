export type SfxType =
  | "unlock"
  | "wake"
  | "listen"
  | "lock"
  | "tick"
  | "notify"
  | "error"
  | "gesture";

const SFX_STORAGE_KEY = "nova_sfx_enabled";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!sharedCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function loadSfxEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem(SFX_STORAGE_KEY);
    if (saved === "false") return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function saveSfxEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SFX_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Plays a lightweight synthesized futuristic HUD tone using pure Web Audio oscillators.
 * Zero external files, instant playback, respects both SFX toggle and Mute state.
 */
export function playSfx(type: SfxType, options?: { sfxEnabled?: boolean; muted?: boolean }): void {
  const sfxEnabled = options?.sfxEnabled ?? loadSfxEnabled();
  if (!sfxEnabled || options?.muted) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    const scheduleTone = (
      freqStart: number,
      freqEnd: number,
      startOffset: number,
      duration: number,
      wave: OscillatorType = "sine",
      peakGain = 0.045
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freqStart, now + startOffset);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, freqEnd),
          now + startOffset + duration
        );
      }

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(peakGain, now + startOffset + Math.min(0.018, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (type) {
      case "unlock":
        // Ascending holographic boot chord
        scheduleTone(392.0, 523.25, 0.0, 0.14, "triangle", 0.04);
        scheduleTone(523.25, 659.25, 0.08, 0.16, "sine", 0.045);
        scheduleTone(783.99, 1046.5, 0.17, 0.22, "sine", 0.04);
        break;
      case "wake":
      case "listen":
        // Crisp two-step wake ping
        scheduleTone(587.33, 740.0, 0.0, 0.09, "sine", 0.036);
        scheduleTone(880.0, 1174.66, 0.075, 0.12, "sine", 0.03);
        break;
      case "lock":
        // Command lock click-thrum
        scheduleTone(640.0, 880.0, 0.0, 0.055, "triangle", 0.032);
        scheduleTone(1280.0, 1020.0, 0.04, 0.06, "sine", 0.018);
        break;
      case "tick":
        // Subtle processing tick
        scheduleTone(980.0, 1240.0, 0.0, 0.035, "sine", 0.018);
        break;
      case "notify":
        // Soft harmonic notification ping
        scheduleTone(783.99, 783.99, 0.0, 0.11, "sine", 0.035);
        scheduleTone(1046.5, 1174.66, 0.08, 0.18, "sine", 0.03);
        break;
      case "gesture":
        // Airy glass swipe chirp
        scheduleTone(520.0, 960.0, 0.0, 0.09, "sine", 0.03);
        break;
      case "error":
        // Low double warning pulse
        scheduleTone(220.0, 165.0, 0.0, 0.12, "sawtooth", 0.025);
        scheduleTone(185.0, 130.0, 0.14, 0.15, "sawtooth", 0.022);
        break;
    }
  } catch {
    // Never interrupt app interactions due to audio policy restrictions
  }
}
