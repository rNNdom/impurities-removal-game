import { characterById, type Character } from './character';
import { clientById, CLIENTS } from './clients';
import { collectionView, collectItems } from './collection';
import type { Client, ClientId, Collection, HubView, JarView, Profile, Receipt, ShopItem, UpgradeId } from './contracts';
import { decorate, decorCards } from './decor';
import { articlesFor, bountyOf, buy, clientsBefore, hasArrived, itemState, missingTools, payFor, recordVisit, SHOP } from './economy';
import { Game } from './game';
import { hasProfile, loadProfile, newProfile, saveProfile, veteranProfile } from './profile';
import { formatSize, rareById } from './rares';
import { randomSeed } from './rng';
import { clearSave, hasSave, loadGame } from './storage';
import { GOALS } from './tools';
import type { GoalKind, Item, Rare } from './types';

/** What the player owns and the visit they have halfway, if any. */
export interface Career {
  profile: Profile;
  game: Game | null;
  /** The profile in memory is newer than the stored one, because the browser refused it. */
  unsaved: boolean;
  /** The same, for the visit. */
  visitUnsaved: boolean;
}

export const characterOf = (client: Client): Character => characterById(client.characterId)!;
export const clientOf = (game: Game): Client => CLIENTS.find((c) => c.characterId === game.character.id)!;

/** Kinds of impurity a character may bring, in the order of the suggested routine. */
export const kindsOf = (character: Character): GoalKind[] =>
  GOALS.map((g) => g.kind).filter((kind) => character.amounts[kind][1] > 0);

export const upgradesOf = (profile: Profile): ReadonlySet<UpgradeId> => new Set(profile.upgrades);

/** Enough to recognise a visit left open in another tab. */
const RECEIPTS_KEPT = 20;
const visitId = (game: Game) => `${game.character.id}:${game.seed}`;
export const receiptOf = (profile: Profile, game: Game): Receipt | undefined =>
  profile.receipts.find((r) => r.visit === visitId(game));

/**
 * The profile once a finished visit is paid for. The coins, the collection and the receipt live in the same record,
 * so however many times this runs, and wherever the page was closed, a visit counts once.
 */
export function settle(profile: Profile, game: Game): Profile {
  if (!game.finished || receiptOf(profile, game)) return profile;
  const client = clientOf(game);
  const { stars, damage } = game;
  const bestCombo = game.combo.best;
  const payment = payFor(client, stars, damage, { finds: game.finds.map((i) => i.rare!), bestCombo });
  const receipt = { visit: visitId(game), stars, damage, payment };
  return {
    ...recordVisit(profile, client.id, stars, payment),
    receipts: [receipt, ...profile.receipts].slice(0, RECEIPTS_KEPT),
    collection: collectItems(profile.collection, game.items, bestCombo),
  };
}

/** The collection with whatever the visit in progress adds, for show: it is only stored on being paid. */
function collectionSoFar({ profile, game }: Career, items = game?.items ?? []): Collection {
  if (!game || receiptOf(profile, game)) return profile.collection;
  return collectItems(profile.collection, items, game.combo.best);
}

/** The jar being filled, counting this visit. */
export const jarSoFar = (career: Career): JarView => collectionView(collectionSoFar(career)).jars.at(-1)!;

/** What there is to tell about a special find that has just come out. */
export function announce(career: Career, item: Item): { rare: Rare; name: string; size: string; isNew: boolean; isRecord: boolean; coins: number } {
  const rare = item.rare!;
  const before = collectionSoFar(career, career.game?.items.filter((i) => i !== item)).album[rare.id];
  return { rare, name: rareById(rare.id).name, size: formatSize(rare.size), isNew: !before, isRecord: !!before && rare.size > before.record, coins: bountyOf(rare) };
}

function store(career: Career, profile: Profile): void {
  career.profile = profile;
  career.unsaved = !saveProfile(profile);
}

/**
 * Brings in what another tab may have earned or bought. Unless the last change could not be stored:
 * then what is in memory is newer, and gets another chance to be saved.
 */
export function syncProfile(career: Career): void {
  if (career.unsaved) store(career, career.profile);
  else career.profile = loadProfile() ?? career.profile;
}

/** Buys an article, if it can be bought, and takes it to the visit in progress. */
export function purchase(career: Career, item: string): void {
  syncProfile(career);
  const after = buy(career.profile, item);
  if (after) store(career, after);
  if (career.game) career.game.upgrades = upgradesOf(career.profile);
}

/** Buys a piece for the place, puts it up or takes it down. */
export function redecorate(career: Career, piece: string): void {
  syncProfile(career);
  const after = decorate(career.profile, piece);
  if (after) store(career, after);
}

/** Pays for the current visit once it is finished. */
export function collect(career: Career): void {
  syncProfile(career);
  const { profile, game } = career;
  const after = game ? settle(profile, game) : profile;
  if (after !== profile) store(career, after);
}

/** The client leaves. Whatever they owed is in the profile already. */
export function endVisit(career: Career): void {
  if (career.game) clearSave(career.game);
  career.game = null;
  career.visitUnsaved = false;
  if (career.unsaved) syncProfile(career); // there may be room now
}

/**
 * Picks up where the browser left off. A finished visit comes back already paid for, so that its
 * result can still be shown; whoever shows it calls `endVisit` afterwards.
 */
export function resumeCareer(): Career {
  let profile = loadProfile();
  const isNew = !profile;
  const isLost = isNew && hasProfile();
  // Playing before there were profiles leaves a visit and nothing else
  profile ??= !isLost && hasSave() ? veteranProfile() : newProfile();

  let game = loadGame(upgradesOf(profile));
  if (game && receiptOf(profile, game) && !game.finished) {
    // The browser kept the payment but not the last strokes
    clearSave(game);
    game = null;
  }
  // Losing the profile must not leave the visit without the tools to finish it
  if (game && isLost) profile.tools.push(...missingTools(kindsOf(game.character), profile.tools));
  const settled = game ? settle(profile, game) : profile;
  const unsaved = (isNew || settled !== profile) && !saveProfile(settled);
  return { profile: settled, game, unsaved, visitUnsaved: false };
}

/** A new face every time. */
export const startVisit = (profile: Profile, id: ClientId): Game =>
  new Game(characterOf(clientById(id)), randomSeed(), undefined, upgradesOf(profile));

/** Whether a new visit can start. One already in progress can always go on. */
export const canServe = (profile: Profile, client: Client): boolean =>
  hasArrived(profile, client) && !clientsBefore(profile, client).length && !missingTools(kindsOf(characterOf(client)), profile.tools).length;

export function hubView({ profile, game, unsaved, visitUnsaved }: Career, portraits: ReadonlyMap<ClientId, HTMLCanvasElement>, sound = true, softHoles = false): HubView {
  const current = game && clientOf(game).id;
  return {
    coins: profile.coins,
    sound,
    collection: collectionView(profile.collection),
    unsaved: unsaved || visitUnsaved,
    clients: CLIENTS.map((client) => {
      const { id, title, story, request, pay } = client;
      // A visit under way settles it, even if the profile was lost
      const away = !hasArrived(profile, client) && id !== current;
      return {
        id, pay, away,
        stranger: !!client.lure,
        ...(!away && characterOf(client).amounts.spore[1] > 0 && { softHoles }),
        ...(away ? { name: 'Alguien', title: 'Todavía no ha venido', story: '', request: client.rumour! } : { name: client.name, title, story, request }),
        visits: profile.visits[id]?.count ?? 0,
        bestStars: profile.visits[id]?.bestStars ?? null,
        missing: articlesFor(missingTools(kindsOf(characterOf(client)), profile.tools)),
        waitingFor: clientsBefore(profile, client).map((c) => c.name),
        inProgress: id === current,
        portrait: away ? undefined : portraits.get(id),
      };
    }),
    decor: decorCards(profile),
    shop: SHOP.map((item) => {
      const { id, name, description, price } = item;
      const state = itemState(profile, item);
      return {
        id, name, description, price, state,
        kind: item.upgrades.length ? 'upgrade' as const : 'tool' as const,
        lockedBy: state === 'locked' ? `Antes: ${lockedBy(profile, item).join(' y ')}` : undefined,
        icon: item.tools.at(-1) ?? item.requires[0],
      };
    }),
  };
}

/** What still has to be bought before an article: its tools, and the upgrade it builds on. */
function lockedBy(profile: Profile, item: ShopItem): string[] {
  const tools = articlesFor(item.requires.filter((t) => !profile.tools.includes(t)));
  const after = item.after && !profile.upgrades.includes(item.after) ? SHOP.find((i) => i.upgrades.includes(item.after!))?.name : undefined;
  return after ? [...tools, after] : tools;
}
