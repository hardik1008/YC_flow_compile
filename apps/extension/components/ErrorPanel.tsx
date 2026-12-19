type ErrorPanelProps = {
  message: string;
  backendUrl: string;
  busy: boolean;
  canCopyContext: boolean;
  onRetry: () => void;
  onCopyContext: () => void;
};

const UNREACHABLE = /failed to fetch|networkerror|load failed|aborted|econnrefused|fetch failed/i;

/** §25.1 / §25.2 — name the failure, show the backend URL, offer a way out. */
export const ErrorPanel = ({
  message,
  backendUrl,
  busy,
  canCopyContext,
  onRetry,
  onCopyContext
}: ErrorPanelProps) => {
  const unreachable = UNREACHABLE.test(message);
  return (
    <section className="process-state error-state" role="alert">
      <span className="section-label">Compiler error</span>
      <p>
        {unreachable
          ? "compile could not reach the local compiler."
          : message}
      </p>
      {unreachable ? (
        <span className="muted-line">{message}</span>
      ) : null}
      <dl className="error-meta">
        <dt>Backend</dt>
        <dd>{backendUrl}</dd>
      </dl>
      <div className="error-actions">
        <button
          type="button"
          className="command-button"
          onClick={onRetry}
          disabled={busy}
        >
          [Retry →]
        </button>
        <button
          type="button"
          className="inline-command"
          onClick={onCopyContext}
          disabled={!canCopyContext}
          title="Copy the captured pages so nothing is lost"
        >
          [Copy raw context]
        </button>
      </div>
    </section>
  );
};
