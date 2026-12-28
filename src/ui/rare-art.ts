import type { RareId } from '../types';
import { svg } from './dom';

/** Main colour, dark, light and accent. */
type Palette = [string, string, string, string];
const NATURAL: Record<RareId, Palette> = {
  giant: ['#d8bd82', '#3a2214', '#f3e3b6', '#a67c45'],
  endless: ['#4a2d20', '#2a1912', '#8a604a', '#f0cbbb'],
  volcano: ['#df7d69', '#b34a3c', '#f6b6a4', '#f7eab4'],
  fossil: ['#d39a35', '#8a5a14', '#f3cf7c', '#b57a20'],
  antenna: ['#2f211a', '#1a110c', '#6f5440', '#f3dcc8'],
};
const GOLD: Palette = ['#eab02e', '#8f5f00', '#ffeaa0', '#c98a10'];
const SHADOW = Array(4).fill('#86aa9d') as Palette;

const DRAWINGS: Record<RareId, (p: Palette) => string> = {
  // A plug that keeps coming, in sections
  giant: ([main, dark, light, accent]) =>
    `<g transform="rotate(28 60 60)"><path d="M50 26h20l3 22-3 20 2 20-6 20q-6 8-12 0l-6-20 2-20-3-20z" fill="${main}"/>` +
    `<path d="M47 48q13 7 26 0M50 68q10 6 20 0M48 88q12 6 24 0" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/>` +
    `<path d="M54 34l-1 12M55 54v10M54 74v10M56 94l2 10" stroke="${light}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M45 26q-3-14 14-17 19-1 16 15-2 8-15 8t-15-6z" fill="${dark}"/><path d="M53 16q4-3 9-2" stroke="${light}" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".6"/></g>`,
  // A single hair wound upon itself
  endless: ([main, dark, light, accent]) =>
    `<g fill="none" stroke-linecap="round"><path d="M60 60c3-6 12-3 11 5-1 10-18 12-23 1-6-14 9-27 24-23 19 5 24 28 11 41-15 15-43 11-51-9-9-24 8-49 34-49 29 0 47 24 42 52-2 9-6 16-12 22" stroke="${main}" stroke-width="6.5"/>` +
    `<path d="M51 74c-9-10-1-26 13-28 9-1 18 5 21 13M34 80c-10-20 1-46 24-51" stroke="${light}" stroke-width="2"/></g>` +
    `<circle cx="60" cy="59" r="6.5" fill="${accent}"/><circle cx="60" cy="59" r="2.6" fill="${dark}"/>`,
  // Three eruptions from one crater
  volcano: ([main, dark, light, accent]) =>
    `<path d="M8 104q22-6 34-42 4-9 18-9t18 9q12 36 34 42-52 12-104 0z" fill="${main}"/>` +
    `<path d="M24 99q18-12 24-34M96 99Q80 88 74 68" fill="none" stroke="${light}" stroke-width="4" stroke-linecap="round"/>` +
    `<ellipse cx="60" cy="58" rx="17" ry="6.5" fill="${dark}"/>` +
    `<path d="M47 58c1-10 6-12 5-22-1-8 3-14 8-14s10 5 8 13c-2 9 5 13 5 23 0 5 5 9 4 17-1 6-8 6-8 0 0-5-2-8-5-8s-2 10-7 10-3-9-6-9-4-4-4-10z" fill="${accent}"/>` +
    `<circle cx="60" cy="12" r="5" fill="${accent}"/><circle cx="38" cy="30" r="6" fill="${accent}"/><circle cx="85" cy="26" r="7" fill="${accent}"/>` +
    `<path d="M57 30q-1 9-4 15" stroke="${light}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  // Layer over layer, hard as a stone
  fossil: ([main, dark, light, accent]) =>
    `<path d="M20 72l8-30 24-20 30 6 20 26-4 30-26 18-34-4z" fill="${main}"/>` +
    `<path d="M20 72l18 26 34 4 26-18 4-30-18 10-28 14z" fill="${accent}"/>` +
    `<path d="M28 42l24-20 30 6-22 14z" fill="${light}"/>` +
    `<path d="M25 56q22 6 38-6t34-6M22 68q26 9 44-5t35-8M30 84q22 6 40-8t30-6" fill="none" stroke="${dark}" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M38 40l12-9M60 96l14-4" stroke="${light}" stroke-width="3" stroke-linecap="round"/>`,
  // Absurdly long
  antenna: ([main, dark, light, accent]) =>
    `<path d="M24 101C46 84 18 62 40 52s46 20 56 0-30-20-24-32 22-10 30-12" fill="none" stroke="${main}" stroke-width="5.5" stroke-linecap="round"/>` +
    `<path d="M31 86c4-10-2-22 10-29M62 57c12 4 26 6 31-5" fill="none" stroke="${light}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M14 110q-3-10 6-13 9-2 9 6-3 9-15 7z" fill="${accent}"/><circle cx="22" cy="102" r="3" fill="${dark}"/>`,
};

/** Stands in for the real thing, and is its silhouette until it turns up. */
export const rareArt = (id: RareId, look: 'natural' | 'golden' | 'shadow') =>
  svg('0 0 120 120', 'rare-art', DRAWINGS[id](look === 'golden' ? GOLD : look === 'shadow' ? SHADOW : NATURAL[id]));
