import type { ApplicationType } from "@compile/shared";
import { captureModeOf } from "../lib/activity-score";
import type { CapturedEvent } from "../hooks/useExtensionSession";
import type { PageSelection } from "../lib/messaging";

const APP_MARK: Record<string, string> = {
  github: "GH",
  slack: "SL",
  docs: "DO",
  chatgpt: "AI",
  claude: "AI",
  web: "WB",
  other: "··"
};

export const appMark = (application: ApplicationType | string) =>
  APP_MARK[application] ?? "WB";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const PREVIEW_LIMIT = 180;

const preview = (text: string) =>
  text.length > PREVIEW_LIMIT
    ? `${text.slice(0, PREVIEW_LIMIT).trimEnd()}…`
    : text;

const isSelectionEvent = (event: CapturedEvent) =>
  event.pageType === "selection" ||
  event.metadata.captureFocus === "selection";

type CapturedPagesProps = {
  events: CapturedEvent[];
  expanded: boolean;
  busy: boolean;
  paused: boolean;
  addFailed: boolean;
  selection: PageSelection | undefined;
  onToggle: () => void;
  onAddCurrentPage: () => void;
  onAddSelection: () => void;
  onDismissSelection: () => void;
  onRemove: (activityId: string) => void;
};

/**
 * Explicit-capture affordance plus the visible record of what compile holds.
 * Manual captures are marked so provenance is never ambiguous.
 */
export const CapturedPages = ({
  events,
  expanded,
  busy,
  paused,
  addFailed,
  selection,
  onToggle,
  onAddCurrentPage,
  onAddSelection,
  onDismissSelection,
  onRemove
}: CapturedPagesProps) => {
  const current = events.find((event) => event.isCurrent) ?? events[0];
  const limitedAccess = Boolean(current && !current.extractedText.trim());

  return (
    <section className="captured-section">
      <div className="label-row">
        <span className="section-label">Captured pages</span>
        <span className="count-chip">{events.length}</span>
      </div>

      <p className="current-line">
        {current
          ? `${appMark(current.application)} · ${current.title || host(current.url)}`
          : "No page captured yet"}
      </p>

      {limitedAccess ? (
        <span className="muted-line notice-line">
          Limited page access — only the URL and title were captured. Select the
          text you want included, then add the page again.
        </span>
      ) : null}

      {selection && !paused ? (
        <div className="selection-offer">
          <div className="label-row">
            <span className="section-label">Highlighted text</span>
            <button
              type="button"
              className="inline-command"
              onClick={onDismissSelection}
              title="Discard this highlight"
              aria-label="Discard this highlight"
            >
              [×]
            </button>
          </div>
          <blockquote className="selection-quote" title={selection.text}>
            {preview(selection.text)}
          </blockquote>
          <button
            type="button"
            className="command-button selection-button"
            onClick={onAddSelection}
            disabled={busy}
            title="Keep this highlighted text as a source"
          >
            [+ Add highlighted text]
          </button>
          <span className="muted-line selection-hint">
            Held until you add or discard it — deselecting on the page is fine.
          </span>
        </div>
      ) : null}

      <div className="captured-actions">
        <button
          type="button"
          className="command-button"
          onClick={onAddCurrentPage}
          disabled={busy || paused}
          title="Capture the page in the active tab right now"
        >
          [+ Add this page]
        </button>
        <button type="button" className="inline-command" onClick={onToggle}>
          [{expanded ? "Hide" : "Show"} list]
        </button>
      </div>

      {addFailed ? (
        <span className="muted-line notice-line">
          Could not capture the active tab. compile may not have access to this
          page.
        </span>
      ) : null}

      {expanded ? (
        <ol className="captured-list">
          {events.length ? (
            events.map((event) => {
              const manual = captureModeOf(event) === "manual";
              const highlight = isSelectionEvent(event);
              return (
              <li key={event.id} className={highlight ? "is-selection" : ""}>
                <span className="app-mark" aria-hidden="true">
                  {highlight ? "❝" : appMark(event.application)}
                </span>
                <div className="captured-copy">
                  <strong title={event.title}>
                    {event.title || host(event.url)}
                  </strong>
                  {highlight ? (
                    <blockquote
                      className="selection-quote"
                      title={event.extractedText}
                    >
                      {preview(event.extractedText)}
                    </blockquote>
                  ) : null}
                  <small>
                    <span className={`capture-tag ${manual ? "manual" : ""}`}>
                      {highlight
                        ? "Highlighted"
                        : manual
                          ? "Added by you"
                          : "Auto"}
                    </span>
                    {" · "}
                    {host(event.url)}
                  </small>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${event.title || event.url}`}
                  title="Remove this page"
                  disabled={busy}
                  onClick={() => onRemove(event.id)}
                >
                  [×]
                </button>
              </li>
              );
            })
          ) : (
            <li className="muted-line">
              Nothing captured yet. Browse normally, or add the current page.
            </li>
          )}
        </ol>
      ) : null}
    </section>
  );
};
