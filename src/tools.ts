import type { UpgradeId } from './contracts';
import type { GoalKind, Kind, ToolId } from './types';

/** `grip` tools lock onto one target and are driven by force; `paint` tools act where dragged. */
export interface Tool {
  id: ToolId;
  name: string;
  hint: string;
  mode: 'grip' | 'paint' | 'strip' | 'clamp';
  /** Area of effect in plane units. */
  radius: number;
  kinds: Kind[];
}

export const TOOLS: Tool[] = [
  { id: 'brush', name: 'Brocha', mode: 'paint', radius: 56, kinds: ['dust'],
    hint: 'Barre el polvo.' },
  { id: 'gauze', name: 'Gasa', mode: 'paint', radius: 24, kinds: ['crust', 'grime', 'sebum', 'food'],
    hint: 'Limpia ojos, boca y pliegues con pasadas suaves. Cámbiala cuando se ensucie.' },
  { id: 'foam', name: 'Espuma', mode: 'paint', radius: 46, kinds: ['beard', 'mustache'],
    hint: 'Cubre barba y bigote antes de afeitar.' },
  { id: 'razor', name: 'Navaja', mode: 'paint', radius: 30, kinds: ['beard', 'mustache', 'browcore'],
    hint: 'Pasadas lentas hacia abajo, siempre con espuma. Enjuágala al llenarse.' },
  { id: 'trimmer', name: 'Recortador', mode: 'paint', radius: 13, kinds: ['nose', 'ear'],
    hint: 'Acércalo a cada pelo de nariz y oreja.' },
  { id: 'tweezers', name: 'Pinzas', mode: 'grip', radius: 6.5, kinds: ['ingrown', 'brow', 'nose', 'ear', 'stone', 'comb', 'monocle', 'bell', 'shroom', 'duck', 'food'],
    hint: 'Agarra y tira con tensión pareja. Si tiras muy fuerte, el pelo se corta.' },
  { id: 'fingers', name: 'Dedos', mode: 'grip', radius: 6.5, kinds: ['blackhead', 'pimple', 'boil', 'spore'],
    hint: 'Arrastra a la derecha para apretar. Los puntos negros que se tocan salen juntos.' },
  { id: 'extractor', name: 'Extractor', mode: 'grip', radius: 6.5, kinds: ['blackhead', 'pimple'],
    hint: 'Saca puntos negros y espinillas. Más lento que los dedos, pero más suave con la piel.' },
  { id: 'vacuum', name: 'Aspirador', mode: 'grip', radius: 6.5, kinds: ['blackhead'],
    hint: 'Mantén y desliza de poro en poro.' },
  { id: 'strip', name: 'Tira de poros', mode: 'strip', radius: 72, kinds: ['blackhead'],
    hint: 'Pégala, espera a que seque y arrástrala para despegarla.' },
  { id: 'roller', name: 'Rodillo frío', mode: 'paint', radius: 50, kinds: [],
    hint: 'Calma la piel irritada.' },
  { id: 'cream', name: 'Crema', mode: 'paint', radius: 48, kinds: ['hydration'],
    hint: 'Pon un poco y extiéndela sobre piel limpia. Suelta para tomar más.' },
  { id: 'clamp', name: 'Tenaza', mode: 'clamp', radius: 20, kinds: [],
    hint: 'Muerde el borde de un pliegue y arrástralo: se queda abierto. Tócala con los dedos para quitarla.' },
];

/** What an upgrade changes in how its tool is presented. Of several for one tool, the last one owned names it. */
const UPGRADED: Record<UpgradeId, { tool: ToolId; name: string; hint: string }> = {
  'tweezers-firm': { tool: 'tweezers', name: 'Pinzas firmes', hint: 'Agarra y tira: el pelo ya no se corta, ni aunque te pases de fuerza.' },
  'razor-wide': { tool: 'razor', name: 'Navaja ancha', hint: 'Pasadas lentas hacia abajo, siempre con espuma. Abarca más y se llena más despacio.' },
  'strip-deep': { tool: 'strip', name: 'Tira profunda', hint: 'Pégala, espera a que seque y arrástrala: se lleva también los profundos.' },
  'vacuum-double': { tool: 'vacuum', name: 'Doble boquilla', hint: '' },
  'vacuum-wide': { tool: 'vacuum', name: 'Boquilla ancha', hint: '' },
  'vacuum-triple': { tool: 'vacuum', name: 'Triple boquilla', hint: '' },
  'vacuum-auto': { tool: 'vacuum', name: 'Aspirador automático', hint: '' },
};

/** How many blackheads the vacuum takes at once. */
export const nozzlesOf = (upgrades: ReadonlySet<UpgradeId>): number =>
  upgrades.has('vacuum-triple') ? 3 : upgrades.has('vacuum-double') ? 2 : 1;

/** The vacuum adds up all of its upgrades, so its hint is put together from them. */
function vacuumHint(upgrades: ReadonlySet<UpgradeId>): string {
  const nozzles = nozzlesOf(upgrades);
  const start = upgrades.has('vacuum-auto') ? 'Pásalo por encima: los saca solo, sin pasarse de fuerza' : 'Mantén y desliza de poro en poro';
  const wide = upgrades.has('vacuum-wide') ? ', desde más lejos' : '';
  const more = nozzles === 3 ? 'salen hasta tres a la vez' : nozzles === 2 ? 'salen dos a la vez' : '';
  return more ? `${start}${wide}. Si hay otros puntos negros cerca, ${more}.` : `${start}${wide}.`;
}

/** Name and hint of a tool with the upgrades the player owns. */
export function labelOf(tool: Tool, upgrades: Iterable<UpgradeId>): { name: string; hint: string; upgraded: boolean } {
  const owned = new Set(upgrades);
  const mine = (Object.keys(UPGRADED) as UpgradeId[]).filter((id) => UPGRADED[id].tool === tool.id && owned.has(id));
  if (!mine.length) return { name: tool.name, hint: tool.hint, upgraded: false };
  const { name, hint } = UPGRADED[mine[mine.length - 1]];
  return { name, hint: tool.id === 'vacuum' ? vacuumHint(owned) : hint, upgraded: true };
}

export const toolById = (id: ToolId): Tool => TOOLS.find((t) => t.id === id)!;

/** How a grip behaves on a kind of target. */
export interface Technique {
  /** Centre and width of the right amount of force, 0-1. */
  center: number;
  width: number;
  /** Seconds of correct force needed. */
  seconds: number;
  /** What excessive force does. */
  excess: 'sore' | 'snap';
  /** How far the right amount of force wanders up and down while pulling, for what fights back. */
  wander?: number;
  /** Share of the progress lost per second while the force is not enough: it sinks back in. */
  sink?: number;
}

const technique = (center: number, width: number, seconds: number, excess: Technique['excess'] = 'sore'): Technique =>
  ({ center, width, seconds, excess });

export const TECHNIQUES: Partial<Record<ToolId, Partial<Record<Kind, Technique>>>> = {
  tweezers: {
    ingrown: technique(0.5, 0.32, 1.7, 'snap'),
    brow: technique(0.55, 0.5, 0.28, 'snap'),
    nose: technique(0.55, 0.46, 0.35, 'snap'),
    ear: technique(0.55, 0.5, 0.3, 'snap'),
    stone: technique(0.6, 0.34, 1.3),
    comb: technique(0.62, 0.3, 2.6),
    monocle: technique(0.55, 0.3, 2.4),
    // Wedged in and heavy: the right pull keeps changing, and it slides back in when the pull is not enough
    bell: { ...technique(0.58, 0.17, 4.2), wander: 0.2, sink: 0.12 },
    shroom: technique(0.58, 0.32, 1.9),
    duck: technique(0.6, 0.32, 2),
    food: technique(0.5, 0.5, 0.35),
  },
  fingers: { blackhead: technique(0.58, 0.24, 1.5), pimple: technique(0.6, 0.26, 1.6), boil: technique(0.62, 0.28, 3) },
  extractor: { blackhead: technique(0.52, 0.36, 2.1), pimple: technique(0.54, 0.34, 2.2) },
  vacuum: { blackhead: technique(0.66, 0.42, 0.8) },
};

export interface Goal {
  kind: GoalKind;
  name: string;
}

/** Checklist order doubles as the suggested routine. */
export const GOALS: Goal[] = [
  { kind: 'dust', name: 'Polvo' },
  { kind: 'crust', name: 'Lagañas' },
  { kind: 'grime', name: 'Suciedad de ojos' },
  { kind: 'beard', name: 'Barba' },
  { kind: 'mustache', name: 'Bigote' },
  { kind: 'brow', name: 'Entrecejo' },
  { kind: 'nose', name: 'Pelos de nariz' },
  { kind: 'ear', name: 'Pelos de oreja' },
  { kind: 'ingrown', name: 'Pelos encarnados' },
  { kind: 'pimple', name: 'Espinillas' },
  { kind: 'blackhead', name: 'Puntos negros' },
  { kind: 'hydration', name: 'Zonas secas' },
  { kind: 'sebum', name: 'Sebo escondido' },
  { kind: 'stone', name: 'Piedras de sebo' },
  { kind: 'comb', name: 'Peineta perdida' },
  { kind: 'monocle', name: 'Monóculo' },
  { kind: 'bell', name: 'Cencerro perdido' },
  { kind: 'spore', name: 'Poros con esporas' },
  { kind: 'shroom', name: 'Hongos' },
  { kind: 'boil', name: 'Forúnculos' },
  { kind: 'duck', name: 'Algo que se tragó' },
  { kind: 'food', name: 'Restos de comida' },
];
