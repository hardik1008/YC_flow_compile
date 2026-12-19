# Hexclave authentication (optional)

Hexclave supplies compile's user identity: users sign in against Hexclave,
Hexclave mints a signed access token, and the API verifies that token instead of
compile building sessions, passwords, or OAuth of its own.

It is off by default. With `ENABLE_HEXCLAVE=false` the API runs exactly as
before — unauthenticated — because the P0 flow must never require a sponsor
integration (PRD §5.5).

## What it changes

| | `ENABLE_HEXCLAVE=false` | `ENABLE_HEXCLAVE=true` |
| --- | --- | --- |
| `/v1/predict`, `/v1/compile`, `/v1/compile-session`, `/v1/feedback` | open | require a valid access token |
| `/health` | open | open (so the demo can show the flag is live) |

`/health` reports the mode as `auth`.

## How verification works

`hexclaveAuth` (`apps/api/src/middleware/hexclave-auth.ts`) reads the access
token from `x-stack-access-token` (or an `Authorization: Bearer` header),
verifies it locally against the project JWKS with ES256, checks the audience
matches the project id, and pins the `sub` claim to `response.locals.userId`.

Local JWKS verification is used rather than the `/users/me` REST check so the
compile path adds no round trip to Hexclave. `createRemoteJWKSet` handles key
caching and rotation.

A verification failure returns a flat `401` — the reason is logged server-side
but never returned, so a caller cannot probe which part of a token was wrong.

## Setup

```bash
hexclave dev --config-file ./hexclave.config.ts
```

`hexclave dev` injects `HEXCLAVE_PROJECT_ID` and `HEXCLAVE_SECRET_SERVER_KEY`
automatically. Set them by hand only when pointing at a cloud project at
`app.hexclave.com`. Then in `.env`:

```env
ENABLE_HEXCLAVE=true
```

## Not implemented

- **Extension-side login.** The extension does not yet obtain or send an access
  token, so turning this flag on will 401 the extension until that lands.
- **Anything keyed to the user.** `response.locals.userId` is populated and
  ready, but nothing reads it yet: per-user source configuration is the natural
  next step.
- **Connector-secret storage.** Hexclave's Data Vault would be the natural home
  for `GITHUB_TOKEN` and `CRUSTDATA_API_KEY`; those still come from `.env`.
