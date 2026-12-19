# Sales research fixture

Demonstrates a company-centric task, and doubles as the standalone-versus-
enriched comparison if CrustData is ever enabled.

Sequence:

1. `/workspace/sales-research` — internal account thread
2. The prospect's own website
3. ChatGPT

Expected:

- A discovery-preparation task, not a code review
- Internal account context and external company context kept visibly separate
- Unsupported claims about the company called out rather than asserted

## Standalone path

With `ENABLE_CRUSTDATA=false` — the default — compile must still compile a
usable prompt from the internal thread plus the company page currently open.
This is the version that must work on stage.

## Enriched path

With `ENABLE_CRUSTDATA=true`, a `public_web` retrieval request may add
structured company fields. It must *add* to the standalone result, never replace
it, and its failure must degrade to the standalone path with a warning.

If the domain match is ambiguous, omit enrichment rather than guessing.

Eval coverage: `sales-discovery-prep` in `apps/api/tests/fixtures/eval-set.ts`.
