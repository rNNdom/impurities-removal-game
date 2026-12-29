import { isBelonging } from './hideout';
import type { AlbumEntry, Collection, CollectionView, JarView } from './contracts';
import { formatSize, RARES } from './rares';
import { GOALS } from './tools';
import type { GoalKind, Item } from './types';

/** Dry skin is cured, not taken out. */
export const JAR_KINDS: GoalKind[] = GOALS.map((g) => g.kind).filter((kind) => kind !== 'hydration' && !isBelonging({ kind }));

const FIRST_JAR = 300;
const JAR_GROWTH = 1.5;
const LARGEST_JAR = 3000;
/** More than anyone could collect. Keeps a damaged record from filling the shelf with millions of jars. */
const MOST = 1_000_000;

export const newCollection = (): Collection => ({ jar: {}, album: {}, bestCombo: 0 });

const amount = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) > 0 ? Math.min(v as number, MOST) : 0);

/** Keeps whatever makes sense of what was stored, which may be anything. Never fails. */
export function readCollection(saved: unknown): Collection {
  const { jar, album, bestCombo } = (saved ?? {}) as Partial<Record<keyof Collection, Record<string, unknown> | null>>;
  const collection = newCollection();
  for (const kind of JAR_KINDS) {
    const count = amount(jar?.[kind]);
    if (count) collection.jar[kind] = count;
  }
  for (const { id } of RARES) {
    const entry = album?.[id] as Partial<AlbumEntry> | null | undefined;
    const count = amount(entry?.count);
    if (count) collection.album[id] = { count, golden: Math.min(count, amount(entry?.golden)), record: amount(entry?.record) };
  }
  collection.bestCombo = amount(bestCombo);
  return collection;
}

/** The collection plus everything taken out in a visit. */
export function collectItems(before: Collection, items: readonly Item[], bestCombo: number): Collection {
  const jar = { ...before.jar };
  const album = { ...before.album };
  for (const { kind, hp, rare } of items) {
    if (hp > 0 || kind === 'browcore' || kind === 'hydration' || isBelonging({ kind })) continue;
    jar[kind] = (jar[kind] ?? 0) + 1;
    if (!rare) continue;
    const entry = album[rare.id] ?? { count: 0, golden: 0, record: 0 };
    album[rare.id] = {
      count: entry.count + 1,
      golden: entry.golden + (rare.golden ? 1 : 0),
      record: Math.max(entry.record, rare.size),
    };
  }
  return { jar, album, bestCombo: Math.max(before.bestCombo, bestCombo) };
}

const nextJar = (capacity: number) => Math.min(LARGEST_JAR, Math.round((capacity * JAR_GROWTH) / 10) * 10);

export function collectionView({ jar, album, bestCombo }: Collection): CollectionView {
  const counts = JAR_KINDS.map((kind) => ({ kind, count: jar[kind] ?? 0 })).filter((k) => k.count > 0);
  const total = counts.reduce((sum, k) => sum + k.count, 0);
  // Only totals are kept, so every jar shows the same mix
  const contents = counts.sort((a, b) => b.count - a.count).map(({ kind, count }) => ({ kind, share: count / total }));

  const jars: JarView[] = [];
  let left = total;
  let capacity = FIRST_JAR;
  for (; left >= capacity; capacity = nextJar(capacity)) {
    jars.push({ fill: 1, capacity, contents });
    left -= capacity;
  }
  jars.push({ fill: left / capacity, capacity, contents: left ? contents : [] });

  return {
    jars,
    total,
    bestCombo,
    album: RARES.map(({ id, name, story, hint }) => {
      const entry = album[id];
      return {
        id, name, story, hint,
        found: entry?.count ?? 0,
        golden: entry?.golden ?? 0,
        record: entry?.record ? formatSize(entry.record) : null,
      };
    }),
  };
}
