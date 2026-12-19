const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "ref"
];

export const normalizeUrl = (raw: string) => {
  try {
    const url = new URL(raw);
    for (const param of TRACKING_PARAMS) url.searchParams.delete(param);
    if (
      !url.hostname.endsWith("github.com") &&
      !url.hostname.endsWith("slack.com")
    ) {
      url.hash = "";
    }
    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }
    url.hostname = url.hostname.toLowerCase();
    return url.toString();
  } catch {
    return raw;
  }
};
