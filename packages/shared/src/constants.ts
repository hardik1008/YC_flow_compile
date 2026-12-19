export const CONFIDENCE = {
  AUTO_PREPARE: 0.72,
  SHOW_CANDIDATES: 0.45
} as const;

export const CONTEXT_BUDGET = {
  activityEvents: 12,
  contextItems: 8,
  perItemCharacters: 3500,
  totalCharacters: 24_000,
  currentArtifactCharacters: 8000
} as const;

export const ACTIVITY_WINDOW_MS = 20 * 60 * 1000;
export const SESSION_STORAGE_KEY = "compile:session";

export const CHATBOT_HOSTS = new Set(["chatgpt.com", "claude.ai"]);

export const SENSITIVE_HOST_PATTERNS = [
  /(^|\.)1password\.com$/i,
  /(^|\.)bitwarden\.com$/i,
  /(^|\.)lastpass\.com$/i,
  /(^|\.)chase\.com$/i,
  /(^|\.)bankofamerica\.com$/i,
  /(^|\.)wellsfargo\.com$/i,
  /(^|\.)paypal\.com$/i,
  /(^|\.)irs\.gov$/i,
  /(^|\.)mychart\./i
];
