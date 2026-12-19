import { CONTEXT_BUDGET, type ContextItem } from "@compile/shared";
import { compressText } from "./compression";

/** PRD §19.5 diversity constraints. */
export const DIVERSITY_LIMITS = {
  excerptsPerPage: 3,
  itemsPerProvider: 4,
  minSourceTypes: 2
} as const;

export type RankedItem = {
  item: ContextItem;
  providerId: string;
  score: number;
};

/** A "page" is one observed URL, falling back to the activity it came from. */
const pageKey = (item: ContextItem) =>
  item.url ?? item.activityId ?? item.id;

const SELECTED_REASON = "Explicitly selected by the user";
const CURRENT_REASON = "Current artifact for the predicted task";

/** Items that must survive every filter (PRD §19.5). */
const isProtected = (item: ContextItem, currentArtifactId?: string) =>
  item.reasonSelected === SELECTED_REASON ||
  item.reasonSelected === CURRENT_REASON ||
  (currentArtifactId !== undefined && item.activityId === currentArtifactId);

const shingles = (text: string) => {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const set = new Set<string>();
  for (let index = 0; index + 2 < words.length; index += 1) {
    set.add(words.slice(index, index + 3).join(" "));
  }
  return set;
};

/** Near-duplicate detection over word trigrams. */
const isNearDuplicate = (a: string, b: string) => {
  if (!a || !b) return false;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 40 && longer.includes(shorter)) return true;
  const left = shingles(a);
  const right = shingles(b);
  if (left.size === 0 || right.size === 0) return false;
  let shared = 0;
  for (const value of left) if (right.has(value)) shared += 1;
  return shared / Math.min(left.size, right.size) >= 0.8;
};

/**
 * Apply the §19.5 diversity constraints to an already-ranked list: cap
 * excerpts per page and items per provider, drop near-duplicates, keep the
 * current artifact and any selected text, and reach for a second source type
 * before filling the last slots with more of the same.
 */
export const applyDiversity = (
  ranked: RankedItem[],
  options: { maxItems: number; currentArtifactId?: string }
): ContextItem[] => {
  const { maxItems, currentArtifactId } = options;
  const perPage = new Map<string, number>();
  const perProvider = new Map<string, number>();
  const selected: RankedItem[] = [];
  const deferred: RankedItem[] = [];

  for (const candidate of ranked) {
    const protectedItem = isProtected(candidate.item, currentArtifactId);
    const page = pageKey(candidate.item);
    const pageCount = perPage.get(page) ?? 0;
    const providerCount = perProvider.get(candidate.providerId) ?? 0;

    const duplicate = selected.some((existing) =>
      isNearDuplicate(existing.item.excerpt, candidate.item.excerpt)
    );
    if (duplicate && !protectedItem) continue;

    if (
      !protectedItem &&
      (pageCount >= DIVERSITY_LIMITS.excerptsPerPage ||
        providerCount >= DIVERSITY_LIMITS.itemsPerProvider)
    ) {
      continue;
    }

    if (!protectedItem && selected.length >= maxItems) {
      deferred.push(candidate);
      continue;
    }

    selected.push(candidate);
    perPage.set(page, pageCount + 1);
    perProvider.set(candidate.providerId, providerCount + 1);
  }

  // Prefer at least two source types when the window offers them: swap the
  // weakest unprotected item for the best deferred item of another type.
  const typesOf = (entries: RankedItem[]) =>
    new Set(entries.map((entry) => entry.item.sourceType));
  if (
    selected.length > 1 &&
    typesOf(selected).size < DIVERSITY_LIMITS.minSourceTypes
  ) {
    const alternative = deferred.find(
      (candidate) => !typesOf(selected).has(candidate.item.sourceType)
    );
    if (alternative) {
      for (let index = selected.length - 1; index > 0; index -= 1) {
        const entry = selected[index];
        if (!entry || isProtected(entry.item, currentArtifactId)) continue;
        selected.splice(index, 1, alternative);
        break;
      }
    }
  }

  // Trim to the item cap by dropping the weakest *unprotected* items: the
  // current artifact and selected text outrank the cap (PRD §19.5).
  const limit = Math.max(maxItems, 1);
  while (selected.length > limit) {
    const index = selected
      .map((entry, position) => ({ entry, position }))
      .reverse()
      .find(({ entry }) => !isProtected(entry.item, currentArtifactId))?.position;
    if (index === undefined) break;
    selected.splice(index, 1);
  }

  return selected.map((entry) => entry.item);
};

/**
 * Enforce the §19.6 character budget. Per-item limits come first; if the total
 * still exceeds the budget, the lowest-ranked items are compressed further,
 * and the current artifact is compressed last.
 */
export const enforceContextBudget = (
  items: ContextItem[],
  currentArtifactId?: string
): ContextItem[] => {
  const limitFor = (item: ContextItem) =>
    item.activityId !== undefined && item.activityId === currentArtifactId
      ? CONTEXT_BUDGET.currentArtifactCharacters
      : CONTEXT_BUDGET.perItemCharacters;

  const budgeted = items.map((item) => {
    const limit = limitFor(item);
    return item.excerpt.length <= limit
      ? item
      : { ...item, excerpt: compressText(item.excerpt, limit) };
  });

  const total = () =>
    budgeted.reduce((sum, item) => sum + item.excerpt.length, 0);

  // Shrink from the least important item upward until the whole set fits.
  for (let index = budgeted.length - 1; index >= 0 && total() > CONTEXT_BUDGET.totalCharacters; index -= 1) {
    const item = budgeted[index];
    if (!item) continue;
    const excess = total() - CONTEXT_BUDGET.totalCharacters;
    const floor = Math.min(item.excerpt.length, 400);
    const target = Math.max(floor, item.excerpt.length - excess);
    if (target >= item.excerpt.length) continue;
    budgeted[index] = { ...item, excerpt: compressText(item.excerpt, target) };
  }

  return budgeted;
};
