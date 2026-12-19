import type { PanelState } from "./StatusHeader";

const COPY: Partial<Record<PanelState, { line: string; sub?: string }>> = {
  predicting: {
    line: "Understanding what you are working on…"
  },
  retrieving: {
    line: "Gathering the smallest useful context bundle…"
  },
  compiling: {
    line: "Gathering the smallest useful context bundle…",
    sub: "Writing the prompt."
  }
};

type StateViewProps = {
  state: PanelState;
  eventCount: number;
  paused: boolean;
  canCompile: boolean;
  busy: boolean;
  onCompile: () => void;
};

/** Observing / predicting / retrieving, per §24.3. */
export const StateView = ({
  state,
  eventCount,
  paused,
  canCompile,
  busy,
  onCompile
}: StateViewProps) => {
  const copy = COPY[state];

  if (copy) {
    return (
      <section className="process-state working-state" aria-live="polite">
        <span className="section-label">Predicted intent</span>
        <p>
          {copy.line}
          <span className="blink">_</span>
        </p>
        {copy.sub ? <span className="muted-line">{copy.sub}</span> : null}
        <div className="working-bar" aria-hidden="true">
          <span />
        </div>
      </section>
    );
  }

  if (state === "paused") {
    return (
      <section className="process-state">
        <span className="section-label">Predicted intent</span>
        <p>Observation paused.</p>
        <span className="muted-line">
          Nothing is being captured. Resume when you want compile watching
          again.
        </span>
      </section>
    );
  }

  return (
    <section className="process-state observing-state" aria-live="polite">
      <span className="section-label">Predicted intent</span>
      <p>
        Observing your work
        <span className="pulse-dot" aria-hidden="true" />
      </p>
      <span className="muted-line">
        {eventCount} page{eventCount === 1 ? "" : "s"} captured this session.
        Keep working — compile prepares a prompt at the next task boundary.
      </span>
      <button
        className="command-button"
        type="button"
        disabled={busy || paused || !canCompile}
        onClick={onCompile}
      >
        [Compile current context →]
      </button>
    </section>
  );
};
