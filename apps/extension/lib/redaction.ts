const TOKEN_PATTERN =
  /\b(?:sk-[a-zA-Z0-9_-]{16,}|gh[oprsu]_[a-zA-Z0-9]{20,}|xox[baprs]-[a-zA-Z0-9-]{10,})\b/g;
const CARD_PATTERN = /\b(?:\d[ -]*?){13,19}\b/g;

export const redactSensitiveText = (value: string) =>
  value
    .replace(TOKEN_PATTERN, "[REDACTED TOKEN]")
    .replace(CARD_PATTERN, "[REDACTED NUMBER]")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
