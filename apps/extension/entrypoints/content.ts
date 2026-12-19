import { extractPage } from "../adapters";
import { demoWorkspaceMatchPattern } from "../lib/demo-origin";
import { redactSensitiveText } from "../lib/redaction";
import {
  MIN_SELECTION_LENGTH,
  type RuntimeMessage,
  type RuntimeResponse
} from "../lib/messaging";

export default defineContentScript({
  matches: [
    "https://github.com/*",
    // Workspace subdomains redirect away from app.slack.com, so match the
    // whole slack.com namespace rather than the app host alone.
    "https://*.slack.com/*",
    "https://chatgpt.com/*",
    "https://claude.ai/*",
    demoWorkspaceMatchPattern()
  ],
  runAt: "document_idle",
  main() {
    browser.runtime.onMessage.addListener(
      (
        message: RuntimeMessage
      ): RuntimeResponse | Promise<RuntimeResponse> | undefined => {
        if (message.type === "READ_SELECTION") {
          const text = redactSensitiveText(
            document.getSelection()?.toString() ?? ""
          ).slice(0, 12_000);
          return {
            ok: true,
            ...(text.length >= MIN_SELECTION_LENGTH
              ? {
                  selection: {
                    text,
                    title: document.title || location.hostname,
                    url: location.href
                  }
                }
              : {})
          };
        }
        if (message.type !== "EXTRACT_PAGE") return undefined;
        try {
          return {
            ok: true,
            extraction: extractPage(document, location)
          };
        } catch (error) {
          return {
            ok: false,
            error:
              error instanceof Error ? error.message : "Page extraction failed."
          };
        }
      }
    );

    let selectionTimer: number | undefined;
    document.addEventListener("selectionchange", () => {
      window.clearTimeout(selectionTimer);
      selectionTimer = window.setTimeout(() => {
        const selected = document.getSelection()?.toString().trim();
        if (!selected || selected.length < 20) return;
        browser.runtime
          .sendMessage({
            type: "PAGE_CONTEXT",
            payload: extractPage(document, location)
          } satisfies RuntimeMessage)
          .catch(() => undefined);
      }, 700);
    });
  }
});
