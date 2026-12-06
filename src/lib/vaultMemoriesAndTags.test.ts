import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  MAX_ITEM_TAGS,
  collectVaultTagSummaries,
  computeVaultMemories,
  extractHashtagFilters,
  filterVaultItemsByQuickFilter,
  normalizeItemNotes,
  normalizeTag,
  normalizeTagsList,
  validateAndNormalizeRename,
  type MemoryItemLike,
} from './vaultMemoriesAndTags';
import { decryptMeta, encryptMeta, type BlobPlaintextMeta } from './zk/metaAndDedup';

function makeItem(overrides: Partial<MemoryItemLike> & { id: string }): MemoryItemLike {
  const takenAt = overrides.meta?.takenAt ?? Date.now();
  return {
    id: overrides.id,
    blobId: overrides.blobId ?? overrides.id,
    state: overrides.state ?? 'active',
    category: overrides.category ?? 'photo',
    createdAt: overrides.createdAt ?? takenAt,
    meta: {
      name: overrides.meta?.name ?? `${overrides.id}.jpg`,
      takenAt,
      createdAt: overrides.meta?.createdAt ?? takenAt,
      isFavorite: overrides.meta?.isFavorite ?? false,
      tags: overrides.meta?.tags,
      notes: overrides.meta?.notes,
    },
  };
}

test('normalizeTag and normalizeTagsList sanitize, deduplicate, and enforce limits', () => {
  assert.equal(normalizeTag('  #Vacanze  '), 'vacanze');
  assert.equal(normalizeTag('##Mare   Estivo'), 'mare estivo');
  assert.equal(normalizeTag('   ###   '), null);

  const list = normalizeTagsList('#Mare, famiglia; MARE\nViaggio 2025, #famiglia');
  assert.deepEqual(list, ['mare', 'famiglia', 'viaggio 2025']);

  const many = Array.from({ length: 30 }, (_, i) => `tag-${i}`);
  assert.equal(normalizeTagsList(many).length, MAX_ITEM_TAGS);
});

test('normalizeItemNotes trims whitespace, normalizes newlines, and omits blank text', () => {
  assert.equal(normalizeItemNotes('   \n  '), undefined);
  assert.equal(normalizeItemNotes('Tramonto\r\nsul mare  '), 'Tramonto\nsul mare');
  assert.equal(normalizeItemNotes('a'.repeat(600))?.length, 500);
});

test('validateAndNormalizeRename preserves original extension when omitted and rejects invalid names', () => {
  assert.deepEqual(validateAndNormalizeRename('Tramonto a Roma', 'IMG_0042.JPG'), {
    ok: true,
    name: 'Tramonto a Roma.JPG',
  });
  assert.deepEqual(validateAndNormalizeRename('copertina.png', 'IMG_0042.JPG'), {
    ok: true,
    name: 'copertina.png',
  });
  assert.deepEqual(validateAndNormalizeRename('  ', 'IMG_0042.JPG').ok, false);
  assert.deepEqual(validateAndNormalizeRename('..', 'IMG_0042.JPG').ok, false);
  assert.deepEqual(validateAndNormalizeRename('a/b\\c', 'doc.pdf'), {
    ok: true,
    name: 'a b c.pdf',
  });
});

test('collectVaultTagSummaries, quick filters, and #hashtag query extraction work together', () => {
  const items = [
    makeItem({ id: '1', category: 'photo', meta: { name: 'a.jpg', isFavorite: true, tags: ['Mare', 'estate'] } }),
    makeItem({ id: '2', category: 'video', meta: { name: 'b.mp4', isFavorite: false, tags: ['mare', 'famiglia'] } }),
    makeItem({ id: '3', category: 'document', meta: { name: 'c.pdf', isFavorite: true, tags: ['lavoro'] } }),
    makeItem({ id: '4', state: 'trashed', category: 'photo', meta: { name: 'd.jpg', tags: ['mare'] } }),
  ];

  const summaries = collectVaultTagSummaries(items);
  assert.deepEqual(summaries, [
    { tag: 'mare', count: 2 },
    { tag: 'estate', count: 1 },
    { tag: 'famiglia', count: 1 },
    { tag: 'lavoro', count: 1 },
  ]);

  const active = items.filter((i) => i.state === 'active');
  assert.deepEqual(
    filterVaultItemsByQuickFilter(active, 'favorites').map((i) => i.id),
    ['1', '3']
  );
  assert.deepEqual(
    filterVaultItemsByQuickFilter(active, 'all', 'mare').map((i) => i.id),
    ['1', '2']
  );
  assert.deepEqual(
    filterVaultItemsByQuickFilter(active, 'video', 'mare').map((i) => i.id),
    ['2']
  );

  assert.deepEqual(extractHashtagFilters('#Mare #Estate 2024'), {
    tagFilters: ['mare', 'estate'],
    remainingQuery: '2024',
  });
});

test('computeVaultMemories builds On This Day anniversaries, leap-year matches, favorites, and young-vault fallback', () => {
  const now = new Date(2026, 4, 15, 12, 0, 0); // 15 Maggio 2026
  const items = [
    makeItem({ id: 'p-2025', meta: { name: '2025.jpg', takenAt: new Date(2025, 4, 15, 10, 0).getTime(), isFavorite: true } }),
    makeItem({ id: 'p-2024-a', meta: { name: '2024a.jpg', takenAt: new Date(2024, 4, 15, 18, 0).getTime() } }),
    makeItem({ id: 'p-2024-b', meta: { name: '2024b.jpg', takenAt: new Date(2024, 4, 15, 19, 0).getTime(), isFavorite: true } }),
    makeItem({ id: 'doc-2024', category: 'document', meta: { name: 'notes.pdf', takenAt: new Date(2024, 4, 15, 9, 0).getTime() } }),
  ];

  const memories = computeVaultMemories(items, now);
  assert.equal(memories[0]?.kind, 'on_this_day');
  assert.equal(memories[0]?.yearsAgo, 1);
  assert.equal(memories[0]?.items.length, 1);

  assert.equal(memories[1]?.kind, 'on_this_day');
  assert.equal(memories[1]?.yearsAgo, 2);
  assert.equal(memories[1]?.items.length, 2);

  const favMemory = memories.find((m) => m.kind === 'favorites');
  assert.ok(favMemory);
  assert.equal(favMemory.items.length, 2);

  // Leap year Feb 29 matches on non-leap Feb 28
  const nonLeapFeb28 = new Date(2025, 1, 28, 12, 0, 0);
  const leapItem = makeItem({
    id: 'leap-2024',
    meta: { name: 'leap.jpg', takenAt: new Date(2024, 1, 29, 14, 0).getTime() },
  });
  const leapMemories = computeVaultMemories([leapItem], nonLeapFeb28);
  assert.equal(leapMemories[0]?.kind, 'on_this_day');
  assert.equal(leapMemories[0]?.year, 2024);

  // Young vault fallback (2 recent photos, no past years)
  const youngVault = [
    makeItem({ id: 'recent-1', meta: { name: 'r1.jpg', takenAt: new Date(2026, 4, 14).getTime() } }),
    makeItem({ id: 'recent-2', meta: { name: 'r2.jpg', takenAt: new Date(2026, 4, 15).getTime() } }),
  ];
  const youngMemories = computeVaultMemories(youngVault, now);
  assert.equal(youngMemories.length, 1);
  assert.equal(youngMemories[0]?.kind, 'recent_highlights');
  assert.equal(youngMemories[0]?.items.length, 2);
});

test('encryptMeta / decryptMeta roundtrip preserves encrypted tags and notes cleanly', async () => {
  const metaKey = crypto.randomBytes(32);
  const blobId = crypto.randomUUID();
  const payload: BlobPlaintextMeta = {
    v: 1,
    name: 'roma_tramonto.jpg',
    mime: 'image/jpeg',
    size: 42000,
    takenAt: 1700000000000,
    createdAt: 1700000000000,
    isFavorite: true,
    tags: ['roma', 'tramonto'],
    notes: 'Scattata dal Gianicolo con luce dorata.',
  };

  const encrypted = await encryptMeta(metaKey, blobId, payload);
  const decrypted = await decryptMeta<BlobPlaintextMeta>(metaKey, blobId, encrypted);
  assert.equal(decrypted.name, payload.name);
  assert.equal(decrypted.isFavorite, true);
  assert.deepEqual(decrypted.tags, ['roma', 'tramonto']);
  assert.equal(decrypted.notes, payload.notes);
});
