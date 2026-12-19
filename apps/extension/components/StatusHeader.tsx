import type { ExtensionSession } from "@compile/shared";

export type PanelState =
  | "paused"
  | "observing"
  | "predicting"
  | "retrieving"
  | "compiling"
  | "ready"
  | "low_confidence"
  | "error";

export const panelState = (session: ExtensionSession): PanelState => {
  if (session.paused) return "paused";
  if (session.state === "error") return "error";
  if (session.state === "prompt_ready") return "ready";
  if (session.state === "low_confidence") return "low_confidence";
  if (session.state === "predicting") return "predicting";
  if (session.state === "retrieving") return "retrieving";
  if (session.state === "compiling") return "compiling";
  return "observing";
};

const STATUS_LABEL: Record<PanelState, string> = {
  paused: "Paused",
  observing: "Observing",
  predicting: "Predicting",
  retrieving: "Retrieving",
  compiling: "Compiling",
  ready: "Ready",
  low_confidence: "Needs input",
  error: "Attention"
};

type StatusHeaderProps = {
  session: ExtensionSession;
  state: PanelState;
  onTogglePause: () => void;
  onClear: () => void;
};

export const StatusHeader = ({
  session,
  state,
  onTogglePause,
  onClear
}: StatusHeaderProps) => {
  const working = ["predicting", "retrieving", "compiling"].includes(state);
  return (
    <header className="rail-header">
      <div className="status-group">
        <span
          className={`status-led ${working ? "working" : ""} ${
            state === "paused" ? "idle" : ""
          }`}
          aria-hidden="true"
        />
        <strong aria-live="polite">{STATUS_LABEL[state]}</strong>
      </div>
      <div className="header-actions">
        <button
          type="button"
          onClick={onTogglePause}
          title={session.paused ? "Resume observation" : "Pause observation"}
        >
          [{session.paused ? "Resume" : "Pause"}]
        </button>
        <button type="button" onClick={onClear} title="Clear this session">
          [Clear]
        </button>
      </div>
    </header>
  );
};
