import { characterById, type Character } from './character';
import { clientById, CLIENTS } from './clients';
import type { Client, ClientId, HubView, Profile, UpgradeId } from './contracts';
import { clientsBefore, itemState, missingTools, payFor, recordVisit, SHOP } from './economy';
import { Game } from './game';
import { hasProfile, loadProfile, newProfile, saveProfile, veteranProfile } from './profile';
import { randomSeed } from './rng';
import { clearSave, hasSave, loadGame } from './storage';
import { GOALS, toolById } from './tools';
import type { GoalKind } from './types';

/** What the player owns and the visit they have halfway, if any. */
export interface Career {
  profile: Profile;
  game: Game | null;
}

export const characterOf = (client: Client): Character => characterById(client.characterId)!;
export const clientOf = (game: Game): Client => CLIENTS.find((c) => c.characterId === game.character.id)!;

/** Kinds of impurity a character may bring, in the order of the suggested routine. */
export const kindsOf = (character: Character): GoalKind[] =>
  GOALS.map((g) => g.kind).filter((kind) => character.amounts[kind][1] > 0);

export const upgradesOf = (profile: Profile): ReadonlySet<UpgradeId> => new Set(profile.upgrades);

const visitId = (game: Game) => `${game.character.id}:${game.seed}`;
export const isPaid = (profile: Profile, game: Game): boolean => profile.receipt?.visit === visitId(game);

/**
 * The profile once a finished visit is paid for. The coins and the receipt live in the same record,
 * so however many times this runs, and wherever the page was closed, a visit pays once.
 */
export function settle(profile: Profile, game: Game): Profile {
  if (!game.finished || isPaid(profile, game)) return profile;
  const client = clientOf(game);
  const { stars, damage } = game;
  const payment = payFor(client, stars, damage);
  return { ...recordVisit(profile, client.id, stars, payment), receipt: { visit: visitId(game), stars, damage, payment } };
}

/**
 * Picks up where the browser left off. A finished visit comes back already paid for, so that its
 * result can still be shown; whoever shows it calls `clearSave` afterwards.
 */
export function resumeCareer(): Career {
  let profile = loadProfile();
  const isNew = !profile;
  const isLost = isNew && hasProfile();
  // Playing before there were profiles leaves a visit and nothing else
  profile ??= !isLost && hasSave() ? veteranProfile() : newProfile();

  let game = loadGame(upgradesOf(profile));
  if (game && isPaid(profile, game) && !game.finished) {
    // The browser kept the payment but not the last strokes
    clearSave();
    game = null;
  }
  // Losing the profile must not leave the visit without the tools to finish it
  if (game && isLost) profile.tools.push(...missingTools(kindsOf(game.character), profile.tools));
  const settled = game ? settle(profile, game) : profile;
  if (isNew || settled !== profile) saveProfile(settled);
  return { profile: settled, game };
}

/** A new face every time. */
export const startVisit = (profile: Profile, id: ClientId): Game =>
  new Game(characterOf(clientById(id)), randomSeed(), undefined, upgradesOf(profile));

/** Whether a new visit can start. One already in progress can always go on. */
export const canServe = (profile: Profile, client: Client): boolean =>
  !clientsBefore(profile, client).length && !missingTools(kindsOf(characterOf(client)), profile.tools).length;

export function hubView({ profile, game }: Career, portraits: ReadonlyMap<ClientId, string>): HubView {
  const current = game && clientOf(game).id;
  return {
    coins: profile.coins,
    clients: CLIENTS.map((client) => {
      const { id, name, title, story, request, pay } = client;
      return {
        id, name, title, story, request, pay,
        visits: profile.visits[id]?.count ?? 0,
        bestStars: profile.visits[id]?.bestStars ?? null,
        missing: missingTools(kindsOf(characterOf(client)), profile.tools).map((t) => toolById(t).name),
        waitingFor: clientsBefore(profile, client).map((c) => c.name),
        inProgress: id === current,
        portrait: portraits.get(id),
      };
    }),
    shop: SHOP.map((item) => {
      const { id, name, description, price } = item;
      const state = itemState(profile, item);
      return {
        id, name, description, price, state,
        kind: item.upgrades.length ? 'upgrade' as const : 'tool' as const,
        lockedBy: state === 'locked' ? `Antes: ${item.requires.map((t) => toolById(t).name).join(' y ')}` : undefined,
        icon: item.tools.at(-1) ?? item.requires[0],
      };
    }),
  };
}
