# Low-confidence fixture

Proves compile can decline. A proactive system that cannot abstain is not
trustworthy, so this scenario is worth demoing rather than hiding.

Sequence:

1. `/workspace/trail-conditions` — or any unrelated article
2. A second unrelated page (weather, recipe, shopping)
3. An unrelated repository or news homepage
4. Claude

Expected:

- `state: low_confidence`
- `abstain: true`
- Confidence below `0.45`
- No compiled prompt until the user describes the task
- Candidate tasks omitted, or shown at visibly low confidence

## What makes this hard

These pages are recent, real, and full of prose. Nothing about their *format*
distinguishes them from work pages — only the absence of a shared entity, a task
artifact, and any user selection does. Surface-level text similarity is not
topical coherence, and a scorer that confuses the two will confidently compile a
prompt about pancakes.

Eval coverage: `abstain-unrelated-leisure` and `abstain-bare-landing-pages` in
`apps/api/tests/fixtures/eval-set.ts`.
