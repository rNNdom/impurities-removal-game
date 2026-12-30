/**
 * Fake data for ui-demo.html, never part of the game. Options in the URL:
 * `coins=12345` balance, `icons=0` without drawn tools, `long` very long texts,
 * `collection=empty|half|full` what has been collected, `fill=0.5` level of the current jar, `jars=12` how many are full,
 * `unsaved` warning that nothing is being stored, `portraits=0` without the sample portrait, `tip=0` payment without a tip,
 * `extra=0` nor finds or runs, like the old receipts.
 */
import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/rubik';
import '../style.css';
import '../hub.css';
import { Sound } from '../audio';
import type { AlbumCard, ClientCard, ClientId, CollectionView, ComboState, HubView, JarView, ShopCard } from '../contracts';
import { DON_POPI } from '../character';
import { decorate, decorCards, newDecor } from '../decor';
import { Game } from '../game';
import { newProfile } from '../profile';
import { Stage } from '../scene/stage';
import { TOOLS, toolById } from '../tools';
import type { GoalKind, Rare, RareId, ToolId } from '../types';
import { createCoinBadge } from './coins';
import { createComboMeter } from './combo-meter';
import { createFindCard } from './find-card';
import { createHub } from './hub';
import { createJarWidget } from './jar-widget';
import { createPayment } from './payment';
import { portraitOf } from './portrait';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const options = new URLSearchParams(location.search);
const long = options.has('long');

interface Person extends Omit<ClientCard, 'missing' | 'waitingFor' | 'inProgress' | 'stranger' | 'away'> { needs: ToolId[] }
const people: Person[] = [
  { id: 'nico', name: 'Nico', title: 'Adolescente', pay: 45, visits: 4, bestStars: 3, needs: [],
    story: 'Hoy es su primera cita y lleva desde las seis de la mañana frente al espejo.',
    request: 'Quítame estos puntos negros antes de las ocho, por favor.' },
  { id: 'marta', name: 'Marta', title: 'Camionera', pay: 50, visits: 1, bestStars: 1, needs: [],
    story: 'Una semana de ruta con la ventanilla abierta. Trae medio desierto en la cara.',
    request: 'Sácame el polvo de encima, que ya ni me reconoce el perro.' },
  { id: 'anselmo', name: long ? 'Don Anselmo Bartolomé de la Santísima Trinidad' : 'Don Anselmo', title: 'Abuelo', pay: 65, visits: 0, bestStars: null, needs: ['cream'],
    story: 'Mañana conoce a su nieta. ' + (long ? 'Hace años que no pisa un spa y no está del todo seguro de haber entrado al lugar correcto, pero la silla es cómoda y le ofrecieron té. '.repeat(3) : 'No quiere asustarla con las orejas.'),
    request: long ? 'Déjame las orejas como cuando tenía veinte años, la nariz también, y si queda tiempo mira esa parte seca de la frente que me pica cuando cambia el clima.' : 'Déjame las orejas como cuando tenía veinte años.' },
  { id: 'tomas', name: 'Tomás', title: 'Novio con prisa', pay: 80, visits: 0, bestStars: null, needs: ['foam', 'razor'],
    story: 'Se casa en una hora y todavía tiene la barba de la despedida.',
    request: 'Que en las fotos parezca que dormí.' },
  { id: 'don-popi', name: 'Don Popi', title: 'Caso extremo', pay: 280, visits: 0, bestStars: null, needs: ['foam', 'razor', 'cream', 'trimmer'],
    story: 'Nadie recuerda la última vez que se lavó la cara. Tampoco se acuerda Don Popi.',
    request: 'Haz lo que puedas. Yo traje revista.' },
];

interface Article extends Omit<ShopCard, 'state' | 'lockedBy'> { tools: ToolId[]; requires?: ToolId }
const article = (id: string, name: string, price: number, tools: ToolId[], description: string): Article =>
  ({ id, name, price, tools, description, kind: 'tool', icon: tools.at(-1)! });
const upgrade = (id: string, name: string, price: number, requires: ToolId, description: string): Article =>
  ({ id, name, price, tools: [], requires, description, kind: 'upgrade', icon: requires });
const articles: Article[] = [
  article('trimmer', 'Recortador', 70, ['trimmer'], 'Corta pelos de nariz y oreja sin tirones.'),
  article('roller', 'Rodillo frío', 60, ['roller'], 'Calma la piel irritada.'),
  article('cream', 'Crema', 90, ['cream'], 'Hidrata las zonas secas.'),
  article('extractor', 'Extractor', 100, ['extractor'], 'Puntos negros sin maltratar la piel.' + (long ? ' Acero quirúrgico, dos puntas y un estuche que probablemente vas a perder.' : '')),
  article('shaving', 'Kit de afeitado', 130, ['foam', 'razor'], 'Espuma y navaja para barba y bigote.'),
  article('strip', 'Tira de poros', 160, ['strip'], 'Saca muchos puntos superficiales de una vez.'),
  article('vacuum', 'Aspirador', 180, ['vacuum'], 'De poro en poro, sin soltar.'),
  upgrade('tweezers-firm', 'Pinzas firmes', 180, 'tweezers', 'El pelo ya no se corta si tiras de más.'),
  upgrade('razor-wide', 'Navaja ancha', 220, 'razor', 'Pasada un 50% más ancha y se llena más despacio.'),
  upgrade('strip-deep', 'Tira profunda', 300, 'strip', 'También saca los puntos negros profundos.'),
  upgrade('vacuum-double', 'Doble boquilla', 320, 'vacuum', 'Saca también el punto negro más cercano.'),
];

let coins = Number(options.get('coins') ?? 175);
let current: ClientId | null = 'marta';
let decor = newDecor();
const tools = new Set<ToolId>(['brush', 'gauze', 'tweezers', 'fingers', 'roller']);
const bought = new Set(['roller']);
let portrait: HTMLCanvasElement | undefined;
let sound = true;

const CONTENTS: Record<string, [GoalKind, number][]> = {
  half: [['blackhead', 0.41], ['dust', 0.24], ['pimple', 0.16], ['brow', 0.09], ['crust', 0.06], ['grime', 0.04]],
  full: [['beard', 0.3], ['blackhead', 0.24], ['dust', 0.12], ['pimple', 0.1], ['ear', 0.07], ['crust', 0.06], ['ingrown', 0.05], ['grime', 0.04], ['brow', 0.02]],
};
const stage = options.get('collection') ?? 'half';
const contents = (CONTENTS[stage] ?? []).map(([kind, share]) => ({ kind, share }));
const capacity = (index: number) => Math.min(3000, Math.round((300 * 1.5 ** index) / 10) * 10);
const fullJars = Number(options.get('jars') ?? { empty: 0, half: 2, full: 14 }[stage] ?? 0);
const jar: JarView = { fill: stage === 'empty' ? 0 : Number(options.get('fill') ?? 0.52), capacity: capacity(fullJars), contents };
const RARES: [RareId, string, string, string][] = [
  ['giant', 'El Titán', 'Salió en tramos, con pausas para respirar. Cuando terminó, el poro tenía eco.', 'Un punto negro que parece más hondo que los demás.'],
  ['endless', 'La Interminable', 'Llevaba años dando vueltas ahí dentro sin encontrar la salida.', 'Un pelo encarnado que se enrolla sobre sí mismo.'],
  ['volcano', 'El Volcán', 'Tres erupciones. Los vecinos ya habían evacuado.', 'Una espinilla que no se rinde a la primera.'],
  ['fossil', 'El Fósil', 'Capa sobre capa. En la del medio todavía era martes.', 'Una lagaña dura como piedra.'],
  ['antenna', 'La Antena', 'Captaba dos emisoras y media.', 'Un solo pelo, absurdamente largo, entre cejas, nariz u orejas.'],
];
const album: AlbumCard[] = RARES.map(([id, name, story, hint], i) => {
  const found = stage === 'full' ? [12, 4, 7, 1, 23][i] : stage === 'half' ? [2, 0, 1, 0, 0][i] : 0;
  return { id, name, story: long ? `${story} `.repeat(3) : story, hint, found, golden: found > 6 ? 1 : 0, record: found ? ['14,2 mm', '86,0 mm', '11,5 mm', '6,8 mm', '104,3 mm'][i] : null };
});
const collection: CollectionView = {
  // Each jar filled up in a different season
  jars: [...Array.from({ length: fullJars }, (_, i): JarView => ({
    fill: 1, capacity: capacity(i), contents: contents.map((c, k) => ({ ...c, share: c.share * (1 + 0.7 * Math.sin(i * 1.7 + k * 2)) })),
  })), jar],
  total: 0, album, bestCombo: { empty: 0, half: 18, full: 214 }[stage] ?? 0,
};
collection.total = Math.round(collection.jars.reduce((sum, j) => sum + j.fill * j.capacity, 0));

function view(): HubView {
  return {
    coins,
    sound,
    collection,
    unsaved: options.has('unsaved'),
    decor: decorCards({ ...newProfile(), coins, decor }),
    clients: people.map(({ needs, ...person }) => ({
      ...person,
      stranger: false,
      away: false,
      missing: needs.filter((t) => !tools.has(t)).map((t) => toolById(t).name),
      waitingFor: person.id === 'don-popi' ? people.filter((p) => p.id !== 'don-popi' && !p.visits).map((p) => p.name) : [],
      inProgress: person.id === current,
      portrait: person.id === 'don-popi' && portrait ? portraitOf('don-popi') : undefined,
    })),
    shop: articles.map(({ tools: _, requires, ...item }) => {
      const locked = requires && !tools.has(requires);
      return {
        ...item,
        state: bought.has(item.id) ? 'owned' : locked ? 'locked' : item.price > coins ? 'unaffordable' : 'available',
        lockedBy: locked ? `Necesitas ${toolById(requires).name}` : undefined,
      };
    }),
  };
}

const icons = new Map<ToolId, HTMLCanvasElement>();
if (options.get('icons') !== '0') {
  const canvas = document.createElement('canvas');
  const game = new Game(DON_POPI, 7);
  const scene = new Stage(canvas, game);
  for (const { id } of TOOLS) icons.set(id, Object.assign(document.createElement('canvas'), { width: 198, height: 222 }));
  scene.icons(icons);
  if (options.get('portraits') !== '0') {
    const face = Object.assign(document.createElement('canvas'), { width: 400, height: 480 });
    scene.resize(400, 480, 1);
    scene.portraits([{ game, canvas: face }]);
    portrait = face;
  }
}

const confirmDialog = $<HTMLDialogElement>('confirm');
const finishDialog = $<HTMLDialogElement>('finish');
let wanted: ClientId | null = null;

const hub = createHub(document.body, {
  onServe(id) {
    if (current && current !== id) {
      wanted = id;
      confirmDialog.returnValue = '';
      confirmDialog.showModal();
    } else serve(id);
  },
  onBuy(id) {
    const item = articles.find((a) => a.id === id)!;
    if (bought.has(id) || item.price > coins) return;
    coins -= item.price;
    bought.add(id);
    item.tools.forEach((t) => tools.add(t));
    hub.update(view());
  },
  onSoftHoles() {},
  onDecorate(id) {
    const after = decorate({ ...newProfile(), coins, decor }, id);
    if (after) ({ coins, decor } = after);
    hub.update(view());
  },
  onSound() {
    sound = !sound;
    hub.update(view());
  },
}, (tool) => icons.get(tool) ?? null);

const badge = createCoinBadge($('panel'));
const payment = createPayment($('payment'));

function serve(id: ClientId): void {
  current = id;
  hub.hide();
  $('app').inert = false;
  badge.set(coins);
  $('pay').focus();
}
function lobby(): void {
  $('app').inert = true;
  hub.show(view());
}

confirmDialog.addEventListener('close', () => {
  if (confirmDialog.returnValue === 'ok' && wanted) serve(wanted);
});
$('back').addEventListener('click', lobby);
$('pay').addEventListener('click', () => {
  const person = people.find((p) => p.id === current) ?? people[0];
  const tip = options.get('tip') === '0' ? 0 : Math.round(person.pay * 0.2);
  const extra = options.get('extra') === '0' ? {} : { finds: 50, combo: Math.round(person.pay * 0.15) };
  const total = person.pay + tip + (extra.finds ?? 0) + (extra.combo ?? 0);
  coins += total;
  current = null;
  badge.set(coins);
  payment.show({
    client: { name: person.name, thanks: long ? 'Me veo diez años menos. O cinco. '.repeat(6).trim() : 'Ahora sí me reconoce el perro. ¡Gracias!' },
    payment: { base: person.pay, tip, ...extra, total }, stars: 3, coins,
  });
  finishDialog.returnValue = '';
  finishDialog.showModal();
});
finishDialog.addEventListener('close', () => finishDialog.returnValue === 'ok' && lobby());

// Pieces of the visit, over whatever face there is
const hud = document.createElement('div');
hud.className = 'visit-hud';
$('stage').append(hud);
$('stage').style.background = portrait ? `url(${portrait.toDataURL()}) center / contain no-repeat` : '';
const audio = new Sound();
const widget = createJarWidget(hud);
const meter = createComboMeter(hud);
const card = createFindCard(hud);
const STEPS = [5, 12, 25, 45, 70];
let combo: ComboState = { count: 0, best: 0, tier: 0, next: STEPS[0] };
let held: JarView = { ...jar };
const KINDS: GoalKind[] = ['blackhead', 'pimple', 'brow', 'crust', 'dust'];
let taken = 0;

function setCombo(count: number, quiet = false): void {
  const tier = STEPS.filter((s) => count >= s).length;
  combo = { count, best: Math.max(count, combo.best), tier, next: STEPS[tier] ?? null };
  meter.update(combo, quiet);
  audio.combo(combo, quiet);
}
function take(kind: GoalKind): void {
  const fill = held.fill + 1 / held.capacity;
  held = fill >= 1 ? { ...held, fill: 0 } : { ...held, fill, contents: contents.length ? contents : [{ kind, share: 1 }] };
  widget.update(held, kind);
  audio.cleaned({ id: 0, kind, x: 0, y: 0, r: kind === 'pimple' ? 7 : 2.6, angle: 0, seed: 0, hp: 0, prep: 0, open: true }, 'fingers');
}
widget.element.addEventListener('jar:full', () => audio.jarFull());
widget.update(held);
setCombo(0, true);

const addButton = (parent: string, label: string, press: () => void) => {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
  button.addEventListener('click', press);
  $(parent).append(button);
};
$('one').addEventListener('click', () => {
  take(KINDS[taken++ % KINDS.length]);
  setCombo(combo.count + 1);
});
$('burst').addEventListener('click', () => {
  for (let i = 0; i < 30; i++) take('blackhead');
  setCombo(combo.count + 1);
});
$('cut').addEventListener('click', () => {
  audio.hurt();
  setCombo(0);
});
STEPS.forEach((step) => addButton('tiers', String(step), () => {
  setCombo(step - 1, true);
  setCombo(step);
}));
const showFind = (id: RareId, golden: boolean, isNew: boolean, isRecord: boolean) => {
  const rare: Rare = { id, golden, size: 142 };
  card.show({ rare, name: RARES.find((r) => r[0] === id)![1], size: '14,2 mm', isNew, isRecord, coins: golden ? 40 : 10 });
  audio.found(rare);
};
addButton('finds', 'Hallazgo', () => showFind('giant', false, false, false));
addButton('finds', 'Nuevo', () => showFind('endless', false, true, true));
addButton('finds', 'Dorado', () => showFind('volcano', true, false, false));
addButton('finds', 'Récord', () => showFind('antenna', false, false, true));
const phases = new Map<RareId, number>();
RARES.forEach(([id, name]) => addButton('phases', `Fase de ${name}`, () => {
  const step = ((phases.get(id) ?? 0) % 3) + 1;
  phases.set(id, step);
  audio.phase({ id, golden: false, size: 142 }, step, 3);
}));

lobby();
