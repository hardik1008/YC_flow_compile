# compile

**Your work already contains the prompt. compile makes it ready.**

compile is a Chrome side-panel extension and lightweight TypeScript API that
turns a short, permissioned window of browser activity into a source-grounded
prompt for ChatGPT, Claude, or another AI assistant.

This repository implements the standalone P0/P1 flow from
[`compile_prd.md`](./compile_prd.md):

- Active-tab observation on approved hosts
- Generic, GitHub, and Slack page extraction
- Selected-text preservation and sensitive-value redaction
- ChatGPT and Claude task-boundary detection
- Structured task prediction and prompt compilation
- Transparent confidence and source cards
- Task correction, source removal, prompt editing, and copy
- Pause and clear controls
- Low-confidence abstention
- Synthetic Northstar Voice demo workspace
- Dynamic local fallback when no API key is configured

Optional sponsor and external integrations are disabled and are not required.
Hexclave authentication is available behind `ENABLE_HEXCLAVE`; see
[docs/hexclave.md](docs/hexclave.md).

## Repository

```text
apps/
  api/             Express + OpenAI Responses API + local fallback
  extension/       WXT Manifest V3 extension + React side panel
  demo-workspace/  Synthetic Northstar Voice source pages
packages/
  shared/          Zod schemas, contracts, constants
demo/              Scenario fixtures and demo notes
docs/              Architecture, privacy, and integration notes
```

## Quick start

Requirements:

- Node.js 20 or later
- pnpm 11 (`corepack enable pnpm`)
- Chrome with Side Panel support

```bash
corepack enable pnpm
pnpm install
cp .env.example .env
pnpm dev
```

The services start at:

- API: `http://localhost:8787`
- Demo workspace: `http://localhost:4173`
- WXT extension development runner: managed by WXT

`pnpm dev` launches a separate temporary Chrome profile for extension
development. Changes hot-reload in that browser.

An OpenAI key is optional for local development. Without one, compile uses a
generic, dynamic heuristic model. It scores page relationships, infers an
output type, abstains on unrelated activity, and compiles only the observed
evidence. It contains no scenario IDs, URL-to-answer mappings, or canned demo
prompts.

To use model-backed prediction and compilation:

```env
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-5.6-luna
OPENAI_QUALITY_MODEL=gpt-5.6-terra
ALLOW_HEURISTIC_MODEL_FALLBACK=true
```

The API uses two structured Responses API calls:

1. Predict task and information needs.
2. Compile the selected evidence into a provider-independent prompt.

## Demo data and evaluation

Canonical synthetic content lives in [`demo/data/`](./demo/data). The demo
workspace imports it directly, so editing a JSON file changes what the extension
actually reads — which is how you prove on stage that nothing is canned. See
[`demo/README.md`](./demo/README.md).

Two suites keep that claim honest:

- `apps/api/tests/evaluation.test.ts` — the PRD §27.5 set of ten activity
  sequences across engineering, writing, research, sales, and abstention.
- `apps/api/tests/anti-hardcoding.test.ts` — PRD §31.4. Different sequences must
  produce different tasks, an edited source must change the prompt, a removed
  source must drop its dependent claims, and unrelated tabs must be rejected.

Expectations in both are written against the specification rather than current
behavior, so a failure is a product defect, not a broken test.

## Testing without Chrome

Everything downstream of activity capture is headless. Hand-written activity
JSON exercises the full predict → retrieve → compile path:

```bash
pnpm dev:api
curl -s -X POST http://localhost:8787/v1/compile-session \
  -H 'content-type: application/json' \
  -d '{"sessionId":"local","destination":"claude","activity":[...]}'
```

Only capture itself — tab events, DOM adapters, the side panel — needs the
extension loaded.

## Load the production extension

```bash
pnpm build
```

Then:

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Choose **Load unpacked**.
4. Select `apps/extension/.output/chrome-mv3`.
5. Pin **compile** and open its side panel.

If you prefer to test the unpacked production build in your normal Chrome
profile, run only the backing services:

```bash
pnpm dev:services
```

After extension code changes, run `pnpm build` and click **Reload** on compile
in `chrome://extensions`. Existing demo tabs do not need to be reloaded:
opening the side panel captures the active permitted page.

## Demo

1. Start the API and demo workspace with `pnpm dev`.
2. Open `http://localhost:4173/workspace/call-analytics`.
3. Select Priya Rao’s retention message.
4. Visit a relevant GitHub issue and pull request, or use the API fixtures.
5. Open ChatGPT or Claude.
6. Review the predicted task, sources, and compiled prompt.

For the writing flow:

1. Visit `/workspace/customer-updates`.
2. Visit `/workspace/q3-roadmap`.
3. Visit `/workspace/july-release-notes`.
4. Open ChatGPT.

The two sequences produce different task and output types.

## Commands

```bash
pnpm dev
pnpm dev:services
pnpm dev:api
pnpm dev:extension
pnpm dev:demo
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

## Privacy defaults

- No browser-history permission
- No `<all_urls>` host permission
- No automatic prompt submission
- No model key in the extension
- Session-only extension storage
- Explicit pause and clear controls
- Sensitive host and authentication-page denylist
- Password/form elements excluded during extraction
- Source preview before copy

See [`docs/privacy.md`](./docs/privacy.md) for the full data flow.
