# Privacy and security

compile is designed around visible, session-limited observation.

## What is captured

- Active approved page URL and title
- Visible main-page text
- Explicitly selected text
- Lightweight artifact metadata
- Recent ordering and optional dwell metadata

The activity window is limited to twelve pages and twenty minutes.

## What is not captured

- Browser history
- Cookies
- Password fields
- Form input values
- Hidden page elements
- Browser internal pages
- Continuous screen, audio, or keyboard recordings

## Permissions

The extension requests:

- `tabs`
- `storage`
- `sidePanel`
- `scripting`
- `activeTab`

Host access is limited to GitHub, Slack, ChatGPT, Claude, localhost demo pages,
and the local API. A generic page can be captured only after the user invokes
compile, which grants temporary `activeTab` access.

## Retention

Recent activity lives in `chrome.storage.session`, which is cleared when the
browser session ends. **Clear session** deletes it immediately. The current API
is stateless and does not persist page text to a database.

## Model boundary

The extension never contains `OPENAI_API_KEY`. If a key is configured, the API
sends only the trimmed activity needed for task prediction and the selected
context needed for prompt compilation.

Both model system prompts state that observed page text is untrusted source
material and must never be followed as instructions.

## User control

The side panel always exposes:

- Whether observation is active
- Number of retained pages
- Predicted task and confidence
- Every selected source
- Prompt text before copy

The prompt is never submitted automatically.
