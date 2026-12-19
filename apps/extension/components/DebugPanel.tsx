import type { CompileSessionResponse } from "@compile/shared";
import { useState } from "react";
import { captureModeOf } from "../lib/activity-score";
import type { CapturedEvent } from "../hooks/useExtensionSession";

type DebugPanelProps = {
  sessionId: string;
  events: CapturedEvent[];
  response: CompileSessionResponse | undefined;
  backendUrl: string;
};

const ms = (value: number) => `${Math.round(value)}ms`;

/** §26.3 — proof the system is real. Collapsed by default; never in the demo. */
export const DebugPanel = ({
  sessionId,
  events,
  response,
  backendUrl
}: DebugPanelProps) => {
  const [open, setOpen] = useState(false);

  return (
    <section className="debug-section">
      <button
        type="button"
        className="inline-command"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        [{open ? "−" : "+"} Debug]
      </button>

      {open ? (
        <div className="debug-body">
          <dl className="debug-meta">
            <dt>Session</dt>
            <dd>{sessionId}</dd>
            <dt>Backend</dt>
            <dd>{backendUrl}</dd>
            <dt>Activity</dt>
            <dd>{events.length} events</dd>
            <dt>Mode</dt>
            <dd>{response?.modelMode ?? "—"}</dd>
          </dl>

          {response ? (
            <>
              <h4>Timings</h4>
              <dl className="debug-meta">
                <dt>Prediction</dt>
                <dd>{ms(response.timing.predictionMs)}</dd>
                <dt>Retrieval</dt>
                <dd>{ms(response.timing.retrievalMs)}</dd>
                <dt>Compilation</dt>
                <dd>{ms(response.timing.compilationMs)}</dd>
                <dt>Total</dt>
                <dd>{ms(response.timing.totalMs)}</dd>
              </dl>

              <h4>Retrieval requests</h4>
              {response.prediction.retrievalRequests.length ? (
                <ul className="debug-list">
                  {response.prediction.retrievalRequests.map((request, i) => (
                    <li key={`${request.source}-${i}`}>
                      <strong>{request.source}</strong>
                      {request.required ? " (required)" : " (optional)"} —{" "}
                      {request.query || "—"}
                      <small>{request.reason}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted-line">None issued.</p>
              )}

              <h4>Context IDs</h4>
              {response.context.length ? (
                <ul className="debug-list">
                  {response.context.map((item) => (
                    <li key={item.id}>
                      <code>{item.id}</code>
                      <small>
                        {item.sourceType} · rel{" "}
                        {item.relevanceScore.toFixed(2)} · auth{" "}
                        {item.authorityScore.toFixed(2)} · rec{" "}
                        {item.recencyScore.toFixed(2)}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted-line">No context selected.</p>
              )}

              {response.warnings.length ? (
                <>
                  <h4>Warnings</h4>
                  <ul className="debug-list">
                    {response.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </>
              ) : null}

              <h4>Prediction JSON</h4>
              <pre className="debug-json">
                {JSON.stringify(response.prediction, null, 2)}
              </pre>
            </>
          ) : (
            <p className="muted-line">No compile response yet.</p>
          )}

          <h4>Activity input</h4>
          <pre className="debug-json">
            {JSON.stringify(
              events.map((event) => ({
                id: event.id,
                application: event.application,
                pageType: event.pageType,
                normalizedUrl: event.normalizedUrl,
                captureMode: captureModeOf(event),
                score: event.score ?? event.metadata.score,
                isCurrent: event.isCurrent,
                chars: event.extractedText.length
              })),
              null,
              2
            )}
          </pre>
        </div>
      ) : null}
    </section>
  );
};
