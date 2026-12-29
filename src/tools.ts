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
  { id: 'gauze', name: 'Gasa', mode: 'paint', radius: 24, kinds: ['crust', 'grime'],
    hint: 'Limpia ojos y pestañas con pasadas suaves. Cámbiala cuando se ensucie.' },
  { id: 'foam', name: 'Espuma', mode: 'paint', radius: 46, kinds: ['beard', 'mustache'],
    hint: 'Cubre barba y bigote antes de afeitar.' },
  { id: 'razor', name: 'Navaja', mode: 'paint', radius: 30, kinds: ['beard', 'mustache', 'browcore'],
    hint: 'Pasadas lentas hacia abajo, siempre con espuma. Enjuágala al llenarse.' },
  { id: 'trimmer', name: 'Recortador', mode: 'paint', radius: 13, kinds: ['nose', 'ear'],
    hint: 'Acércalo a cada pelo de nariz y oreja.' },
  { id: 'needle', name: 'Aguja', mode: 'grip', radius: 6.5, kinds: ['pimple', 'boil', 'ingrown'],
    hint: 'Arrastra suave a la derecha: abre espinillas y libera pelos encarnados.' },
  { id: 'tweezers', name: 'Pinzas', mode: 'grip', radius: 6.5, kinds: ['ingrown', 'brow', 'nose', 'ear', 'stone', 'comb', 'monocle', 'bell', 'shroom', 'duck'],
    hint: 'Agarra y tira con tensión pareja. Si tiras muy fuerte, el pelo se corta.' },
  { id: 'fingers', name: 'Dedos', mode: 'grip', radius: 6.5, kinds: ['blackhead', 'pimple', 'boil', 'spore'],
    hint: 'Arrastra a la derecha para apretar. Los puntos negros que se tocan salen juntos.' },
  { id: 'extractor', name: 'Extractor', mode: 'grip', radius: 6.5, kinds: ['blackhead'],
    hint: 'Más lento que los dedos, pero más suave con la piel.' },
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
  { id: 'scraper', name: 'Espátula', mode: 'paint', radius: 15, kinds: ['sebum'],
    hint: 'Frota el sebo de los pliegues hasta despegarlo.' },
];

/** What an upgrade changes in how its tool is presented. */
const UPGRADED: Record<UpgradeId, { tool: ToolId; name: string; hint: string }> = {
  'tweezers-firm': { tool: 'tweezers', name: 'Pinzas firmes', hint: 'Agarra y tira: el pelo ya no se corta, ni aunque te pases de fuerza.' },
  'razor-wide': { tool: 'razor', name: 'Navaja ancha', hint: 'Pasadas lentas hacia abajo, siempre con espuma. Abarca más y se llena más despacio.' },
  'strip-deep': { tool: 'strip', name: 'Tira profunda', hint: 'Pégala, espera a que seque y arrástrala: se lleva también los profundos.' },
  'vacuum-double': { tool: 'vacuum', name: 'Doble boquilla', hint: 'Mantén y desliza: si hay otro punto negro cerca, salen los dos.' },
};

/** Name and hint of a tool with the upgrades the player owns. */
export function labelOf(tool: Tool, upgrades: Iterable<UpgradeId>): { name: string; hint: string; upgraded: boolean } {
  for (const id of upgrades) if (UPGRADED[id].tool === tool.id) return { ...UPGRADED[id], upgraded: true };
  return { name: tool.name, hint: tool.hint, upgraded: false };
}

export const toolById = (id: ToolId): Tool => TOOLS.find((t) => t.id === id)!;

/** How a grip behaves on a kind of target. */
export interface Technique {
  /** Centre and width of the right amount of force, 0-1. */
  center: number;
  width: number;
  /** Seconds of correct force needed. */
  seconds: number;
  /** `open` only prepares the target; `clean` removes it. */
  effect: 'open' | 'clean';
  /** What excessive force does. */
  excess: 'sore' | 'snap';
}

const technique = (
  center: number, width: number, seconds: number,
  effect: Technique['effect'] = 'clean', excess: Technique['excess'] = 'sore',
): Technique => ({ center, width, seconds, effect, excess });

export const TECHNIQUES: Partial<Record<ToolId, Partial<Record<Kind, Technique>>>> = {
  needle: { pimple: technique(0.45, 0.5, 0.35, 'open'), boil: technique(0.45, 0.42, 0.9, 'open'), ingrown: technique(0.45, 0.46, 0.7, 'open') },
  tweezers: {
    ingrown: technique(0.5, 0.32, 1.7, 'clean', 'snap'),
    brow: technique(0.55, 0.5, 0.28, 'clean', 'snap'),
    nose: technique(0.55, 0.46, 0.35, 'clean', 'snap'),
    ear: technique(0.55, 0.5, 0.3, 'clean', 'snap'),
    stone: technique(0.6, 0.34, 1.3),
    comb: technique(0.62, 0.3, 2.6),
    monocle: technique(0.55, 0.3, 2.4),
    bell: technique(0.62, 0.3, 2.8),
    shroom: technique(0.58, 0.32, 1.9),
    duck: technique(0.6, 0.32, 2),
  },
  fingers: { blackhead: technique(0.58, 0.24, 1.5), pimple: technique(0.6, 0.26, 1.6), boil: technique(0.62, 0.28, 3) },
  extractor: { blackhead: technique(0.52, 0.36, 2.1) },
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
];
