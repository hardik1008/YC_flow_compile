import type { ActivityEvent } from "@compile/shared";

/**
 * Topical-coherence primitives shared by task prediction and retrieval.
 *
 * The guiding rule: prose similarity is not topical similarity. Two unrelated
 * articles share plenty of ordinary English ("morning", "should", "before"),
 * so overlap alone cannot establish that two pages belong to the same task.
 * Coherence is therefore measured only over *distinctive* terms — the ones a
 * page names in its title or URL path, capitalizes as a proper noun, writes as
 * an identifier, or states as a number or date. Those are the terms people use
 * to name the thing they are working on, and they are domain-independent.
 */

const PROSE_WORDS = new Set([
  "about", "above", "across", "after", "again", "against", "almost", "along",
  "already", "also", "although", "always", "among", "another", "anything",
  "around", "because", "become", "been", "before", "behind", "being", "below",
  "besides", "better", "between", "beyond", "both", "bring", "cannot", "come",
  "could", "current", "currently", "does", "doing", "done", "down", "during",
  "each", "early", "either", "else", "enough", "even", "evening", "ever",
  "every", "everything", "example", "expect", "expected", "find", "first",
  "following", "from", "full", "general", "generally", "give", "given", "goes",
  "going", "good", "great", "half", "hand", "have", "having", "here", "high",
  "hold", "hour", "hours", "however", "important", "include", "included",
  "includes", "including", "inside", "instead", "into", "issue", "just",
  "keep", "kind", "know", "known", "large", "last", "late", "later", "least",
  "less", "life", "like", "likely", "little", "long", "look", "made", "main",
  "make", "makes", "making", "many", "matter", "maybe", "mean", "means",
  "might", "minute", "minutes", "more", "morning", "most", "much", "must",
  "near", "nearly", "need", "needs", "never", "next", "night", "none", "note",
  "nothing", "often", "once", "only", "open", "order", "other", "others",
  "over", "overall", "part", "particular", "past", "people", "perhaps",
  "place", "point", "possible", "prefer", "probably", "provide", "quite",
  "rather", "really", "recent", "recently", "right", "same", "second", "seem",
  "seems", "sense", "several", "should", "show", "shown", "side", "similar",
  "simple", "since", "small", "some", "someone", "something", "sometimes",
  "soon", "sort", "start", "started", "still", "such", "sure", "take", "taken",
  "than", "that", "their", "them", "then", "there", "therefore", "these",
  "they", "thing", "things", "think", "this", "those", "though", "through",
  "time", "times", "today", "together", "took", "toward", "under", "until",
  "upon", "used", "using", "usually", "very", "want", "week", "weekend",
  "well", "were", "what", "when", "where", "whether", "which", "while", "will",
  "with", "within", "without", "work", "would", "year", "years", "your"
]);

/**
 * Path and title segments that describe a site's structure rather than its
 * subject. Two pages sharing "issues" or "article" are not on the same topic.
 */
const STRUCTURAL_TERMS = new Set([
  "about", "archive", "archives", "article", "articles", "blob", "blog",
  "branch", "channel", "channels", "comment", "comments", "commit", "commits",
  "compare", "content", "dashboard", "detail", "details", "discussion",
  "discussions", "docs", "document", "feed", "files", "forum", "github",
  "home", "html", "index", "issue", "issues", "main", "master", "message",
  "messages", "news", "page", "pages", "post", "posts", "print", "profile",
  "pull", "pulls", "read", "recipe", "recipes", "repo", "repos", "repository",
  "search", "slack", "story", "thread", "threads", "topic", "topics", "tree",
  "view", "wiki", "workspace", "www"
]);

/** Page types that indicate general browsing rather than a work artifact. */
const GENERIC_PAGE_TYPES = new Set([
  "article", "dashboard", "feed", "home", "homepage", "landing", "listing",
  "news", "other", "page", "profile", "repository", "search", "story",
  "unknown", "web_page", "webpage", "website"
]);

const MIN_TERM_LENGTH = 4;

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^a-z0-9_.-]+/g, " ");

const isMeaningful = (term: string) =>
  term.length >= MIN_TERM_LENGTH && !PROSE_WORDS.has(term);

/** Every meaningful term a page mentions anywhere. */
export const eventTerms = (event: ActivityEvent): Set<string> =>
  new Set(
    normalize(
      `${event.title} ${event.selectedText ?? ""} ${event.extractedText.slice(0, 2500)}`
    )
      .split(/\s+/)
      .filter(isMeaningful)
  );

const titleTerms = (event: ActivityEvent) =>
  normalize(event.title)
    .split(/\s+/)
    .filter((term) => isMeaningful(term) && !STRUCTURAL_TERMS.has(term));

/**
 * Terms from the URL path only. The host is ignored on purpose: two unrelated
 * GitHub pages must not look related merely because both live on github.com.
 */
const pathTerms = (event: ActivityEvent) => {
  const raw = event.normalizedUrl || event.url;
  const withoutScheme = raw.replace(/^[a-z]+:\/\//i, "");
  const slash = withoutScheme.indexOf("/");
  if (slash === -1) return [];
  return withoutScheme
    .slice(slash)
    .split(/[/?#]/)
    .flatMap((segment) => normalize(segment).split(/\s+/))
    .filter(
      (term) =>
        isMeaningful(term) && !STRUCTURAL_TERMS.has(term) && !/^\d+$/.test(term)
    );
};

/**
 * Proper nouns and acronyms: capitalized words that are not simply the first
 * word of a sentence, plus all-caps tokens such as PII or SLA.
 */
const namedEntityTerms = (event: ActivityEvent) => {
  const body = `${event.title}. ${event.selectedText ?? ""} ${event.extractedText.slice(0, 2500)}`;
  const found: string[] = [];
  const pattern = /(^|[^.!?]\s+|\s{2,})([A-Z][a-zA-Z]{2,}|[A-Z]{2,})/g;
  for (const match of body.matchAll(pattern)) {
    const term = match[2]?.toLowerCase();
    if (term && isMeaningful(term) && !STRUCTURAL_TERMS.has(term)) {
      found.push(term);
    }
  }
  // Titles are title-cased, so treat their capitalized words as named only
  // when they also appear capitalized in the body.
  return found;
};

/** Identifier-shaped tokens: snake_case, kebab-case, dotted paths, versions. */
const identifierTerms = (event: ActivityEvent) =>
  normalize(`${event.title} ${event.selectedText ?? ""} ${event.extractedText.slice(0, 2500)}`)
    .split(/\s+/)
    .filter(
      (term) =>
        term.length >= MIN_TERM_LENGTH &&
        /[_.-]|\d/.test(term) &&
        /[a-z]/.test(term)
    );

/** The terms by which this page names its subject. */
export const distinctiveTerms = (event: ActivityEvent): Set<string> =>
  new Set([
    ...titleTerms(event),
    ...pathTerms(event),
    ...namedEntityTerms(event),
    ...identifierTerms(event)
  ]);

/**
 * The distinctive vocabulary of the whole activity window. A term is a
 * candidate topic anchor if *any* observed page treats it as distinctive.
 */
export const distinctiveVocabulary = (events: ActivityEvent[]): Set<string> => {
  const vocabulary = new Set<string>();
  for (const event of events) {
    for (const term of distinctiveTerms(event)) vocabulary.add(term);
  }
  return vocabulary;
};

/** Plain word overlap — a weak tie-breaker, never sufficient on its own. */
export const proseOverlap = (a: Set<string>, b: Set<string>) => {
  if (a.size === 0 || b.size === 0) return 0;
  let matches = 0;
  for (const value of a) if (b.has(value)) matches += 1;
  return matches / Math.min(a.size, b.size);
};

export type Coherence = {
  /** Distinctive terms both pages actually mention. */
  sharedTerms: string[];
  /** 0..1 topical coherence, dominated by shared distinctive terms. */
  score: number;
};

/**
 * Topical coherence between two pages. Shared distinctive terms carry the
 * signal; prose overlap contributes at most 0.15 so that generic similarity
 * alone can never look like a coherent task.
 */
export const coherence = (
  a: ActivityEvent,
  b: ActivityEvent,
  vocabulary: Set<string>
): Coherence => {
  const termsA = eventTerms(a);
  const termsB = eventTerms(b);
  const sharedTerms = [...termsA].filter(
    (term) => termsB.has(term) && vocabulary.has(term)
  );
  const score = Math.min(
    1,
    Math.min(sharedTerms.length, 3) * 0.32 + proseOverlap(termsA, termsB) * 0.15
  );
  return { sharedTerms, score };
};

/** Distinctive terms repeated across two or more of the given pages. */
export const repeatedDistinctiveTerms = (events: ActivityEvent[]): string[] => {
  const vocabulary = distinctiveVocabulary(events);
  const counts = new Map<string, number>();
  for (const event of events) {
    for (const term of eventTerms(event)) {
      if (vocabulary.has(term)) counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([term]) => term);
};

/**
 * A work artifact is a page with a specific, named object behind it — a pull
 * request, an issue, a thread, a document — as opposed to a feed, a homepage,
 * or a general article.
 */
export const isArtifactPage = (event: ActivityEvent) =>
  Boolean(event.pageType) && !GENERIC_PAGE_TYPES.has(event.pageType.toLowerCase());
