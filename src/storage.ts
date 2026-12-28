import { CHARACTERS } from './character';
import { Game, type Snapshot } from './game';
import { GENERATOR_VERSION } from './generate';

const SAVE_KEY = 'popina:save';
const SOUND_KEY = 'popina:sound';

interface Save extends Snapshot {
  version: number;
  character: string;
  seed: number;
}

/** Returns false when the browser refuses to store (private mode, quota, blocked). */
export function saveGame(game: Game): boolean {
  const save: Save = {
    version: GENERATOR_VERSION,
    character: game.character.id,
    seed: game.seed,
    ...game.snapshot(),
  };
  return write(SAVE_KEY, JSON.stringify(save));
}

const numbers = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isFinite);

export function loadGame(): Game | null {
  try {
    const save = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Save | null;
    if (!save || save.version !== GENERATOR_VERSION || !Number.isFinite(save.seed)) return null;
    if (![save.hp, save.prep, save.open].every(numbers) || !Number.isFinite(save.damage)) return null;
    if (!Array.isArray(save.sores) || !save.sores.every((s) => numbers([s.x, s.y, s.level]))) return null;
    const character = CHARACTERS.find((c) => c.id === save.character);
    return character ? new Game(character, save.seed, save) : null;
  } catch {
    return null;
  }
}

export function loadSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export const saveSound = (on: boolean) => write(SOUND_KEY, on ? 'on' : 'off');

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
