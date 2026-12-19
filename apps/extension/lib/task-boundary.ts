import {
  CHATBOT_HOSTS,
  SENSITIVE_HOST_PATTERNS
} from "@compile/shared";

export const destinationForUrl = (
  rawUrl?: string
): "chatgpt" | "claude" | undefined => {
  if (!rawUrl) return undefined;
  try {
    const hostname = new URL(rawUrl).hostname;
    if (hostname === "chatgpt.com") return "chatgpt";
    if (hostname === "claude.ai") return "claude";
    return undefined;
  } catch {
    return undefined;
  }
};

export const canAutoCaptureUrl = (rawUrl?: string) => {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    if (url.hostname === "github.com") return true;
    if (url.hostname === "app.slack.com") return true;
    return (
      url.protocol === "http:" &&
      url.hostname === "localhost" &&
      url.port === "4173"
    );
  } catch {
    return false;
  }
};

export const isSensitiveUrl = (rawUrl?: string) => {
  if (!rawUrl) return true;
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return true;
    if (CHATBOT_HOSTS.has(url.hostname)) return false;
    if (/\/(?:login|signin|checkout|payment|auth)(?:\/|$)/i.test(url.pathname)) {
      return true;
    }
    return SENSITIVE_HOST_PATTERNS.some((pattern) =>
      pattern.test(url.hostname)
    );
  } catch {
    return true;
  }
};
