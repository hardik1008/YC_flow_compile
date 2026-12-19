import type { ContextItem } from "@compile/shared";
import { browser } from "wxt/browser";

type SourceCardProps = {
  item: ContextItem;
  onRemove: (id: string) => void;
  disabled?: boolean;
};

const SOURCE_MARK: Record<string, string> = {
  github_issue: "GH",
  github_pull_request: "GH",
  github_diff: "GH",
  slack_message: "SL",
  company_profile: "CO",
  web_page: "WB",
  activity: "··"
};

const host = (url?: string) => {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
};

/** §24.4 — icon, title, one-line excerpt, reason selected, link, remove. */
export const SourceCard = ({ item, onRemove, disabled }: SourceCardProps) => {
  const excerpt = item.excerpt.replace(/\s+/g, " ").trim();
  const link = host(item.url);
  return (
    <article className="source-card">
      <span className="source-mark" aria-hidden="true">
        {SOURCE_MARK[item.sourceType] ?? "WB"}
      </span>
      <div className="source-copy">
        <div className="source-topline">
          <h3 title={item.title}>{item.title}</h3>
          <button
            type="button"
            aria-label={`Remove ${item.title}`}
            title="Remove source"
            disabled={disabled}
            onClick={() => onRemove(item.id)}
          >
            [×]
          </button>
        </div>
        {excerpt ? <p className="source-excerpt">{excerpt}</p> : null}
        <p className="source-reason">{item.reasonSelected}</p>
        {item.url ? (
          <button
            type="button"
            className="text-link"
            title={item.url}
            onClick={() => void browser.tabs.create({ url: item.url })}
          >
            {link ?? "Open source"} ↗
          </button>
        ) : (
          <span className="source-origin">{item.sourceName}</span>
        )}
      </div>
    </article>
  );
};
