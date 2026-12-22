export type NovaAppAction =
  | "CLOSE_PLAYER"
  | "PAUSE_PLAYER"
  | "RESUME_PLAYER"
  | "NEXT_VIDEO"
  | "PREV_VIDEO"
  | "MINIMIZE_PLAYER"
  | "EXPAND_PLAYER"
  | "MUTE_VIDEO"
  | "UNMUTE_VIDEO"
  | "VOL_UP"
  | "VOL_DOWN"
  | "CLEAR_PANEL"
  | "CLEAR_HUD"
  | "THEME_GOLD"
  | "THEME_RED"
  | "THEME_CYAN"
  | "LANG_ML"
  | "LANG_EN"
  | "LANG_EN_IN"
  | "MUTE_VOICE"
  | "UNMUTE_VOICE"
  | "OPEN_SETTINGS"
  | "CLOSE_SETTINGS"
  | "CLEAR_LOG"
  | "OPEN_APP"
  | "LOCK_SYSTEM";

export interface ConnectedApp {
  id: string;
  name: string;
  url: string;
  mlAliases: string[];
  enAliases: string[];
}

export const CONNECTED_APPS: ConnectedApp[] = [
  {
    id: "youtube",
    name: "YouTube",
    url: "https://www.youtube.com",
    mlAliases: ["യൂട്യൂബ്", "യുട്യൂബ്"],
    enAliases: ["youtube", "yt"],
  },
  {
    id: "instagram",
    name: "Instagram",
    url: "https://www.instagram.com",
    mlAliases: ["ഇൻസ്റ്റാഗ്രാം", "ഇൻസ്റ്റ"],
    enAliases: ["instagram", "insta", "ig"],
  },
  {
    id: "spotify",
    name: "Spotify",
    url: "https://open.spotify.com",
    mlAliases: ["സ്പോട്ടിഫൈ"],
    enAliases: ["spotify"],
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    url: "https://web.whatsapp.com",
    mlAliases: ["വാട്സ്ആപ്പ്", "വാട്സാപ്പ്", "വാട്ട്സ്ആപ്പ്"],
    enAliases: ["whatsapp", "whats app", "wa"],
  },
  {
    id: "gmail",
    name: "Gmail",
    url: "https://mail.google.com",
    mlAliases: ["ജിമെയിൽ", "മെയിൽ", "ഇമെയിൽ"],
    enAliases: ["gmail", "email", "mail"],
  },
  {
    id: "github",
    name: "GitHub",
    url: "https://github.com",
    mlAliases: ["ഗിറ്റ്ഹബ്", "ഗിറ്റ്ഹബ്ബ്"],
    enAliases: ["github", "git hub"],
  },
  {
    id: "maps",
    name: "Maps",
    url: "https://maps.google.com",
    mlAliases: ["മാപ്സ്", "ഗൂഗിൾ മാപ്സ്", "മാപ്പ്"],
    enAliases: ["google maps", "maps", "map"],
  },
];

export interface CommandPayload {
  app?: ConnectedApp;
  step?: number;
}

export interface LocalCommandMatch {
  action: NovaAppAction;
  payload?: CommandPayload;
  confirmationEn: string;
  confirmationMl: string;
  elapsedMs: number;
  hasWakeWord: boolean;
  isUrgentPlayback: boolean;
}

export interface RouteOptions {
  /** True while a song/video is currently active in the player */
  isMediaActive?: boolean;
  /** True when evaluating live interim results (strictly prioritizes urgent playback commands) */
  isInterim?: boolean;
}

export interface WakeWordParseResult {
  hasWakeWord: boolean;
  stripped: string;
}

const VALID_AI_ACTIONS = new Set<NovaAppAction>([
  "CLOSE_PLAYER",
  "PAUSE_PLAYER",
  "RESUME_PLAYER",
  "NEXT_VIDEO",
  "PREV_VIDEO",
  "MINIMIZE_PLAYER",
  "EXPAND_PLAYER",
  "MUTE_VIDEO",
  "UNMUTE_VIDEO",
  "VOL_UP",
  "VOL_DOWN",
  "CLEAR_PANEL",
  "CLEAR_HUD",
  "THEME_GOLD",
  "THEME_RED",
  "THEME_CYAN",
  "LANG_ML",
  "LANG_EN",
  "LANG_EN_IN",
  "MUTE_VOICE",
  "UNMUTE_VOICE",
  "OPEN_SETTINGS",
  "CLOSE_SETTINGS",
  "CLEAR_LOG",
  "LOCK_SYSTEM",
]);

const WAKE_WORD_PREFIX_RE =
  /^(?:(?:hey|ok|okay|hi|yo|ഹേ|ഹലോ|ഓക്കേ)\s+)?(?:n\.?o\.?v\.?a\.?|നോവ|നോവാ)(?:[\s,.:;!?-]+|$)/i;

const POLITE_PREFIX_RE =
  /^(?:(?:please|pls|can you|could you|just|kindly|now|ദയവായി|ഒന്ന്|വേഗം)\s+)+/i;

const POLITE_SUFFIX_RE =
  /(?:\s+(?:please|pls|now|immediately|right now|cheyyu|cheyyoo|cheyy|chyy|ചെയ്യൂ|ചെയ്യ്|തരൂ|താ|എനിക്ക്|സാർ|ആകാശ്))+$/i;

// ── Fuzzy & mishearing keyword sets for urgent playback commands ──────────────

const STOP_WORDS_ASCII = [
  "stop",
  "close",
  "off",
  "cut",
  "kill",
  "remove",
  "quit",
  "band",
  "bandh",
  "nirth",
  "nirthu",
  "niruth",
  "nirthoo",
  "ozhivakk",
  "ozhivakku",
  "kalayu",
  "kala",
];

const STOP_WORDS_ML = [
  "സ്റ്റോപ്പ്",
  "സ്റ്റോപ്",
  "നിർത്തു",
  "നിർത്തൂ",
  "നിര്ത്തു",
  "ഒഴിവാക്ക്",
  "ഒഴിവാക്കൂ",
  "കളയൂ",
  "കള",
  "ക്ലോസ്",
  "ഓഫ്",
  "കട്ട്",
];

const NEXT_WORDS_ASCII = [
  "next",
  "skip",
  "change",
  "another",
  "aduthath",
  "adutha",
  "maattu",
  "matt",
  "mattu",
];

const NEXT_WORDS_ML = [
  "നെക്സ്റ്റ്",
  "നെറ്റ്", // common Web Speech mishearing of "next"
  "അടുത്തത്",
  "അടുത്ത",
  "മാറ്റൂ",
  "മാറ്റ്",
  "വേറെ പാട്ട്",
];

const PREV_WORDS_ASCII = [
  "previous",
  "prev",
  "back",
  "last",
  "munbathe",
  "mumbathe",
  "pazhaya",
];

const PREV_WORDS_ML = [
  "പ്രീവിയസ്",
  "മുമ്പത്തെ",
  "പിന്നിലേക്ക്",
  "പഴയ",
];

const PAUSE_WORDS_ASCII = ["pause", "hold", "wait"];
const PAUSE_WORDS_ML = ["പോസ്", "താൽക്കാലികമായി", "നിർത്തി വെക്ക്"];

const RESUME_WORDS_ASCII = ["resume", "play", "continue", "unpause", "thudaru", "thudarr"];
const RESUME_WORDS_ML = ["തുടര്", "തുടരൂ", "പ്ലേ"];

export function extractWakeWord(raw: string): WakeWordParseResult {
  const trimmed = raw.trim();
  const match = WAKE_WORD_PREFIX_RE.exec(trimmed);
  if (!match) {
    return { hasWakeWord: false, stripped: trimmed };
  }
  return {
    hasWakeWord: true,
    stripped: trimmed.slice(match[0].length).trim(),
  };
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}\-_/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripPoliteness(normalized: string): string {
  let s = normalized;
  for (let i = 0; i < 2; i++) {
    s = s.replace(POLITE_PREFIX_RE, "").replace(POLITE_SUFFIX_RE, "").trim();
  }
  return s;
}

function makeMatch(
  action: NovaAppAction,
  confirmationEn: string,
  confirmationMl: string,
  startMs: number,
  hasWakeWord: boolean,
  isUrgentPlayback: boolean,
  payload?: CommandPayload
): LocalCommandMatch {
  return {
    action,
    payload,
    confirmationEn,
    confirmationMl,
    elapsedMs: Math.max(0, Math.round(performance.now() - startMs)),
    hasWakeWord,
    isUrgentPlayback,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsFuzzyKeyword(
  phrase: string,
  asciiTerms: string[],
  mlTerms: string[]
): boolean {
  for (const term of mlTerms) {
    if (phrase.includes(term)) return true;
  }
  for (const term of asciiTerms) {
    // Allow prefix/substring stems like "nirth" matching "nirthu" / "ozhivakk" matching "ozhivakku"
    // while keeping short words like "off" / "cut" / "kala" on clean word boundaries so they don't hit "office"/"about"
    if (term.length >= 6) {
      if (phrase.includes(term)) return true;
    } else {
      const re = new RegExp(`(?:^|\\s)${escapeRegExp(term)}(?:\\s|$)`, "i");
      if (re.test(phrase)) return true;
    }
  }
  return false;
}

/**
 * Checks whether "play <song name>" looks like a brand-new song request rather than a simple resume command.
 */
function isNewSongPlayRequest(phrase: string): boolean {
  const m = /^(?:play|പ്ലേ(?:\s*ചെയ്യൂ|\s*ചെയ്യ്)?)\s+(.+)$/i.exec(phrase);
  if (!m) return false;
  const target = m[1].trim();
  if (!target) return false;
  // Simple resume phrases like "play it", "play again", "play song", "play video", "play music"
  if (/^(?:it|this|again|now|song|video|music|track|audio|playback|paattu|pattu|പാട്ട്|വീഡിയോ)$/i.test(target)) {
    return false;
  }
  return true;
}

/**
 * Ultra-fast local interceptor run BEFORE any Gemini API request (on BOTH interim & final transcripts).
 */
export function routeLocalCommand(
  rawText: string,
  options: RouteOptions = {}
): LocalCommandMatch | null {
  const startMs = typeof performance !== "undefined" ? performance.now() : 0;
  const isMediaActive = Boolean(options.isMediaActive);
  const isInterim = Boolean(options.isInterim);

  const { hasWakeWord, stripped } = extractWakeWord(rawText);
  const rawNorm = normalizePhrase(hasWakeWord ? stripped : rawText);
  if (!rawNorm) return null;

  const phrase = stripPoliteness(rawNorm);
  if (!phrase) return null;

  const wordCount = phrase.split(" ").length;
  const isShort = wordCount <= 5;

  // ── URGENT PLAYBACK COMMANDS (Direct fuzzy matching, NO wake word required!) ──
  // Active on both interim and final transcripts for near-instant reaction.

  // 1. STOP / CLOSE PLAYER
  const exactStop =
    /^(?:close|stop|off|cut|kill|remove|quit|dismiss|exit|band|bandh|nirth|nirthu|niruth|ozhivakk|ozhivakku|kalayu|kala|athu\s+kala|ath\s+kala)(?:\s+(?:the\s+|this\s+|that\s+)?(?:player|song|music|video|track|audio|youtube|playback|it|pattu|paattu))?$/i.test(
      phrase
    );
  const fuzzyStop =
    (isMediaActive && (isShort || hasWakeWord)) ||
    (!isInterim && (hasWakeWord || wordCount <= 4));

  if (
    exactStop ||
    (fuzzyStop &&
      !isNewSongPlayRequest(phrase) &&
      containsFuzzyKeyword(phrase, STOP_WORDS_ASCII, STOP_WORDS_ML))
  ) {
    // Avoid hijacking "turn off malayalam" / "close settings"
    if (/(?:settings?|സെറ്റിംഗ്സ്)/i.test(phrase)) {
      return makeMatch("CLOSE_SETTINGS", "Closed", "അടച്ചു", startMs, hasWakeWord, false);
    }
    if (/(?:voice|speech|nova|ശബ്ദം)/i.test(phrase) && /(?:off|mute|stop)/i.test(phrase)) {
      return makeMatch("MUTE_VOICE", "Voice muted", "നിശ്ശബ്ദം", startMs, hasWakeWord, false);
    }
    return makeMatch("CLOSE_PLAYER", "Closed", "നിർത്തി", startMs, hasWakeWord, true);
  }

  // 2. NEXT / CHANGE SONG
  const exactNext =
    /^(?:next|skip|change|another|aduthath|adutha|maattu|matt|mattu)(?:\s+(?:song|video|track|one|pattu|paattu|പാട്ട്|വീഡിയോ))?$/i.test(
      phrase
    );
  if (
    exactNext ||
    (isMediaActive &&
      (isShort || hasWakeWord) &&
      containsFuzzyKeyword(phrase, NEXT_WORDS_ASCII, NEXT_WORDS_ML))
  ) {
    // Avoid hijacking "change theme to gold" or "change language to english"
    if (!/(?:theme|തീം|gold|ഗോൾഡ്|red|റെഡ്|crimson|cyan|blue|malayalam|മലയാളം|english|ഇംഗ്ലീഷ്|language)/i.test(phrase)) {
      return makeMatch("NEXT_VIDEO", "Next", "അടുത്തത്", startMs, hasWakeWord, true);
    }
  }

  // 3. PREVIOUS SONG
  const exactPrev =
    /^(?:previous|prev|back|last|munbathe|mumbathe|pazhaya)(?:\s+(?:song|video|track|one|pattu|paattu|പാട്ട്|വീഡിയോ))?$/i.test(
      phrase
    );
  if (
    exactPrev ||
    (isMediaActive &&
      (isShort || hasWakeWord) &&
      containsFuzzyKeyword(phrase, PREV_WORDS_ASCII, PREV_WORDS_ML))
  ) {
    return makeMatch("PREV_VIDEO", "Previous", "മുമ്പത്തേത്", startMs, hasWakeWord, true);
  }

  // 4. PAUSE
  const exactPause =
    /^(?:pause|hold|wait|പോസ്|താൽക്കാലികമായി)(?:\s+(?:the\s+|this\s+)?(?:player|video|song|music|it|playback|on|ചെയ്യ്|ചെയ്യൂ|നിർത്തു))?$/i.test(
      phrase
    );
  if (
    exactPause ||
    (isMediaActive &&
      (isShort || hasWakeWord) &&
      containsFuzzyKeyword(phrase, PAUSE_WORDS_ASCII, PAUSE_WORDS_ML))
  ) {
    return makeMatch("PAUSE_PLAYER", "Paused", "പോസ്", startMs, hasWakeWord, true);
  }

  // 5. RESUME / CONTINUE / PLAY (never hijack "play <new song name>")
  if (!isNewSongPlayRequest(phrase)) {
    const exactResume =
      /^(?:resume|play|continue|unpause|thudaru|thudarr|തുടര്|തുടരൂ|പ്ലേ)(?:\s+(?:it|this|again|now|the\s+song|song|video|music|track|playback|ചെയ്യ്|ചെയ്യൂ))?$/i.test(
        phrase
      );
    if (
      exactResume ||
      (isMediaActive &&
        (isShort || hasWakeWord) &&
        wordCount <= 3 &&
        containsFuzzyKeyword(phrase, RESUME_WORDS_ASCII, RESUME_WORDS_ML))
    ) {
      return makeMatch("RESUME_PLAYER", "Resumed", "തുടരുന്നു", startMs, hasWakeWord, true);
    }
  }

  // 6. MINIMIZE / EXPAND PLAYER (fast interim safe)
  if (
    /^(?:minimize|minimise|shrink|mini\s*player|dock\s*player|make\s+(?:it\s+)?small|ചെറുതാക്ക്|ചെറുതാക്കൂ|മിനിമൈസ്)(?:\s+(?:the\s+)?(?:player|video|song|music|window))?$/i.test(
      phrase
    )
  ) {
    return makeMatch("MINIMIZE_PLAYER", "Minimized", "ചെറുതാക്കി", startMs, hasWakeWord, true);
  }
  if (
    /^(?:expand|maximize|maximise|full\s*screen|fullscreen|enlarge|big\s*screen|make\s+(?:it\s+)?big|വലുതാക്ക്|വലുതാക്കൂ|എക്സ്പാൻഡ്|ഫുൾ\s*സ്ക്രീൻ)(?:\s+(?:the\s+)?(?:player|video|song|music|window))?$/i.test(
      phrase
    )
  ) {
    return makeMatch("EXPAND_PLAYER", "Expanded", "വലുതാക്കി", startMs, hasWakeWord, true);
  }

  // 7. VIDEO VOLUME / MUTE (fast interim safe)
  if (
    /^(?:unmute(?:\s+(?:the\s+)?(?:video|song|music|player|audio))?|സൗണ്ട്\s*ഓൺ|അൺമ്യൂട്ട്(?:\s*ചെയ്യ്)?)$/i.test(
      phrase
    )
  ) {
    return makeMatch("UNMUTE_VIDEO", "Unmuted", "സൗണ്ട് ഓൺ", startMs, hasWakeWord, true);
  }
  if (
    /^(?:mute(?:\s+(?:the\s+)?(?:video|song|music|player|audio))?|സൗണ്ട്\s*മ്യൂട്ട്|മ്യൂട്ട്(?:\s*വീഡിയോ)?|ശബ്ദം\s*നിർത്തു)$/i.test(
      phrase
    )
  ) {
    return makeMatch("MUTE_VIDEO", "Muted", "മ്യൂട്ട്", startMs, hasWakeWord, true);
  }
  if (
    /^(?:volume\s+up|increase\s+volume|louder|turn\s+(?:it\s+)?up|sound\s+up|vol\s+up|സൗണ്ട്\s*കൂട്ട്|സൗണ്ട്\s*കൂട്ടൂ|ശബ്ദം\s*കൂട്ട്|വോളിയം\s*കൂട്ട്|sound\s+koottu|sound\s+koot)$/i.test(
      phrase
    )
  ) {
    return makeMatch("VOL_UP", "Volume up", "കൂട്ടി", startMs, hasWakeWord, true, { step: 20 });
  }
  if (
    /^(?:volume\s+down|decrease\s+volume|quieter|softer|lower\s+volume|turn\s+(?:it\s+)?down|sound\s+down|vol\s+down|സൗണ്ട്\s*കുറക്ക്|സൗണ്ട്\s*കുറക്കൂ|ശബ്ദം\s*കുറക്ക്|വോളിയം\s*കുറക്ക്|sound\s+kurakku|sound\s+kurakk)$/i.test(
      phrase
    )
  ) {
    return makeMatch("VOL_DOWN", "Volume down", "കുറച്ചു", startMs, hasWakeWord, true, { step: 20 });
  }

  // ── APP & HUD COMMANDS ────────────────────────────────────────────────────

  // 8. LOCK SYSTEM
  if (
    /^(?:lock(?:\s+(?:the\s+)?(?:system|app|nova|screen|hud))?|ലോക്ക്(?:\s*ചെയ്യ്|\s*ചെയ്യൂ|\s*ആക്ക്)?|സിസ്റ്റം ലോക്ക്)$/i.test(
      phrase
    )
  ) {
    return makeMatch("LOCK_SYSTEM", "Locked", "ലോക്ക് ചെയ്തു", startMs, hasWakeWord, false);
  }

  // 9. SETTINGS
  if (
    /^(?:(?:close|hide|exit|shut)\s+(?:the\s+)?settings?|സെറ്റിംഗ്സ്\s*(?:ക്ലോസ്|അടക്ക്|അടക്കൂ|കള|ഒഴിവാക്ക്))$/i.test(
      phrase
    )
  ) {
    return makeMatch("CLOSE_SETTINGS", "Closed", "അടച്ചു", startMs, hasWakeWord, false);
  }
  if (
    /^(?:(?:open|show|go to)?\s*(?:the\s+)?settings?(?:\s+modal|\s+menu|\s+panel)?|സെറ്റിംഗ്സ്(?:\s*(?:തുറക്ക്|തുറക്കൂ|കാണിക്കൂ|ഓപ്പൺ))?)$/i.test(
      phrase
    )
  ) {
    return makeMatch("OPEN_SETTINGS", "Settings", "സെറ്റിംഗ്സ്", startMs, hasWakeWord, false);
  }

  // 10. CLEAR LOG
  if (
    /^(?:clear|reset|empty|clean)\s+(?:the\s+)?(?:system\s+)?(?:activity\s+)?(?:log|logs|terminal)|(?:ലോഗ്|ടെർമിനൽ)\s*(?:ക്ലിയർ|കള|മായ്ക്ക്)$/i.test(
      phrase
    )
  ) {
    return makeMatch("CLEAR_LOG", "Log cleared", "ലോഗ് മായ്ച്ചു", startMs, hasWakeWord, false);
  }

  // 11. CONNECTED APPS (open ONLY when explicitly commanded)
  const openVerbMatch =
    /^(?:open|launch|go to|start)\s+(.+)$/i.exec(phrase) ||
    /^(.+?)\s+(?:തുറക്ക്|തുറക്കൂ|ഓപ്പൺ|ഓപ്പൺ ചെയ്യ്|ഓപ്പൺ ചെയ്യൂ|thurakku|thurakk|open cheyyu|open cheyy|open)$/i.exec(
      phrase
    );
  if (openVerbMatch && wordCount <= 5) {
    const target = openVerbMatch[1].trim();
    for (const app of CONNECTED_APPS) {
      const hitEn = app.enAliases.some((a) => target === a || target === `the ${a}`);
      const hitMl = app.mlAliases.some((a) => target === a || target.includes(a));
      if (hitEn || hitMl) {
        return makeMatch(
          "OPEN_APP",
          `Opening ${app.name}`,
          `${app.name} തുറക്കുന്നു`,
          startMs,
          hasWakeWord,
          false,
          { app }
        );
      }
    }
  }

  // 12. THEME SWITCHER
  if (
    /^(?:(?:switch|change|set)(?:\s+(?:the\s+)?theme)?(?:\s+to)?\s+)?(?:mark\s*-?\s*85(?:\s+gold)?|gold(?:\s+theme|\s+mode)?|iron\s*man\s+gold|amber\s+theme)|(?:ഗോൾഡ്(?:\s*തീം|\s*മോഡ്)?|സ്വർണ്ണ\s*തീം)$/i.test(
      phrase
    )
  ) {
    return makeMatch("THEME_GOLD", "Gold", "ഗോൾഡ്", startMs, hasWakeWord, false);
  }
  if (
    /^(?:(?:switch|change|set)(?:\s+(?:the\s+)?theme)?(?:\s+to)?\s+)?(?:stealth\s+crimson|crimson(?:\s+theme|\s+mode)?|red(?:\s+theme|\s+mode)?|combat\s+red)|(?:റെഡ്(?:\s*തീം|\s*മോഡ്)?|ചുവപ്പ്(?:\s*തീം)?|ക്രിംസൺ)$/i.test(
      phrase
    )
  ) {
    return makeMatch("THEME_RED", "Crimson", "ക്രിംസൺ", startMs, hasWakeWord, false);
  }
  if (
    /^(?:(?:switch|change|set)(?:\s+(?:the\s+)?theme)?(?:\s+to)?\s+)?(?:nova\s+cyan|cyan(?:\s+theme|\s+mode)?|blue(?:\s+theme|\s+mode)?|default\s+theme|classic\s+theme)|(?:സയാൻ(?:\s*തീം)?|നീല(?:\s*തീം)?|ബ്ലൂ\s*തീം)$/i.test(
      phrase
    )
  ) {
    return makeMatch("THEME_CYAN", "Cyan", "സയാൻ", startMs, hasWakeWord, false);
  }

  // 13. LANGUAGE SWITCH
  if (
    /^(?:(?:switch|change|set)(?:\s+to)?\s+)?(?:malayalam(?:\s+mode|\s+lang(?:uage)?)?|ml\s+mode)|(?:മലയാളം(?:\s*മോഡ്)?)$/i.test(
      phrase
    )
  ) {
    return makeMatch("LANG_ML", "Malayalam", "മലയാളം", startMs, hasWakeWord, false);
  }
  if (
    /^(?:(?:switch|change|set)(?:\s+to)?\s+)?(?:english\s+india|indian\s+english|manglish\s+mode|en\s*in(?:\s+mode)?|fast\s+command\s+mode)$/i.test(
      phrase
    )
  ) {
    return makeMatch("LANG_EN_IN", "EN-IN", "EN-IN", startMs, hasWakeWord, false);
  }
  if (
    /^(?:(?:switch|change|set)(?:\s+to)?\s+)?(?:english(?:\s+mode|\s+lang(?:uage)?)?|en\s+mode)|(?:ഇംഗ്ലീഷ്(?:\s*മോഡ്)?)$/i.test(
      phrase
    )
  ) {
    return makeMatch("LANG_EN", "English", "ഇംഗ്ലീഷ്", startMs, hasWakeWord, false);
  }

  // 14. N.O.V.A. VOICE MUTE / UNMUTE
  if (
    /^(?:unmute\s+(?:nova|voice|speech|yourself|assistant|tts)|voice\s+on|ശബ്ദം\s*ഓൺ)$/i.test(
      phrase
    )
  ) {
    return makeMatch("UNMUTE_VOICE", "Voice on", "ശബ്ദം ഓൺ", startMs, hasWakeWord, false);
  }
  if (
    /^(?:mute\s+(?:nova|voice|speech|yourself|assistant|tts)|voice\s+off|stop\s+talking|be\s+quiet|silence|മിണ്ടാതിരിക്ക്)$/i.test(
      phrase
    )
  ) {
    return makeMatch("MUTE_VOICE", "Voice muted", "നിശ്ശബ്ദം", startMs, hasWakeWord, false);
  }

  // 15. CLEAR SIDE PANEL / RESET SCREEN
  if (
    /^(?:clear\s+(?:the\s+)?(?:side\s+)?panel|close\s+(?:the\s+)?(?:side\s+)?panel|hide\s+(?:the\s+)?(?:side\s+)?panel|സൈഡ്\s*(?:കള|ക്ലോസ്|ക്ലിയർ|ഒഴിവാക്ക്)|സൈഡ്\s*പാനൽ\s*(?:കള|ക്ലോസ്|ക്ലിയർ))$/i.test(
      phrase
    )
  ) {
    return makeMatch("CLEAR_PANEL", "Cleared", "വൃത്തിയാക്കി", startMs, hasWakeWord, false);
  }
  if (
    /^(?:clear(?:\s+(?:the\s+)?(?:screen|hud|all|display))?|reset(?:\s+(?:the\s+)?(?:screen|hud))?|ക്ലിയർ|എല്ലാം\s*കള|സ്ക്രീൻ\s*ക്ലിയർ)$/i.test(
      phrase
    )
  ) {
    return makeMatch("CLEAR_HUD", "Cleared", "വൃത്തിയാക്കി", startMs, hasWakeWord, false);
  }

  return null;
}

const ACTION_TAG_RE = /\[\[ACTION:([A-Z_]+)\]\]/g;

/**
 * Strips any hidden [[ACTION:...]] bridge tag appended by Gemini and returns the clean text + action.
 */
export function parseAiActionTag(rawText: string): {
  cleanText: string;
  action: NovaAppAction | null;
} {
  let matchedAction: NovaAppAction | null = null;
  const cleanText = rawText
    .replace(ACTION_TAG_RE, (_, token: string) => {
      const upper = token.toUpperCase() as NovaAppAction;
      if (!matchedAction && VALID_AI_ACTIONS.has(upper)) {
        matchedAction = upper;
      }
      return "";
    })
    .replace(/\s{2,}/g, " ")
    .trim();

  return { cleanText, action: matchedAction };
}
