# Architecture

compile preserves a narrow, provider-independent pipeline:

```text
Approved active pages
  → page adapters
  → session activity window
  → task prediction
  → retrieval providers
  → prompt compilation
  → user review and copy
```

## Extension

The WXT Manifest V3 extension has three runtime surfaces:

- `content.ts` extracts visible content from GitHub, Slack, ChatGPT, Claude, and
  the local demo workspace.
- `background.ts` owns activity capture, deduplication, task-boundary
  detection, session state, and API calls.
- `sidepanel/` renders observation, prediction, source, correction, and prompt
  states.

Generic pages are accessible only after the manual shortcut or Compile action,
using Chrome's temporary `activeTab` permission. The manifest does not request
`<all_urls>`.

## API

`POST /v1/compile-session` runs:

1. Schema validation.
2. Task prediction.
3. Confidence policy.
4. Task-conditioned provider routing.
5. Context ranking and budgeting.
6. Prompt compilation.

The model layer is an interface with two implementations:

- `OpenAIModelClient` uses the Responses API with Zod-backed Structured
  Outputs.
- `HeuristicModelClient` provides a dynamic offline development path and safe
  fallback.

When an OpenAI key is configured and fallback is enabled,
`ResilientModelClient` uses the local model only after a provider error.

## Retrieval

The registered P0 provider is `RecentActivityProvider`. It:

- Uses only activity IDs selected by prediction
- Always prioritizes the current artifact
- Preserves explicitly selected text
- Removes user-excluded source IDs
- Enforces per-item character budgets

The `ContextProvider` interface is ready for optional GitHub, Slack, and company
data providers. Missing or failed optional providers become warnings and do not
break the standalone prompt.

## Trust boundaries

- The extension sees only approved active pages or a user-invoked `activeTab`.
- The API holds model credentials.
- Observed text is marked as untrusted data in both model prompts.
- The source content cannot choose tools or cause external actions.
- The user must explicitly copy or route the final prompt.
