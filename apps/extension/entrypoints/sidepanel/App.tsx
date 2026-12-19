import { useEffect, useMemo, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { CapturedPages } from "../../components/CapturedPages";
import { ConfidenceBadge } from "../../components/ConfidenceBadge";
import { DebugPanel } from "../../components/DebugPanel";
import { ErrorPanel } from "../../components/ErrorPanel";
import { SourceCard } from "../../components/SourceCard";
import { StateView } from "../../components/StateView";
import { StatusHeader, panelState } from "../../components/StatusHeader";
import {
  capturedEvents,
  useActiveSelection,
  useExtensionSession
} from "../../hooks/useExtensionSession";
import { API_BASE_URL } from "./config";

export const App = () => {
  const { session, sending, send } = useExtensionSession();
  const { selection, clearSelection } = useActiveSelection(
    !session?.paused
  );
  const [correction, setCorrection] = useState("");
  const [removedSourceIds, setRemovedSourceIds] = useState<string[]>([]);
  const [hiddenActivityIds, setHiddenActivityIds] = useState<string[]>([]);
  const [editedPrompt, setEditedPrompt] = useState("");
  const [copied, setCopied] = useState(false);
  const [editingTask, setEditingTask] = useState(false);
  const [showCaptured, setShowCaptured] = useState(false);
  const [addFailed, setAddFailed] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const response = session?.response;
  const state = session ? panelState(session) : "observing";

  const events = useMemo(() => {
    const hidden = new Set(hiddenActivityIds);
    return capturedEvents(session)
      .filter((event) => !hidden.has(event.id))
      .reverse();
  }, [session, hiddenActivityIds]);

  useEffect(() => {
    if (response?.compiledPrompt?.promptText) {
      setEditedPrompt(response.compiledPrompt.promptText);
    }
  }, [response?.compiledPrompt?.promptText]);

  useEffect(() => {
    setRemovedSourceIds([]);
    setHiddenActivityIds([]);
  }, [session?.sessionId]);

  const recompile = async (nextRemoved = removedSourceIds) => {
    await send({
      type: "COMPILE_NOW",
      force: true,
      ...(correction.trim() ? { userCorrection: correction.trim() } : {}),
      ...(nextRemoved.length ? { removedSourceIds: nextRemoved } : {})
    });
  };

  const removeSource = async (id: string) => {
    const next = [...new Set([...removedSourceIds, id])];
    setRemovedSourceIds(next);
    await recompile(next);
  };

  const addCurrentPage = async () => {
    setAddFailed(false);
    try {
      await send({ type: "ADD_CURRENT_PAGE" });
      setShowCaptured(true);
    } catch {
      setAddFailed(true);
    }
  };

  const addSelection = async () => {
    if (!selection) return;
    setAddFailed(false);
    try {
      await send({ type: "ADD_SELECTION", selection });
      clearSelection();
      setShowCaptured(true);
    } catch {
      setAddFailed(true);
    }
  };

  // The background may not know REMOVE_ACTIVITY yet; hide locally either way
  // so the list always reflects what the user asked for.
  const removeActivity = async (activityId: string) => {
    setHiddenActivityIds((ids) => [...new Set([...ids, activityId])]);
    try {
      await send({ type: "REMOVE_ACTIVITY", activityId });
    } catch {
      /* local removal stands */
    }
  };

  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const copyRawContext = () =>
    void copyText(
      events
        .map(
          (event) =>
            `## ${event.title || event.url}\n${event.url}\n\n${event.extractedText}`
        )
        .join("\n\n---\n\n")
    );

  const runPrompt = async () => {
    await copyText(editedPrompt);
    await browser.tabs.create({ url: "https://chatgpt.com/" });
  };

  const resetSession = () => {
    setCorrection("");
    setRemovedSourceIds([]);
    setHiddenActivityIds([]);
    setEditedPrompt("");
    setEditingTask(false);
    setAddFailed(false);
    clearSelection();
    void send({ type: "CLEAR_SESSION" });
  };

  if (!session) {
    return (
      <main className="terminal-shell loading-shell">
        <span className="cursor-line">
          Connecting<span>_</span>
        </span>
      </main>
    );
  }

  return (
    <main className="terminal-shell">
      <fieldset className="terminal-frame">
        <legend>compile</legend>

        <StatusHeader
          session={session}
          state={state}
          onTogglePause={() =>
            void send({ type: "SET_PAUSED", paused: !session.paused })
          }
          onClear={resetSession}
        />

        <CapturedPages
          events={events}
          expanded={showCaptured}
          busy={sending}
          paused={session.paused}
          addFailed={addFailed}
          selection={selection}
          onToggle={() => setShowCaptured((value) => !value)}
          onAddCurrentPage={() => void addCurrentPage()}
          onAddSelection={() => void addSelection()}
          onDismissSelection={clearSelection}
          onRemove={(id) => void removeActivity(id)}
        />

        <div className="terminal-rule" />

        {state === "error" ? (
          <ErrorPanel
            message={session.error ?? "The compiler returned an error."}
            backendUrl={API_BASE_URL}
            busy={sending}
            canCopyContext={events.length > 0}
            onRetry={() => void recompile()}
            onCopyContext={copyRawContext}
          />
        ) : null}

        {["observing", "paused", "predicting", "retrieving", "compiling"].includes(
          state
        ) ? (
          <StateView
            state={state}
            eventCount={events.length}
            paused={session.paused}
            canCompile={events.length > 0}
            busy={sending}
            onCompile={() => void recompile()}
          />
        ) : null}

        {state === "low_confidence" && response ? (
          <section className="process-state">
            <span className="section-label">Predicted intent</span>
            <p>Not confident enough to guess.</p>
            <ConfidenceBadge
              confidence={response.prediction.confidence}
              explanation={response.prediction.confidenceExplanation}
            />
            {response.prediction.candidateTasks?.length ? (
              <ul className="candidate-list">
                {response.prediction.candidateTasks.map((candidate) => (
                  <li key={candidate.task}>
                    <button
                      type="button"
                      onClick={() => {
                        setCorrection(candidate.task);
                        void recompile();
                      }}
                      disabled={sending}
                    >
                      {candidate.task}
                    </button>
                    <small>{Math.round(candidate.confidence * 100)}%</small>
                  </li>
                ))}
              </ul>
            ) : null}
            <form
              className="task-editor always-visible"
              onSubmit={(event) => {
                event.preventDefault();
                void recompile();
              }}
            >
              <label htmlFor="describe-task">Describe the task</label>
              <textarea
                id="describe-task"
                value={correction}
                onChange={(event) => setCorrection(event.target.value)}
                placeholder="Draft a concise customer update…"
              />
              <button
                className="command-button"
                type="submit"
                disabled={!correction.trim() || sending}
              >
                [Compile →]
              </button>
            </form>
          </section>
        ) : null}

        {state === "ready" && response ? (
          <>
            <section className="intent-section">
              <span className="section-label">Predicted intent</span>
              <h1>{response.prediction.task}</h1>
              <p className="muted-line">{response.prediction.likelyGoal}</p>
              <ConfidenceBadge
                confidence={response.prediction.confidence}
                explanation={response.prediction.confidenceExplanation}
              />
            </section>

            <section className="context-section">
              <div className="label-row">
                <span className="section-label">Context selected</span>
                <span className="count-chip">{response.context.length}</span>
              </div>
              {response.context.length ? (
                <div className="source-cards">
                  {response.context.map((item) => (
                    <SourceCard
                      key={item.id}
                      item={item}
                      disabled={sending}
                      onRemove={(id) => void removeSource(id)}
                    />
                  ))}
                </div>
              ) : (
                <p className="muted-line">
                  No supporting context met the bar. The prompt uses the current
                  page only.
                </p>
              )}
              {response.warnings.length ? (
                <ul className="warning-list">
                  {response.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section className="prompt-section">
              <div className="label-row">
                <span className="section-label">Compiled prompt</span>
                <span className="model-label">
                  {response.modelMode === "openai" ? "model" : "local"}
                </span>
              </div>
              <textarea
                ref={promptRef}
                className="prompt-editor"
                aria-label="Compiled prompt"
                value={editedPrompt}
                onChange={(event) => setEditedPrompt(event.target.value)}
              />
              <div className="prompt-actions">
                <button
                  type="button"
                  onClick={() => promptRef.current?.focus()}
                >
                  [Edit]
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(editedPrompt)}
                  disabled={!editedPrompt}
                >
                  [{copied ? "Copied ✓" : "Copy"}]
                </button>
                <button
                  type="button"
                  onClick={() => void runPrompt()}
                  disabled={!editedPrompt}
                  title="Copy the prompt and open ChatGPT. Nothing is submitted automatically."
                >
                  [Run →]
                </button>
              </div>
            </section>

            <section className="refine-section">
              <button
                type="button"
                className="inline-command"
                onClick={() => setEditingTask((value) => !value)}
              >
                [{editingTask ? "Cancel correction" : "Not right? Correct it"}]
              </button>
              {editingTask ? (
                <form
                  className="task-editor"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void recompile();
                  }}
                >
                  <label htmlFor="correction">Replacement intent</label>
                  <textarea
                    id="correction"
                    value={correction}
                    onChange={(event) => setCorrection(event.target.value)}
                    placeholder="Write one concise PR comment…"
                  />
                  <button
                    type="submit"
                    className="command-button"
                    disabled={!correction.trim() || sending}
                  >
                    [Recompile →]
                  </button>
                </form>
              ) : null}
            </section>
          </>
        ) : null}

        <DebugPanel
          sessionId={session.sessionId}
          events={events}
          response={response}
          backendUrl={API_BASE_URL}
        />

        <footer className="rail-footer">
          <span>session-only</span>
          <span>review before send</span>
        </footer>
      </fieldset>
    </main>
  );
};
