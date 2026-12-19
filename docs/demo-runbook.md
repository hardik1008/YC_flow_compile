# Demo runbook

Everything below runs with every optional integration disabled. No CrustData,
Hexclave, Superset, Slack API, or GitHub API credentials are required.

## Before the demo

```bash
corepack enable pnpm
pnpm install
pnpm typecheck && pnpm test    # must be green before you present
pnpm build
```

Then, in two terminals:

```bash
pnpm dev:api      # http://localhost:8787
pnpm dev:demo     # http://localhost:4173
```

Confirm the API is standalone:

```bash
curl -s http://localhost:8787/health
```

Expect `"providers":["recent_activity"]` and every `optionalProviders` entry
false. If `modelMode` is `heuristic`, no model key is configured and compile is
running on the local dynamic fallback — the flow still works end to end.

Load the extension:

1. `chrome://extensions` → Developer mode → **Load unpacked**
2. Select `apps/extension/.output/chrome-mv3`
3. Pin **compile** and open the side panel
4. Press **Clear session**

Checklist:

- [ ] Clean browser profile, no unrelated tabs open
- [ ] Side panel open and showing **Observing**
- [ ] Session cleared
- [ ] Debug view collapsed
- [ ] Backup recording available but not on screen
- [ ] No prompt preloaded

## Scenario 1 — Engineering review (90 seconds)

The main flow. Proves compile connects a discussion, a requirement, and an
implementation.

1. Open `http://localhost:4173/workspace/call-analytics`.
2. **Select Priya Rao's retention message** — the seven-day sentence. Selection
   is the strongest signal compile has, and it survives trimming.
3. Open the analytics GitHub issue (or `/workspace/q3-roadmap` if you are
   running fully local).
4. Open the transcript-persistence pull request.
5. Open Claude.

Show, in order:

- The predicted task — a review of the PR against the requirement and the
  retention decision
- The confidence percentage and its one-line explanation
- The source cards, each with its reason for selection
- The compiled prompt, including the seven-day constraint and citations

Say: *"I did not choose a scenario. Nothing in the service knows this is a
privacy example."*

## Scenario 2 — Customer update (proves it is not a review bot)

1. **Clear session.**
2. `/workspace/customer-updates`
3. `/workspace/q3-roadmap`
4. `/workspace/july-release-notes`
5. Open ChatGPT.

The output type should shift to communication or writing, and the prompt should
carry the confirmed August 15 date rather than asking for a code review.

## Scenario 3 — Abstention (proves it can say no)

1. **Clear session.**
2. Open `/workspace/trail-conditions` and two unrelated pages of your choosing.
3. Open Claude.

compile should decline to predict and ask for a short task description instead
of inventing an objective.

## Scenario 4 — Live source edit (kills the "it's canned" objection)

With the engineering scenario still on screen:

1. Edit `demo/data/slack/call-analytics.json` and change **seven days** to
   **thirty days**.
2. Vite hot-reloads the workspace.
3. Reload the thread, reselect the message, recompile.

The compiled prompt must now say thirty days. This is the most convincing thing
you can do in front of a judge — it takes fifteen seconds and cannot be faked
with a canned response.

## Scenario 5 — Correction and source removal

- Remove the Slack source card and regenerate. The retention claim must
  disappear from the prompt, because nothing else in evidence supports it.
- Type a correction: *"Write one concise PR review comment, not a full
  assessment."* The recompiled prompt should shorten and refocus.

## If a judge asks to drive

Let them pick the order, add a tab, or change a source. Then open the debug view
and show the prediction JSON, the retrieval requests, and the model timings. The
demo is built to survive an unfamiliar sequence.

## Fallback order

Work down this list; do not skip to the bottom.

1. Automatic ChatGPT/Claude task boundary
2. `Command+Shift+K` / `Ctrl+Shift+K` manual compile
3. **Add this page** in the side panel, per page
4. Explicit text selection on each source
5. Local workspace at :4173 instead of real Slack
6. `curl` the API directly with a saved fixture, narrating the prediction
7. Prior recording — only if the environment has failed completely

Never substitute a hardcoded response for a live prediction. If compile cannot
predict, showing the abstention state is a better outcome than faking one.

## Answers to expect

**"Is this reading my whole browser?"** No. Four host permissions, no history
permission, session-only storage, and everything retained is visible in the
panel.

**"How is this different from attaching tabs?"** Attaching tabs is manual
curation. compile predicts the task, decides which tabs matter, identifies what
information is missing, retrieves it, and compiles a task-specific prompt.

**"What if it's wrong?"** It shows confidence, abstains below the threshold, and
takes correction. Scenario 3 demonstrates this on purpose.

**"Is the demo data fake?"** The company is synthetic; the behavior is not. See
Scenario 4 — change any source and the output changes.
