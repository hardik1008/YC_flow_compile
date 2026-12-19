import type { PageExtraction } from "@compile/shared";
import { redactSensitiveText } from "../lib/redaction";
import type { PageAdapter } from "./adapter.types";

const visibleText = (node: HTMLElement) => {
  const clone = node.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll(
      "script, style, nav, footer, header, form, input, textarea, select, [hidden], [aria-hidden='true']"
    )
    .forEach((element) => element.remove());
  return redactSensitiveText(clone.innerText || clone.textContent || "");
};

const classifyApplication = (url: URL) => {
  if (url.hostname === "chatgpt.com") return "chatgpt" as const;
  if (url.hostname === "claude.ai") return "claude" as const;
  if (url.hostname.endsWith("github.com")) return "github" as const;
  if (url.hostname.endsWith("slack.com")) return "slack" as const;
  if (
    /docs|notion|confluence/i.test(url.hostname) ||
    /document|roadmap|release-notes/i.test(url.pathname)
  ) {
    return "docs" as const;
  }
  return "web" as const;
};

export const selectedText = (document: Document) =>
  redactSensitiveText(document.getSelection()?.toString() ?? "").slice(
    0,
    12_000
  );

export const genericAdapter: PageAdapter = {
  id: "generic",
  matches: () => true,
  extract(document, url): PageExtraction {
    const root =
      document.querySelector<HTMLElement>("main, article, [role='main']") ??
      document.body;
    const description =
      document
        .querySelector<HTMLMetaElement>('meta[name="description"]')
        ?.content.trim() ?? "";
    const text = visibleText(root).slice(0, 12_000);
    const selection = selectedText(document);
    const canonical =
      document
        .querySelector<HTMLLinkElement>('link[rel="canonical"]')
        ?.href.trim() || url.toString();
    return {
      application: classifyApplication(url),
      pageType: "web_page",
      title: document.title || url.hostname,
      url: url.toString(),
      canonicalUrl: canonical,
      extractedText: [description, text].filter(Boolean).join("\n\n"),
      ...(selection ? { selectedText: selection } : {}),
      metadata: {
        adapter: "generic",
        hostname: url.hostname
      }
    };
  }
};
