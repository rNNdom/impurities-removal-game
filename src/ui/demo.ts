/**
 * Fake data for ui-demo.html, never part of the game. Options in the URL:
 * `coins=12345` balance, `icons=0` without drawn tools, `long` very long texts,
 * `unsaved` warning that nothing is being stored, `portraits=0` without the sample portrait, `tip=0` payment without a tip.
 */
import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/rubik';
import '../style.css';
import '../hub.css';
import type { ClientCard, ClientId, HubView, ShopCard } from '../contracts';
import { DON_POPI } from '../character';
import { Game } from '../game';
import { Stage } from '../scene/stage';
import { TOOLS, toolById } from '../tools';
import type { ToolId } from '../types';
import { createCoinBadge } from './coins';
import { createHub } from './hub';
import { createPayment } from './payment';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const options = new URLSearchParams(location.search);
const long = options.has('long');

interface Person extends Omit<ClientCard, 'missing' | 'waitingFor' | 'inProgress'> { needs: ToolId[] }
const people: Person[] = [
  { id: 'nico', name: 'Nico', title: 'Adolescente', pay: 60, visits: 4, bestStars: 3, needs: [],
    story: 'Hoy es su primera cita y lleva desde las seis de la mañana frente al espejo.',
    request: 'Quítame estos puntos negros antes de las ocho, por favor.' },
  { id: 'marta', name: 'Marta', title: 'Camionera', pay: 80, visits: 1, bestStars: 1, needs: [],
    story: 'Una semana de ruta con la ventanilla abierta. Trae medio desierto en la cara.',
    request: 'Sácame el polvo de encima, que ya ni me reconoce el perro.' },
  { id: 'anselmo', name: long ? 'Don Anselmo Bartolomé de la Santísima Trinidad' : 'Don Anselmo', title: 'Abuelo', pay: 130, visits: 0, bestStars: null, needs: ['cream'],
    story: 'Mañana conoce a su nieta. ' + (long ? 'Hace años que no pisa un spa y no está del todo seguro de haber entrado al lugar correcto, pero la silla es cómoda y le ofrecieron té. '.repeat(3) : 'No quiere asustarla con las orejas.'),
    request: long ? 'Déjame las orejas como cuando tenía veinte años, la nariz también, y si queda tiempo mira esa parte seca de la frente que me pica cuando cambia el clima.' : 'Déjame las orejas como cuando tenía veinte años.' },
  { id: 'tomas', name: 'Tomás', title: 'Novio con prisa', pay: 150, visits: 0, bestStars: null, needs: ['foam', 'razor'],
    story: 'Se casa en una hora y todavía tiene la barba de la despedida.',
    request: 'Que en las fotos parezca que dormí.' },
  { id: 'don-popi', name: 'Don Popi', title: 'Caso extremo', pay: 450, visits: 0, bestStars: null, needs: ['foam', 'razor', 'cream', 'trimmer'],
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
const tools = new Set<ToolId>(['brush', 'gauze', 'tweezers', 'needle', 'fingers', 'roller']);
const bought = new Set(['roller']);
let portrait: string | undefined;
let sound = true;

function view(): HubView {
  return {
    coins,
    sound,
    unsaved: options.has('unsaved'),
    clients: people.map(({ needs, ...person }) => ({
      ...person,
      missing: needs.filter((t) => !tools.has(t)).map((t) => toolById(t).name),
      waitingFor: person.id === 'don-popi' ? people.filter((p) => p.id !== 'don-popi' && !p.visits).map((p) => p.name) : [],
      inProgress: person.id === current,
      portrait: person.id === 'don-popi' ? portrait : undefined,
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
  const stage = new Stage(canvas, game);
  for (const { id } of TOOLS) icons.set(id, Object.assign(document.createElement('canvas'), { width: 198, height: 222 }));
  stage.icons(icons);
  if (options.get('portraits') !== '0') {
    const face = Object.assign(document.createElement('canvas'), { width: 400, height: 480 });
    stage.resize(400, 480, 1);
    stage.portraits([{ game, canvas: face }]);
    portrait = face.toDataURL();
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
  const tip = options.get('tip') === '0' ? 0 : person.pay * 0.2;
  const total = person.pay + tip;
  coins += total;
  current = null;
  badge.set(coins);
  payment.show({
    client: { name: person.name, thanks: long ? 'Me veo diez años menos. O cinco. '.repeat(6).trim() : 'Ahora sí me reconoce el perro. ¡Gracias!' },
    payment: { base: person.pay, tip, total }, stars: 3, coins,
  });
  finishDialog.returnValue = '';
  finishDialog.showModal();
});
finishDialog.addEventListener('close', () => finishDialog.returnValue === 'ok' && lobby());

lobby();
