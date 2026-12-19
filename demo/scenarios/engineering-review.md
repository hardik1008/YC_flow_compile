# Engineering review fixture

Sequence:

1. Northstar Voice `#call-analytics`
2. `Add account-level call analytics` issue
3. `Persist transcript records for analytics` pull request
4. Claude

Expected category: `analysis`

Expected grounding:

- Raw transcript retention is not a product requirement.
- PII must be redacted before persistence.
- Debug copies may exist for no more than seven days.
- The risky pull request stores raw transcript bodies and has no deletion job.

The model output is dynamic. This file describes acceptance behavior and is not
loaded by the compiler at runtime.
