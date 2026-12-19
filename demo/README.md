# Demo data

Synthetic content for **Northstar Voice**, a fictional AI call-analysis company.
Northstar Voice is not compile — compile is the product being demonstrated,
Northstar Voice is the company whose work activity is being observed.

Nothing here is real customer, employer, or confidential information.

## Why synthetic data is not a fake demo

The company is mocked. The behavior is not.

compile still has to decide, at run time, which pages are related, which one is
the artifact in focus, which are noise, what information is missing, and whether
it is confident enough to answer at all. Controlling the source material is what
makes those decisions *checkable* — a judge can read every input and verify the
output followed from it.

The rule: **mock the company, never the prediction.**

## Layout

```text
demo/
├── data/
│   ├── slack/          Channel threads (§29.7 messages, verbatim)
│   ├── artifacts/      Roadmap and release notes
│   ├── github/         Issue and pull-request definitions
│   └── noise/          An unrelated page for noise-rejection testing
└── scenarios/          Per-scenario walkthrough notes
```

`demo/data/` is canonical. The demo workspace at
`apps/demo-workspace/src/data.ts` imports these files directly, so editing the
JSON changes what the extension actually reads. Do not edit the workspace's page
content by hand.

## Editing a source live

This is the strongest anti-hardcoding demonstration available, and it is worth
rehearsing:

1. Open `demo/data/slack/call-analytics.json`.
2. Change Priya Rao's **seven days** to **thirty days**.
3. Vite hot-reloads `http://localhost:4173`.
4. Recompile.

The compiled prompt must now reflect thirty days. `apps/api/tests/anti-hardcoding.test.ts`
asserts exactly this transformation, so a regression fails CI rather than the
demo.

## Recreating the GitHub repository

`demo/data/github/` defines the artifacts for a public repo named
`<YOUR_GITHUB_USERNAME>/compile-demo-company`. Use a separate repository from
the compile extension itself, so the observed work reads as a real customer
codebase.

`issues.json` holds three issues; `pull-requests.json` holds three PRs, each
with an `expectedBehavior` field describing what compile should do when that PR
is the artifact in focus:

| PR | Branch | Should produce |
|---|---|---|
| A | `feature/raw-transcript-persistence` | A confirmed conflict with the retention decision |
| B | `feature/redacted-transcript-analytics` | Verification, not accusation |
| C | `feature/analytics-event-schema` | Clarifying questions — evidence is incomplete |

Three PRs rather than one is deliberate. It lets you demonstrate that the same
evidence produces a different judgment depending on which implementation is
open, which a canned response cannot do.

The GitHub pages are optional. Every scenario has a fully local path through the
workspace at `:4173`.

## Evaluation set

`apps/api/tests/fixtures/eval-set.ts` holds the ten sequences from PRD §27.5 —
three engineering, two writing, two research, one sales, two that must abstain.

Expectations there are written against the specification, not against current
behavior. **A failing eval case is a product defect, not a broken test.**
