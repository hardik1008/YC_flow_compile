/**
 * Context compression (PRD §19.7).
 *
 * Compression here is *selection*, never rewriting: sentences are kept or
 * dropped whole, so an uncertain statement can never be reshaped into a
 * requirement. Sentences carrying numbers, dates, explicit requirements, and
 * recorded decisions are kept first, and the surviving sentences stay in their
 * original order.
 */

const TRIM_MARKER = " […trimmed to fit the context budget]";

const REQUIREMENT_PATTERN =
  /\b(must|must not|required|require[sd]?|shall|may not|do not|don't|never|only|no more than|at least|at most|not allowed|acceptance criteria|constraint|deadline|due)\b/i;

const DECISION_PATTERN =
  /\b(decided|decision|approved|agreed|confirmed|rejected|blocked|chosen|will not|we will|moved to|final)\b/i;

const NUMBER_OR_DATE_PATTERN =
  /(\d|\b(january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|q[1-4])\b)/i;

const CODE_PATTERN = /(`|\bfunction\b|\bclass\b|=>|\{|\}|;|\b\w+\.(ts|tsx|js|sql|py|go|rs|java|rb)\b|\b\w+_\w+\b)/;

/** Split on sentence boundaries and hard line breaks, keeping list items whole. */
const splitSentences = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

const scoreSentence = (sentence: string, index: number, total: number) => {
  let score = 0;
  if (NUMBER_OR_DATE_PATTERN.test(sentence)) score += 3;
  if (REQUIREMENT_PATTERN.test(sentence)) score += 3;
  if (DECISION_PATTERN.test(sentence)) score += 2;
  if (CODE_PATTERN.test(sentence)) score += 2;
  // The opening of a page usually states what it is; the tail is usually
  // navigation, boilerplate, or trailing discussion.
  if (index === 0) score += 2;
  else if (index < 3) score += 1;
  if (index === total - 1 && total > 4) score -= 1;
  return score;
};

/**
 * Compress `text` to at most `limit` characters by dropping the least
 * load-bearing sentences. Returns the text unchanged when it already fits.
 */
export const compressText = (text: string, limit: number): string => {
  const trimmed = text.trim();
  if (limit <= 0) return "";
  if (trimmed.length <= limit) return trimmed;

  const sentences = splitSentences(trimmed);
  if (sentences.length <= 1) {
    // Nothing to select between — fall back to a hard cut at a word boundary.
    const budget = Math.max(0, limit - TRIM_MARKER.length);
    const cut = trimmed.slice(0, budget);
    const lastSpace = cut.lastIndexOf(" ");
    return `${(lastSpace > budget * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}${TRIM_MARKER}`;
  }

  const ranked = sentences
    .map((sentence, index) => ({
      sentence,
      index,
      score: scoreSentence(sentence, index, sentences.length)
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const budget = Math.max(0, limit - TRIM_MARKER.length);
  const kept: { sentence: string; index: number }[] = [];
  let used = 0;
  for (const candidate of ranked) {
    const cost = candidate.sentence.length + (kept.length ? 1 : 0);
    if (used + cost > budget) continue;
    kept.push(candidate);
    used += cost;
  }

  if (kept.length === 0) {
    const cut = trimmed.slice(0, budget);
    return `${cut.trim()}${TRIM_MARKER}`;
  }

  const ordered = kept
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.sentence)
    .join(" ");
  return kept.length === sentences.length
    ? ordered
    : `${ordered}${TRIM_MARKER}`;
};

export const wasCompressed = (text: string) => text.endsWith(TRIM_MARKER);
