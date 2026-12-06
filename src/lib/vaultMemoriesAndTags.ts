/**
 * Pure client-side logic for PhotoCloud v1.6.0:
 * - Encrypted tag & note normalization
 * - Safe filename rename validation (preserving extension if omitted)
 * - Quick filter + tag filter helpers
 * - Deterministic client-side "Ricordi" (Memories) engine computed 100% in RAM
 */

export const MAX_ITEM_TAGS = 20;
export const MAX_TAG_LENGTH = 32;
export const MAX_NOTE_LENGTH = 500;
export const MAX_RENAME_LENGTH = 180;

export type VaultQuickFilter = 'all' | 'favorites' | 'photo' | 'video' | 'document';

export interface VaultTagSummary {
  tag: string;
  count: number;
}

export interface MemoryItemLike {
  id: string;
  blobId: string;
  state: 'active' | 'trashed';
  category: string;
  createdAt: number;
  meta: {
    name: string;
    takenAt?: number | null;
    createdAt?: number | null;
    isFavorite?: boolean;
    tags?: string[];
    notes?: string;
  };
}

export type VaultMemoryKind = 'on_this_day' | 'this_week_years' | 'favorites' | 'recent_highlights';

export interface VaultMemoryCollection<T extends MemoryItemLike = MemoryItemLike> {
  id: string;
  kind: VaultMemoryKind;
  title: string;
  subtitle: string;
  year?: number;
  yearsAgo?: number;
  coverItem: T;
  items: T[];
}

export type RenameValidationResult =
  | { ok: true; name: string }
  | { ok: false; error: string };

/**
 * Normalizes a single tag:
 * - strips leading `#`
 * - trims whitespace and lowercases
 * - collapses internal whitespace to single spaces
 * - strips control characters and commas/semicolons
 * - caps to MAX_TAG_LENGTH
 */
export function normalizeTag(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[\u0000-\u001f\u007f,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleaned) return null;
  if (cleaned.length > MAX_TAG_LENGTH) {
    cleaned = cleaned.slice(0, MAX_TAG_LENGTH).trim();
  }
  return cleaned || null;
}

/**
 * Parses and deduplicates a tag collection (array or comma/newline-separated string).
 */
export function normalizeTagsList(input: Iterable<string> | string | null | undefined): string[] {
  if (!input) return [];
  const rawTokens: string[] =
    typeof input === 'string'
      ? input.split(/[,;\n]+/g)
      : Array.from(input);

  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of rawTokens) {
    const norm = normalizeTag(token);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= MAX_ITEM_TAGS) break;
  }
  return out;
}

/**
 * Normalizes personal encrypted notes/captions (returns undefined if empty).
 */
export function normalizeItemNotes(raw: string | null | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return undefined;
  return cleaned.length > MAX_NOTE_LENGTH ? cleaned.slice(0, MAX_NOTE_LENGTH).trim() : cleaned;
}

/**
 * Validates and normalizes a renamed filename.
 * If the user omits a file extension while the original filename had one,
 * the original extension is preserved automatically.
 */
export function validateAndNormalizeRename(
  newNameRaw: string,
  originalName: string
): RenameValidationResult {
  const sanitized = String(newNameRaw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[/\\]+/g, ' ')
    .trim();

  if (!sanitized) {
    return { ok: false, error: 'Inserisci un nome valido per il file.' };
  }
  if (sanitized === '.' || sanitized === '..') {
    return { ok: false, error: 'Nome file non consentito.' };
  }

  let finalName = sanitized;
  const origDot = originalName.lastIndexOf('.');
  const origExt =
    origDot > 0 && origDot < originalName.length - 1
      ? originalName.slice(origDot)
      : '';
  const hasNewExt = (() => {
    const d = finalName.lastIndexOf('.');
    return d > 0 && d < finalName.length - 1 && finalName.length - d <= 10;
  })();

  if (origExt && !hasNewExt) {
    finalName = `${finalName}${origExt}`;
  }

  if (finalName.length > MAX_RENAME_LENGTH) {
    return {
      ok: false,
      error: `Il nome file non può superare ${MAX_RENAME_LENGTH} caratteri.`,
    };
  }

  return { ok: true, name: finalName };
}

/**
 * Extracts explicit `#tag` tokens from a search query so `#vacanze 2024`
 * filters by tag "vacanze" while keeping "2024" for natural search.
 */
export function extractHashtagFilters(rawQuery: string): {
  tagFilters: string[];
  remainingQuery: string;
} {
  const tagFilters: string[] = [];
  const remainingParts: string[] = [];
  const tokens = rawQuery.trim().split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok.startsWith('#') && tok.length > 1) {
      const norm = normalizeTag(tok);
      if (norm && !tagFilters.includes(norm)) {
        tagFilters.push(norm);
        continue;
      }
    }
    remainingParts.push(tok);
  }
  return {
    tagFilters,
    remainingQuery: remainingParts.join(' '),
  };
}

/**
 * Collects all normalized tags across active vault items with counts,
 * sorted by descending frequency then alphabetically.
 */
export function collectVaultTagSummaries(items: readonly MemoryItemLike[]): VaultTagSummary[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.state !== 'active') continue;
    const itemTags = normalizeTagsList(item.meta.tags);
    for (const tag of itemTags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'it'));
}

/**
 * Applies the active quick filter (All / Favorites / Photo / Video / Document)
 * and optional active tag filter.
 */
export function filterVaultItemsByQuickFilter<T extends MemoryItemLike>(
  items: readonly T[],
  quickFilter: VaultQuickFilter,
  activeTag: string | null = null
): T[] {
  const normActiveTag = activeTag ? normalizeTag(activeTag) : null;
  return items.filter((item) => {
    if (quickFilter === 'favorites' && !item.meta.isFavorite) return false;
    if (quickFilter === 'photo' && item.category !== 'photo') return false;
    if (quickFilter === 'video' && item.category !== 'video') return false;
    if (
      quickFilter === 'document' &&
      item.category !== 'document' &&
      item.category !== 'archive' &&
      item.category !== 'other' &&
      item.category !== 'file' &&
      item.category !== 'audio'
    ) {
      return false;
    }
    if (normActiveTag) {
      const tags = normalizeTagsList(item.meta.tags);
      if (!tags.includes(normActiveTag)) return false;
    }
    return true;
  });
}

function getEffectiveTimestampMs(item: MemoryItemLike): number {
  const taken = item.meta.takenAt;
  if (typeof taken === 'number' && Number.isFinite(taken) && taken > 0) {
    return taken;
  }
  if (typeof item.meta.createdAt === 'number' && Number.isFinite(item.meta.createdAt) && item.meta.createdAt > 0) {
    return item.meta.createdAt;
  }
  return item.createdAt;
}

function dayOfYearLocal(year: number, monthIndex0: number, dayOfMonth: number): number {
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, monthIndex0, dayOfMonth);
  return Math.floor((current - start) / 86_400_000);
}

function circularDayDistance(dayA: number, dayB: number): number {
  const diff = Math.abs(dayA - dayB);
  return Math.min(diff, 365 - diff);
}

function formatItalianShortDate(d: Date): string {
  const months = [
    'gen', 'feb', 'mar', 'apr', 'mag', 'giu',
    'lug', 'ago', 'set', 'ott', 'nov', 'dic',
  ];
  return `${d.getDate()} ${months[d.getMonth()] ?? ''}`;
}

function formatCountLabel(count: number): string {
  return count === 1 ? '1 scatto' : `${count} scatti`;
}

/**
 * Computes client-side "Ricordi" (Memories) collections 100% locally in RAM.
 *
 * Rules:
 * 1. "In questo giorno · N anni fa": exact calendar month/day match from past years
 *    (handles Feb 29 on non-leap years as Feb 28). Up to 3 anniversary collections.
 * 2. "Ricordi di questi giorni": fallback when no exact-day match exists, looking
 *    within ±3 days across past years.
 * 3. "I tuoi preferiti": curated collection when >= 2 favorite photos/videos exist.
 * 4. "Momenti recenti": fallback when no anniversary collections exist and >= 2
 *    photos/videos exist in the vault (so young vaults still have a clean highlight).
 */
export function computeVaultMemories<T extends MemoryItemLike>(
  items: readonly T[],
  now: Date = new Date()
): VaultMemoryCollection<T>[] {
  const mediaItems = items
    .filter((it) => it.state === 'active' && (it.category === 'photo' || it.category === 'video'))
    .slice()
    .sort((a, b) => getEffectiveTimestampMs(b) - getEffectiveTimestampMs(a));

  if (mediaItems.length === 0) return [];

  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();
  const nowDay = now.getDate();
  const nowDoy = dayOfYearLocal(nowYear, nowMonth, nowDay);
  const isNowLeap = (nowYear % 4 === 0 && nowYear % 100 !== 0) || nowYear % 400 === 0;
  const dateLabel = formatItalianShortDate(now);

  const exactByYear = new Map<number, T[]>();
  const nearDaysItems: T[] = [];

  for (const item of mediaItems) {
    const dt = new Date(getEffectiveTimestampMs(item));
    const yr = dt.getFullYear();
    if (yr >= nowYear) continue;

    const mo = dt.getMonth();
    const dy = dt.getDate();
    const isExactMatch =
      (mo === nowMonth && dy === nowDay) ||
      (!isNowLeap && nowMonth === 1 && nowDay === 28 && mo === 1 && dy === 29);

    if (isExactMatch) {
      const arr = exactByYear.get(yr) ?? [];
      arr.push(item);
      exactByYear.set(yr, arr);
    } else {
      const doy = dayOfYearLocal(yr, mo, dy);
      if (circularDayDistance(doy, nowDoy) <= 3) {
        nearDaysItems.push(item);
      }
    }
  }

  const memories: VaultMemoryCollection<T>[] = [];

  // 1. Exact "In questo giorno" anniversaries (newest year first, max 3)
  const sortedYears = Array.from(exactByYear.keys()).sort((a, b) => b - a);
  for (const yr of sortedYears.slice(0, 3)) {
    const yrItems = exactByYear.get(yr)!;
    const yearsAgo = nowYear - yr;
    const agoLabel = yearsAgo === 1 ? '1 anno fa' : `${yearsAgo} anni fa`;
    const cover = yrItems.find((x) => x.meta.isFavorite && x.category === 'photo')
      ?? yrItems.find((x) => x.category === 'photo')
      ?? yrItems[0];
    memories.push({
      id: `on-this-day-${yr}`,
      kind: 'on_this_day',
      title: yearsAgo === 1 ? 'Un anno fa' : `${yearsAgo} anni fa`,
      subtitle: `${dateLabel} ${yr} · ${formatCountLabel(yrItems.length)}`,
      year: yr,
      yearsAgo,
      coverItem: cover,
      items: yrItems,
    });
  }

  // 2. ±3 days across past years if no exact match
  if (memories.length === 0 && nearDaysItems.length > 0) {
    const cover = nearDaysItems.find((x) => x.meta.isFavorite && x.category === 'photo')
      ?? nearDaysItems.find((x) => x.category === 'photo')
      ?? nearDaysItems[0];
    memories.push({
      id: `this-week-years-${nowYear}`,
      kind: 'this_week_years',
      title: 'In questi giorni negli anni',
      subtitle: `Intorno al ${dateLabel} · ${formatCountLabel(nearDaysItems.length)}`,
      coverItem: cover,
      items: nearDaysItems.slice(0, 24),
    });
  }

  // 3. Favorites highlight (>= 2 favorite media items)
  const favMedia = mediaItems.filter((it) => Boolean(it.meta.isFavorite));
  if (favMedia.length >= 2) {
    const cover = favMedia.find((x) => x.category === 'photo') ?? favMedia[0];
    memories.push({
      id: 'favorites-highlight',
      kind: 'favorites',
      title: 'I tuoi preferiti',
      subtitle: formatCountLabel(favMedia.length),
      coverItem: cover,
      items: favMedia.slice(0, 30),
    });
  }

  // 4. Recent highlights fallback for young vaults (only if no anniversary exists and >= 2 media items)
  if (memories.every((m) => m.kind !== 'on_this_day' && m.kind !== 'this_week_years') && mediaItems.length >= 2) {
    const recentSlice = mediaItems.slice(0, 12);
    const cover = recentSlice.find((x) => x.category === 'photo') ?? recentSlice[0];
    memories.push({
      id: 'recent-highlights',
      kind: 'recent_highlights',
      title: 'Momenti recenti',
      subtitle: formatCountLabel(recentSlice.length),
      coverItem: cover,
      items: recentSlice,
    });
  }

  return memories.slice(0, 4);
}
