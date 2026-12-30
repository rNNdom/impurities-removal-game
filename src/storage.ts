import { characterById } from './character';
import type { UpgradeId } from './contracts';
import { Game, type FindState, type Snapshot } from './game';
import { GENERATOR_VERSION } from './generate';

const SAVE_KEY = 'popina:save';
const SOUND_KEY = 'popina:sound';
const HOLES_KEY = 'popina:soft-holes';

interface Save extends Snapshot {
  version: number;
  character: string;
  /** Of that character's face. Absent in saves from before there were any, which were all 0. */
  revision?: number;
  seed: number;
}

/** Returns false when the browser refuses to store (private mode, quota, blocked). */
export function saveGame(game: Game): boolean {
  const save: Save = {
    version: GENERATOR_VERSION,
    character: game.character.id,
    revision: game.character.revision ?? 0,
    seed: game.seed,
    ...game.snapshot(),
  };
  return write(SAVE_KEY, JSON.stringify(save));
}

const numbers = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isFinite);

/** Drops what cannot be read of the newer parts: not worth losing the visit over. Those absent stay absent. */
function readExtras({ finds, combo }: Save): Pick<Snapshot, 'finds' | 'combo'> {
  const known = (f: FindState | null) => (f && Number.isFinite(f.hp) ? { id: f.id, hp: f.hp, open: f.open === true } : { id: f?.id, hp: 1, open: false });
  const count = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
  return {
    // An unreadable list still says that there were finds: they start over
    finds: finds === undefined ? undefined : Array.isArray(finds) ? (finds.map(known) as FindState[]) : [],
    combo: { count: count(combo?.count), best: count(combo?.best) },
  };
}

export function loadGame(upgrades?: ReadonlySet<UpgradeId>): Game | null {
  try {
    const save = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Save | null;
    if (!save || save.version !== GENERATOR_VERSION || !Number.isFinite(save.seed)) return null;
    if (![save.hp, save.prep, save.open].every(numbers) || !Number.isFinite(save.damage)) return null;
    if (!Array.isArray(save.sores) || !save.sores.every((s) => numbers([s.x, s.y, s.level]))) return null;
    const character = characterById(save.character);
    // Saved before that face changed: the same seed no longer gives the same face
    if ((save.revision ?? 0) !== (character?.revision ?? 0)) return null;
    return character ? new Game(character, save.seed, { ...save, ...readExtras(save) }, upgrades) : null;
  } catch {
    return null;
  }
}

/** Whether something was stored, even if it can no longer be read. */
export function hasSave(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Forgets this visit. What another tab may have stored meanwhile stays. */
export function clearSave(game: Game): void {
  try {
    const save = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Save | null;
    if (save?.character === game.character.id && save.seed === game.seed) localStorage.removeItem(SAVE_KEY);
  } catch {
    // Blocked or unreadable: nothing of this visit is in there
  }
}

export function loadSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Whether to show smooth blisters instead of skin with holes. */
export function loadSoftHoles(): boolean {
  try {
    return localStorage.getItem(HOLES_KEY) === 'on';
  } catch {
    return false;
  }
}
export const saveSoftHoles = (on: boolean) => write(HOLES_KEY, on ? 'on' : 'off');

export const saveSound = (on: boolean) => write(SOUND_KEY, on ? 'on' : 'off');

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
