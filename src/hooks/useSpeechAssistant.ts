import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceLang } from "../types/nova";
import { playSfx } from "../utils/sfxEngine";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

interface UseSpeechAssistantOptions {
  active: boolean; // True when unlocked and booted
  handsFreeEnabled: boolean; // User toggle (ON by default)
  isBusy: boolean; // True while thinking/fetching response
  mediaCommandMode?: boolean; // True while a song/video is playing
  muted: boolean;
  recognitionLang: VoiceLang;
  /** Called immediately on live INTERIM text (do NOT wait for isFinal). Return true if a command fired & session should reset. */
  onInterimCommandCheck?: (transcript: string) => boolean;
  /** Called on final phrase or after the custom 900ms interim silence timer. */
  onFinalTranscript: (transcript: string) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onListeningChange: (listening: boolean) => void;
}

const MALAYALAM_REGEX = /[\u0D00-\u0D7F]/;

export function containsMalayalam(text: string): boolean {
  return MALAYALAM_REGEX.test(text);
}

function selectMalayalamVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  return (
    voices.find((v) => v.lang.toLowerCase() === "ml-in") ||
    voices.find((v) => v.lang.toLowerCase().startsWith("ml")) ||
    voices.find((v) => /malayalam|മലയാളം/i.test(v.name)) ||
    null
  );
}

function selectEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const preferredNames = [
    "Google UK English Male",
    "Daniel",
    "Arthur",
    "Oliver",
    "George",
    "Microsoft George",
    "Microsoft Ryan",
    "Google US English",
  ];

  for (const name of preferredNames) {
    const found = voices.find((v) => v.name.includes(name));
    if (found) return found;
  }

  return (
    voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ||
    null
  );
}

export function playHudChime(type: "unlock" | "listen" | "notify", muted: boolean): void {
  playSfx(type, { muted });
}

export function useSpeechAssistant({
  active,
  handsFreeEnabled,
  isBusy,
  mediaCommandMode = false,
  muted,
  recognitionLang,
  onInterimCommandCheck,
  onFinalTranscript,
  onSpeakingChange,
  onListeningChange,
}: UseSpeechAssistantOptions) {
  const [interimTranscript, setInterimTranscript] = useState("");
  const [liveHeard, setLiveHeard] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [speechLevel, setSpeechLevel] = useState(0);
  const [micLevel, setMicLevel] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const permissionBlockedRef = useRef(false);
  const warmedUpRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const pendingFinalRef = useRef("");
  const lastLivePhraseRef = useRef("");
  const micPulseTimerRef = useRef<number | null>(null);
  const speakPulseTimerRef = useRef<number | null>(null);

  // Synced refs so recognition.onresult NEVER reads stale React closures
  const activeRef = useRef(active);
  activeRef.current = active;
  const handsFreeRef = useRef(handsFreeEnabled);
  handsFreeRef.current = handsFreeEnabled;
  const busyRef = useRef(isBusy);
  busyRef.current = isBusy;
  const mediaCommandModeRef = useRef(mediaCommandMode);
  mediaCommandModeRef.current = mediaCommandMode;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const langRef = useRef<VoiceLang>(recognitionLang);
  langRef.current = recognitionLang;
  const onInterimCommandRef = useRef(onInterimCommandCheck);
  onInterimCommandRef.current = onInterimCommandCheck;
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;
  const onSpeakingRef = useRef(onSpeakingChange);
  onSpeakingRef.current = onSpeakingChange;
  const onListeningRef = useRef(onListeningChange);
  onListeningRef.current = onListeningChange;

  const isSttSupported =
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const isTtsSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopMicPulse = useCallback(() => {
    if (micPulseTimerRef.current !== null) {
      window.clearInterval(micPulseTimerRef.current);
      micPulseTimerRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const startMicPulse = useCallback(() => {
    if (micPulseTimerRef.current !== null) {
      window.clearInterval(micPulseTimerRef.current);
    }
    micPulseTimerRef.current = window.setInterval(() => {
      setMicLevel(0.28 + Math.random() * 0.48);
    }, 140);
  }, []);

  // Warm up browser audio capture constraints (echoCancellation/noiseSuppression/autoGainControl)
  // once cleanly, then release tracks immediately so Web Speech API never hits audio-capture contention.
  const warmUpAudio = useCallback(() => {
    if (warmedUpRef.current || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return;
    }
    warmedUpRef.current = true;
    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((stream) => {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore
          }
        });
      })
      .catch(() => {
        // Non-fatal; Web Speech API handles its own prompt/error cleanly
      });
  }, []);

  const abortRecognition = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (recognitionRef.current) {
      const inst = recognitionRef.current;
      recognitionRef.current = null;
      inst.onstart = null;
      inst.onresult = null;
      inst.onerror = null;
      inst.onend = null;
      try {
        inst.abort();
      } catch {
        // Ignore abort errors
      }
    }
    pendingFinalRef.current = "";
    lastLivePhraseRef.current = "";
    isListeningRef.current = false;
    onListeningRef.current(false);
    stopMicPulse();
    setInterimTranscript("");
  }, [stopMicPulse]);

  const startContinuousListeningRef = useRef<() => void>(() => {});

  // Cleanly abort & restart recognition right after an instant command or silence flush
  // so old words left inside Chromium's continuous buffer can NEVER re-trigger.
  const resetRecognitionBuffer = useCallback(
    (delayMs = 150) => {
      abortRecognition();
      if (
        activeRef.current &&
        handsFreeRef.current &&
        !isSpeakingRef.current &&
        !permissionBlockedRef.current
      ) {
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          startContinuousListeningRef.current();
        }, delayMs);
      }
    },
    [abortRecognition]
  );

  const startContinuousListening = useCallback(() => {
    if (
      !isSttSupported ||
      !activeRef.current ||
      !handsFreeRef.current ||
      isSpeakingRef.current ||
      permissionBlockedRef.current
    ) {
      return;
    }

    if (isListeningRef.current || recognitionRef.current) {
      return;
    }

    const SpeechRecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;

    warmUpAudio();

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = langRef.current;
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 3;

    pendingFinalRef.current = "";
    lastLivePhraseRef.current = "";

    recognition.onstart = () => {
      if (recognitionRef.current !== recognition) return;
      isListeningRef.current = true;
      onListeningRef.current(true);
      setVoiceError(null);
      startMicPulse();
    };

    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;

      // Collect ALL current segment alternatives (latest interim + finalized chunks)
      let interim = "";
      let newlyFinal = "";
      const altTexts: string[] = [];

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const primary = res[0]?.transcript || "";
        if (res.isFinal) {
          newlyFinal += ` ${primary}`;
        } else {
          interim += ` ${primary}`;
        }
        // Check extra alternatives for faster fuzzy command recognition on noisy music
        const resAny = res as unknown as ArrayLike<SpeechRecognitionAlternativeLike>;
        for (let a = 1; a < Math.min(resAny.length || 0, 3); a++) {
          const alt = resAny[a]?.transcript?.trim();
          if (alt) altTexts.push(alt);
        }
      }

      if (newlyFinal.trim()) {
        pendingFinalRef.current = `${pendingFinalRef.current} ${newlyFinal}`.trim();
      }

      const fullCandidate = `${pendingFinalRef.current} ${interim}`.trim();
      if (!fullCandidate) return;

      // Always update the live Debug Pill so Akash sees exact mic transcription immediately
      lastLivePhraseRef.current = fullCandidate;
      setLiveHeard(fullCandidate);
      if (!mediaCommandModeRef.current) {
        setInterimTranscript(fullCandidate);
      }

      // 1. INSTANT INTERIM COMMAND EXECUTION — do NOT wait for isFinal!
      // Check primary latest segment, full phrase, and top alternatives.
      const interimLatest = (interim || newlyFinal).trim();
      const candidatesToCheck = [interimLatest, fullCandidate, ...altTexts].filter(
        (s, idx, arr) => s.length > 0 && arr.indexOf(s) === idx
      );

      for (const candidate of candidatesToCheck) {
        if (onInterimCommandRef.current?.(candidate)) {
          // Command executed instantly — reset buffer cleanly so old words cannot re-fire
          resetRecognitionBuffer(140);
          return;
        }
      }

      // Ignore non-command trailing text while busy thinking
      if (busyRef.current) return;

      // 2. CUSTOM 900ms SILENCE TIMER for normal conversational AI queries (instead of ~3s Chromium isFinal)
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      const flushDelayMs = mediaCommandModeRef.current ? 450 : 900;
      silenceTimerRef.current = window.setTimeout(() => {
        silenceTimerRef.current = null;
        const phrase = (lastLivePhraseRef.current || pendingFinalRef.current).trim();
        pendingFinalRef.current = "";
        lastLivePhraseRef.current = "";
        setInterimTranscript("");

        if (phrase && !busyRef.current) {
          onFinalRef.current(phrase);
          // Flush continuous recognition buffer cleanly after dispatching
          resetRecognitionBuffer(150);
        }
      }, flushDelayMs);
    };

    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      switch (event.error) {
        case "not-allowed":
        case "service-not-allowed":
          permissionBlockedRef.current = true;
          setVoiceError(
            "Microphone access blocked. Allow mic permission in your browser, then click Resume Mic."
          );
          break;
        case "audio-capture":
          permissionBlockedRef.current = true;
          setVoiceError(
            "No microphone detected or it is busy in another app. Click Resume Mic when ready."
          );
          break;
        case "language-not-supported":
          setVoiceError(
            `Speech recognition for ${langRef.current} isn't supported in this browser. Switch to EN-IN or EN-US.`
          );
          permissionBlockedRef.current = true;
          break;
        case "no-speech":
        case "aborted":
          // Benign during continuous listening — fast silent 150ms auto-restart handled in onend
          break;
        case "network":
          setVoiceError("Speech network hiccup — reconnecting microphone automatically...");
          break;
        default:
          break;
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      isListeningRef.current = false;
      onListeningRef.current(false);
      stopMicPulse();

      // Fast 150ms auto-restart loop whenever silence or transient abort closes SpeechRecognition
      if (
        activeRef.current &&
        handsFreeRef.current &&
        !isSpeakingRef.current &&
        !permissionBlockedRef.current
      ) {
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          startContinuousListeningRef.current();
        }, 150);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      isListeningRef.current = false;
      onListeningRef.current(false);
      stopMicPulse();
      if (
        activeRef.current &&
        handsFreeRef.current &&
        !isSpeakingRef.current &&
        !permissionBlockedRef.current
      ) {
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          startContinuousListeningRef.current();
        }, 150);
      }
    }
  }, [isSttSupported, resetRecognitionBuffer, startMicPulse, stopMicPulse, warmUpAudio]);

  startContinuousListeningRef.current = startContinuousListening;

  const stopSpeaking = useCallback(() => {
    if (speakPulseTimerRef.current !== null) {
      window.clearInterval(speakPulseTimerRef.current);
      speakPulseTimerRef.current = null;
    }
    setSpeechLevel(0);
    isSpeakingRef.current = false;
    if (isTtsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    onSpeakingRef.current(false);
  }, [isTtsSupported]);

  const resumeMicAfterSpeech = useCallback(() => {
    if (activeRef.current && handsFreeRef.current && !permissionBlockedRef.current) {
      startContinuousListeningRef.current();
    }
  }, []);

  const speak = useCallback(
    (text: string) => {
      setTtsNotice(null);

      if (mutedRef.current || !isTtsSupported || !text.trim()) {
        isSpeakingRef.current = false;
        onSpeakingRef.current(false);
        resumeMicAfterSpeech();
        return;
      }

      // Smart Echo Prevention: pause mic right before speaking
      abortRecognition();
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }

      const isMalayalam = containsMalayalam(text);
      const voices = window.speechSynthesis.getVoices();
      const matchedVoice = isMalayalam
        ? selectMalayalamVoice(voices)
        : selectEnglishVoice(voices);

      if (isMalayalam && !matchedVoice) {
        setTtsNotice(
          "Malayalam voice not installed on this browser — displaying full Malayalam reply on screen."
        );
        isSpeakingRef.current = false;
        onSpeakingRef.current(false);
        resumeMicAfterSpeech();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = isMalayalam ? "ml-IN" : matchedVoice?.lang || "en-GB";
      if (matchedVoice) utterance.voice = matchedVoice;
      utterance.rate = isMalayalam ? 0.96 : 1.03;
      utterance.pitch = isMalayalam ? 1.0 : 0.94;
      utterance.volume = 1;

      const finishAndResumeMic = () => {
        if (speakPulseTimerRef.current !== null) {
          window.clearInterval(speakPulseTimerRef.current);
          speakPulseTimerRef.current = null;
        }
        setSpeechLevel(0);
        isSpeakingRef.current = false;
        onSpeakingRef.current(false);
        resumeMicAfterSpeech();
      };

      utterance.onstart = () => {
        isSpeakingRef.current = true;
        abortRecognition();
        onSpeakingRef.current(true);
        setSpeechLevel(0.65);
        if (speakPulseTimerRef.current !== null) {
          window.clearInterval(speakPulseTimerRef.current);
        }
        speakPulseTimerRef.current = window.setInterval(() => {
          setSpeechLevel(0.32 + Math.random() * 0.65);
        }, 110);
      };

      utterance.onboundary = () => {
        setSpeechLevel(0.75 + Math.random() * 0.25);
      };

      utterance.onend = finishAndResumeMic;
      utterance.onerror = () => {
        finishAndResumeMic();
        if (isMalayalam) {
          setTtsNotice(
            "Malayalam audio playback unavailable — displaying full text reply on screen."
          );
        }
      };

      isSpeakingRef.current = true;
      onSpeakingRef.current(true);

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        finishAndResumeMic();
      }
    },
    [abortRecognition, isTtsSupported, resumeMicAfterSpeech]
  );

  // Manual resume clears any prior permission-block latch and restarts immediately
  const manualResume = useCallback(() => {
    permissionBlockedRef.current = false;
    setVoiceError(null);
    stopSpeaking();
    playHudChime("listen", mutedRef.current);
    resetRecognitionBuffer(60);
  }, [resetRecognitionBuffer, stopSpeaking]);

  const manualPause = useCallback(() => {
    abortRecognition();
    setVoiceError(null);
  }, [abortRecognition]);

  // Auto-start continuous listening as soon as unlocked & hands-free is ON
  useEffect(() => {
    if (active && handsFreeEnabled) {
      if (!isSpeakingRef.current && !permissionBlockedRef.current) {
        startContinuousListening();
      }
    } else {
      abortRecognition();
    }
  }, [active, handsFreeEnabled, abortRecognition, startContinuousListening]);

  // Immediately restart recognition with new language when ML / EN-IN / EN-US switches
  useEffect(() => {
    if (!active || !handsFreeEnabled || isSpeakingRef.current) return;
    permissionBlockedRef.current = false;
    abortRecognition();
    const id = window.setTimeout(() => {
      startContinuousListeningRef.current();
    }, 80);
    return () => window.clearTimeout(id);
  }, [recognitionLang, active, handsFreeEnabled, abortRecognition]);

  // Stop speech cleanly when muted & resume mic immediately
  useEffect(() => {
    if (muted && isSpeakingRef.current) {
      stopSpeaking();
      resumeMicAfterSpeech();
    }
  }, [muted, stopSpeaking, resumeMicAfterSpeech]);

  useEffect(() => {
    if (isTtsSupported) {
      window.speechSynthesis.getVoices();
      const handler = () => window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", handler);
      return () => {
        window.speechSynthesis.removeEventListener?.("voiceschanged", handler);
        clearTimers();
        stopSpeaking();
        abortRecognition();
      };
    }
    return () => {
      clearTimers();
      abortRecognition();
    };
  }, [isTtsSupported, clearTimers, stopSpeaking, abortRecognition]);

  return {
    isSttSupported,
    isTtsSupported,
    interimTranscript,
    liveHeard,
    voiceError,
    ttsNotice,
    clearVoiceError: () => {
      setVoiceError(null);
    },
    micLevel,
    speechLevel,
    manualResume,
    manualPause,
    resetRecognitionBuffer,
    speak,
    stopSpeaking,
    interruptAndListen: manualResume,
  };
}
