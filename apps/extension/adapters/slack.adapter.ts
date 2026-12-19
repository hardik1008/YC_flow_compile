import type { PageExtraction } from "@compile/shared";
import { redactSensitiveText } from "../lib/redaction";
import { selectedText } from "./generic.adapter";
import type { PageAdapter } from "./adapter.types";

export const slackAdapter: PageAdapter = {
  id: "slack",
  matches: (url) =>
    url.hostname === "slack.com" || url.hostname.endsWith(".slack.com"),
  extract(document, url): PageExtraction {
    const messages = [
      ...document.querySelectorAll<HTMLElement>(
        "[data-qa='message_container'], [data-qa='message_content'], .c-message_kit__background"
      )
    ]
      .map((element) => element.innerText.trim())
      .filter(Boolean)
      .slice(-30);
    const channel =
      document
        .querySelector<HTMLElement>(
          "[data-qa='channel_name'], [data-qa='channel_header_title']"
        )
        ?.innerText.trim() || "Slack conversation";
    const selection = selectedText(document);
    return {
      application: "slack",
      pageType: url.searchParams.has("thread_ts") ? "thread" : "channel",
      title: channel,
      url: url.toString(),
      extractedText: redactSensitiveText(messages.join("\n\n")).slice(
        0,
        12_000
      ),
      ...(selection ? { selectedText: selection } : {}),
      metadata: {
        adapter: "slack",
        channel,
        visibleMessageCount: messages.length
      }
    };
  }
};
