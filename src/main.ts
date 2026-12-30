import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/rubik';
import './style.css';
import './hub.css';
import { Sound } from './audio';
import { announce, canServe, characterOf, clientOf, collect, endVisit, hubView, jarSoFar, kindsOf, purchase, receiptOf, redecorate, resumeCareer, startVisit, syncProfile } from './career';
import { clientById, CLIENTS } from './clients';
import type { Client, ClientId, DecorId, Stars } from './contracts';
import { anchor, diagnose, Game, Grip, hitDistance, isHair, LET_GO, suction, type Problem } from './game';
import { clamp, distance } from './geometry';
import { DECOR } from './decor';
import { depthOf } from './depth';
import { hasArrived } from './economy';
import { isBelonging, isTucked } from './hideout';
import { Pressure } from './pressure';
import { Overlay, type Gauge } from './overlay';
import { phaseOf } from './rares';
import { prepareSculpture, sculptureOf } from './scene/sculpt';
import { Stage } from './scene/stage';
import { isUnderStrip } from './strip';
import { loadSoftHoles, loadSound, saveGame, saveSoftHoles, saveSound } from './storage';
import { showTimings, timed } from './timing';
import { portraitOf } from './ui/portrait';
import { GOALS, labelOf, TOOLS, toolById, type Tool } from './tools';
import type { GoalKind, Item, Point, Rare, ToolId } from './types';
import { createCoinBadge } from './ui/coins';
import { createComboMeter } from './ui/combo-meter';
import { h } from './ui/dom';
import { createFindCard } from './ui/find-card';
import { createHub } from './ui/hub';
import { createJarWidget } from './ui/jar-widget';
import { createPayment } from './ui/payment';
import { joinOptions } from './ui/text';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const PORTRAIT_SEED = 7;
const STRIP_DRY_SECONDS = 2.2;
/** Peeling faster than this hurts. */
const STRIP_MIN_SECONDS = 0.45;

/** Drawn once at this size, for the album and for the sign of the visit. */
const PICTURE_SIZE = 320;

const career = resumeCareer();
/** The face on the chair. Between visits it is only a stand-in: `career.game` tells whether there is a visit. */
let game = career.game ?? sampleOf(CLIENTS[0]);
let tool: Tool = TOOLS[0];

/** The usual face of a client, for the lobby: nothing special hides in it. */
function sampleOf(client: Client): Game {
  return new Game(characterOf(client), PORTRAIT_SEED, undefined, undefined, false);
}

const sound = new Sound();
sound.enabled = loadSound();

// --- Lobby -----------------------------------------------------------------
/** Drawn ahead of time and shipped with the game: they show at once. */
const portraits = new Map<ClientId, string>(CLIENTS.map((c) => [c.id, portraitOf(c.id)]));
const icons = new Map<ToolId, HTMLCanvasElement>();
let inLobby = true;
/** Until the scene is ready, remembers who was chosen. */
let requested: ClientId | null = null;
let serve = (id: ClientId): void => void (requested = id);
/** Null until it is drawn, which happens soon after: the album is told once it is there. */
let pictureOf = (_: Rare): HTMLCanvasElement | null => null;

/** The same, for the place and what can be put in it. */
let roomPicture = (): HTMLCanvasElement | null => null;
let pieceOf = (_: DecorId): HTMLCanvasElement | null => null;
let decorated = (): void => {};

const hub = createHub(document.body, {
  onServe: (id) => serve(id),
  onBuy(id) {
    purchase(career, id);
    refreshLobby();
  },
  onDecorate(id) {
    redecorate(career, id);
    decorated();
    refreshLobby();
    void warmUp(); // someone new may have come in
  },
  onSound: () => toggleSound(),
  onSoftHoles() {
    stage.softHoles = !stage.softHoles;
    saveSoftHoles(stage.softHoles);
    refreshLobby();
  },
}, (id) => icons.get(id) ?? null, (rare) => pictureOf(rare), { room: () => roomPicture(), piece: (id) => pieceOf(id) });
let softHoles = () => loadSoftHoles();
const lobbyView = () => hubView(career, portraits, sound.enabled, softHoles());
const refreshLobby = () => hub.update(lobbyView());

const app = $('app');
app.inert = true;
hub.show(lobbyView());
// Building the scene takes a moment: the lobby is painted first
await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

// Picking up with a sculpted client: it has to be modelled first. If it cannot be, it falls back to a plainer face
await prepareSculpture(game.character).catch(() => {});

const canvas = $<HTMLCanvasElement>('canvas');
const overlay = new Overlay($<HTMLCanvasElement>('overlay'));

function createStage(): Stage {
  try {
    return new Stage(canvas, game);
  } catch (error) {
    hub.hide();
    $('toast').textContent = 'Este juego necesita WebGL 2 y tu navegador no lo tiene disponible.';
    $('toast').classList.add('show');
    throw error;
  }
}
const built = timed('montar la escena');
const stage = createStage();
built();
showTimings(stage.context);

let lostTimer = 0;
canvas.addEventListener('webglcontextlost', () => {
  clearTimeout(lostTimer);
  toast('La tarjeta gráfica se reinició. Un momento…');
  // Some browsers do not give it back until the page is loaded again
  lostTimer = window.setTimeout(() => {
    saveNow();
    const safe = !career.unsaved && !career.visitUnsaved;
    toast(`La imagen no ha vuelto. Recarga la página${safe ? ': tu avance está guardado' : ''}.`, 60_000);
  }, 4000);
});
canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(lostTimer);
  hideToast();
  void warmUp();
  refreshLobby();
});
stage.softHoles = loadSoftHoles();
if (stage.softHoles) stage.load(game);
softHoles = () => stage.softHoles;

// --- Pictures of the special finds and of the decoration ---------------------
const pictures = new Map<string, HTMLCanvasElement>();
const wantedPictures = new Map<string, () => HTMLCanvasElement>();
let picturing = false;
let decorReady: Promise<void> | null = null;
const pictureKey = ({ id, golden }: Rare) => `${id}:${golden}`;

function pictureFor(key: string, draw: () => HTMLCanvasElement): HTMLCanvasElement | null {
  const picture = pictures.get(key);
  if (picture) return picture;
  wantedPictures.set(key, draw);
  if (!picturing) void drawPictures();
  return null;
}
pictureOf = (rare) => pictureFor(pictureKey(rare), () => stage.findImage(rare, PICTURE_SIZE));
pieceOf = (id) => pictureFor(`piece:${id}`, () => stage.decorImage(id, 240));
roomPicture = () => pictureFor('room', () => stage.roomImage(1300, 1000));
let hung = '';
decorated = () => {
  const { placed } = career.profile.decor;
  const key = JSON.stringify(placed);
  if (key === hung) return;
  hung = key;
  stage.decorate(placed);
  pictures.delete('room');
};
decorated();

/** One at a time, letting the page breathe in between, and never in the middle of a visit. */
async function drawPictures(): Promise<void> {
  picturing = true;
  decorReady ??= stage.prepareDecor(DECOR.map((d) => d.id));
  await decorReady;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (stage.preparing) continue;
    const [next] = wantedPictures;
    if (!next || !inLobby || stage.lost) break;
    const [key, draw] = next;
    wantedPictures.delete(key);
    const picture = draw();
    if (stage.lost) break;
    pictures.set(key, picture);
    refreshLobby();
  }
  wantedPictures.clear(); // whoever still needs one asks again
  picturing = false;
}

// --- Saving ----------------------------------------------------------------
const saveButton = $('save');
let saveTimer = 0;

function saveNow(): void {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!career.game) return;
  career.visitUnsaved = !saveGame(game);
  saveButton.textContent = career.visitUnsaved ? 'No se pudo guardar' : 'Guardado';
}

function saveSoon(): void {
  if (saveTimer) return;
  saveButton.textContent = 'Guardar';
  saveTimer = window.setTimeout(saveNow, 700);
}

// --- Toast -----------------------------------------------------------------
const toastElement = $('toast');
let toastTimer = 0;
function toast(text: string, milliseconds = 2800): void {
  toastElement.textContent = text;
  toastElement.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, milliseconds);
}
const hideToast = () => toastElement.classList.remove('show');

const PROBLEMS: Record<Problem, string> = {
  dry: 'Está seco.',
  clogged: 'Está llena de residuos: enjuágala.',
  rough: 'Con cuidado: pasadas más suaves sobre el ojo.',
  grain: 'A contrapelo irrita. Afeita hacia abajo.',
  fast: 'Muy rápido: la navaja resbala. Baja la velocidad.',
  dirty: 'Limpia bien esta zona antes de hidratarla.',
  empty: 'Se acabó la crema del dedo. Suelta y toma más.',
  shut: 'Está tapado. Ábrelo más y sujétalo con una tenaza.',
};

// --- Panel -----------------------------------------------------------------
const goalRows = new Map<GoalKind, { button: HTMLButtonElement; count: HTMLElement }>();
let highlight: GoalKind | null = null;
let highlightTimer = 0;

/** Only what this client brings. */
function listGoals(): void {
  goalRows.clear();
  const kinds = kindsOf(game.character);
  $('goals').replaceChildren(...GOALS.filter((g) => kinds.includes(g.kind)).map(goalRow));
}

function goalRow(goal: (typeof GOALS)[number]): HTMLLIElement {
  const li = document.createElement('li');
  const button = document.createElement('button');
  const name = document.createElement('span');
  const count = document.createElement('b');
  button.type = 'button';
  button.title = 'Ver dónde quedan';
  name.textContent = goal.name;
  button.append(name, count);
  button.addEventListener('click', () => {
    const pending = game.items.find((i) => i.kind === goal.kind && i.hp > 0);
    if (!pending) return;
    selectTool(examine(pending).tool);
    highlight = goal.kind;
    clearTimeout(highlightTimer);
    highlightTimer = window.setTimeout(() => (highlight = null), 2800);
  });
  li.append(button);
  goalRows.set(goal.kind, { button, count });
  return li;
}

/** What an item needs, suggesting only tools the player owns. */
const examine = (item: Item) => diagnose(item, career.profile.tools);

function showStars(element: HTMLElement, stars = game.stars): void {
  element.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  element.setAttribute('aria-label', `${stars} de 3 estrellas`);
}

let panelDirty = true;
function updatePanel(): void {
  panelDirty = false;
  const { done, total } = game.tally();
  const percent = Math.floor((done / total) * 100);
  $('left').textContent = String(total - done);
  $('done').textContent = `${done} de ${total} limpias (${percent}%)`;
  const bar = $('bar');
  bar.setAttribute('aria-valuenow', String(percent));
  (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${done / total})`;
  for (const [kind, row] of goalRows) {
    const tally = game.tally(kind);
    row.count.textContent = `${tally.done}/${tally.total}`;
    row.button.classList.toggle('complete', tally.done === tally.total);
  }
  showStars($('stars'));
}

// --- Pieces of the visit over the face ---------------------------------------
const hud = h('div', { class: 'visit-hud' });
$('stage').append(hud);
const jarWidget = createJarWidget(hud);
const comboMeter = createComboMeter(hud);
const findCard = createFindCard(hud, (rare) => pictures.get(pictureKey(rare)) ?? null);
jarWidget.element.addEventListener('jar:full', () => sound.jarFull());

// --- Tools -----------------------------------------------------------------
const toolButtons = new Map<ToolId, HTMLButtonElement>();
for (const t of TOOLS) {
  const icon = document.createElement('canvas');
  icon.width = 198;
  icon.height = 222;
  icon.setAttribute('aria-hidden', 'true');
  icons.set(t.id, icon);
}
await stage.prepareTools(icons.keys());
stage.icons(icons);

/** Only what the player owns. */
function layTray(): void {
  toolButtons.clear();
  for (const t of TOOLS) {
    if (!career.profile.tools.includes(t.id)) continue;
    const { name, upgraded } = labelOf(t, career.profile.upgrades);
    const button = document.createElement('button');
    button.type = 'button';
    button.classList.toggle('upgraded', upgraded);
    button.append(icons.get(t.id)!, name);
    button.addEventListener('click', () => selectTool(t.id));
    toolButtons.set(t.id, button);
  }
  $('tools').replaceChildren(...toolButtons.values());
}

function selectTool(id: ToolId): void {
  release();
  tool = toolById(id);
  stage.setTool(id);
  setCameraTool(null);
  for (const [key, button] of toolButtons) button.setAttribute('aria-pressed', String(key === id));
  // Scrolls only the tray, never the page.
  const tray = $('tools');
  const button = toolButtons.get(id)!;
  tray.scrollTo({ left: button.offsetLeft - tray.offsetLeft - (tray.clientWidth - button.clientWidth) / 2 });
  updateRinse();
}

// --- Moving the camera -----------------------------------------------------
type CameraTool = 'pan' | 'orbit';
const CAMERA_HINTS: Record<CameraTool, [string, string]> = {
  pan: ['Mover vista.', 'Arrastra para recorrer la cara sin perder el zoom.'],
  orbit: ['Girar vista.', 'Arrastra para ver la cara desde otro ángulo.'],
};
/** What is said when something lost turns up. */
const BELONGINGS = {
  comb: '¡Una peineta de plata! La daba por perdida desde 1702.',
  monocle: '¡Fuera monóculo! Debajo había más cara.',
  duck: '¡Un patito de goma! Se lo tragó un martes y no quiso decir nada.',
  bell: '¡Un cencerro! Por eso las ovejas lo seguían a todas partes.',
};
/** What some tools are for when there is something to open. */
const HIDEOUT_HINTS: Record<string, Partial<Record<ToolId, string>>> = {
  triz: {
    gauze: 'Limpia ojos y boca. Con la boca de la mejilla sujeta, frota el sebo de dentro hasta despegarlo.',
    fingers: 'Aprietan granos, forúnculos y puntos negros. También abren la boca de la mejilla, si se deja.',
    clamp: 'Muerde un labio de la boca de la mejilla antes que ella a ti: así se queda abierta.',
    tweezers: 'Agarra un pelo, una piedra o algo tragado, y tira hacia la derecha con tensión pareja.',
  },
  seta: {
    fingers: 'Aprietan granos y puntos negros. Pásalos por los poros con esporas: revientan uno tras otro.',
    tweezers: 'Agarra un hongo y tira hacia la derecha con tensión pareja hasta que salga la raíz.',
  },
  brontes: {
    gauze: 'Limpia ojos y boca. Con el pliegue abierto, frota el sebo de dentro hasta despegarlo.',
    fingers: 'Aprietan granos y puntos negros. También abren los pliegues de la papada y de la frente: arrastra un borde.',
    tweezers: 'Agarra un pelo, una piedra o algo olvidado, y tira hacia la derecha con tensión pareja.',
  },
  zib: {
    gauze: 'Limpia ojos y boca. Con la bolsa abierta, frota el sebo de dentro hasta despegarlo.',
    fingers: 'Aprietan granos y puntos negros. También abren la bolsa: arrastra su borde para mirar dentro.',
    tweezers: 'Agarra una piedra de sebo y tira hacia la derecha con tensión pareja hasta que salga.',
  },
  vlado: {
    gauze: 'Limpia ojos y boca. Con la peluca levantada, frota el sebo de debajo hasta despegarlo.',
    fingers: 'Aprietan granos y puntos negros. También levantan la peluca: arrástrala hacia arriba.',
    clamp: 'Muerde el borde de la peluca y levántala: se queda abierta. Tócala con los dedos para quitarla.',
    tweezers: 'Agarra un pelo, una piedra o algo olvidado, y tira hacia la derecha con tensión pareja.',
  },
};
/** While set, dragging moves the camera instead of using the tool. */
let cameraTool: CameraTool | null = null;
const heldKeys = new Set<string>();

function setCameraTool(next: CameraTool | null): void {
  cameraTool = next;
  $('camera-pan').setAttribute('aria-pressed', String(next === 'pan'));
  $('camera-orbit').setAttribute('aria-pressed', String(next === 'orbit'));
  const label = labelOf(tool, career.profile.upgrades);
  const [name, hint] = next ? CAMERA_HINTS[next] : [`${label.name}.`, HIDEOUT_HINTS[game.character.id]?.[tool.id] ?? label.hint];
  $('tool-name').textContent = name;
  $('tool-hint').textContent = hint;
}

for (const id of ['pan', 'orbit'] as const)
  $(`camera-${id}`).addEventListener('click', () => {
    release();
    setCameraTool(cameraTool === id ? null : id);
  });

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
let shiftHeld = false;
window.addEventListener('keydown', (e) => {
  shiftHeld = e.shiftKey;
  if (inLobby || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  // Space only counts over the face, so it still presses focused buttons elsewhere.
  if (!ARROWS.includes(e.key) && !(e.key === ' ' && cursor)) return;
  e.preventDefault();
  heldKeys.add(e.key);
});
window.addEventListener('keyup', (e) => {
  shiftHeld = e.shiftKey;
  if (heldKeys.delete(e.key)) e.preventDefault();
});
window.addEventListener('blur', () => heldKeys.clear());

function updateKeyboardCamera(dt: number): void {
  const x = Number(heldKeys.has('ArrowLeft')) - Number(heldKeys.has('ArrowRight'));
  const y = Number(heldKeys.has('ArrowUp')) - Number(heldKeys.has('ArrowDown'));
  if (!x && !y) return;
  if (shiftHeld) stage.orbit(x * dt * 260, y * dt * 260);
  else stage.pan(x * dt * 620, y * dt * 620);
}

const rinseButton = $('rinse');
const washable = (id: ToolId): id is 'razor' | 'gauze' => id === 'razor' || id === 'gauze';

function updateRinse(): void {
  rinseButton.hidden = !washable(tool.id);
  if (!washable(tool.id)) return;
  const amount = game.clog[tool.id];
  (rinseButton.firstElementChild as HTMLElement).style.transform = `scaleX(${amount})`;
  (rinseButton.lastElementChild as HTMLElement).textContent = tool.id === 'gauze' ? 'Cambiar gasa' : 'Enjuagar';
  rinseButton.classList.toggle('full', amount >= 1);
  stage.soil(amount);
}

rinseButton.addEventListener('click', () => {
  game.rinse(tool.id);
  if (tool.id === 'razor') {
    stage.rinse();
    sound.rinse();
  } else sound.dab();
  updateRinse();
});

// --- Pointer input ---------------------------------------------------------
const touches = new Map<number, Point>();
let cursor: Point | null = null; // screen space
/** `pinch` is the two-finger gesture; `pan` and `orbit` are single-pointer camera drags. */
let mode: 'idle' | 'paint' | 'grip' | 'pan' | 'orbit' | 'pinch' | 'peel' | 'lip' = 'idle';
let last: Point = { x: 0, y: 0 }; // face space, previous paint position
let lastStamp = 0;
let pressedAt: Point = { x: 0, y: 0 }; // screen space
let grip: Grip | null = null;
let pressure = new Pressure(0);
let byTouch = false;
let gripSeconds = 0;
let gripMessage: { text: string; until: number } | null = null;
let strip: {
  at: Point;
  dry: number;
  peel: number;
  /** Peel already done when the current drag started: letting go does not stick it back. */
  before: number;
  direction: number;
  seconds: number;
  caught: number;
} | null = null;
let problemShown = '';
let clock = 0;

/** A first touch waits a moment, so starting a pinch never triggers a tool by accident. */
let waitingTouch: { start: Point; timer: number } | null = null;
const TOUCH_DELAY_MS = 80;
const TOUCH_SLOP_PX = 8;

function beginWaitingTouch(): void {
  if (!waitingTouch) return;
  const { start: from, timer } = waitingTouch;
  clearTimeout(timer);
  waitingTouch = null;
  press(from);
}

function cancelWaitingTouch(): void {
  if (waitingTouch) clearTimeout(waitingTouch.timer);
  waitingTouch = null;
}

/** Smallest reach on screen, in pixels. A mouse can aim finer than a finger. */
const MIN_GRIP_PIXELS = window.matchMedia('(pointer: coarse)').matches ? 15 : 11;

/** Radius in face units, never too small to hit on screen. */
const reach = () => Math.max(game.radiusOf(tool) * (tool.mode === 'paint' ? stage.brushScale : 1), (tool.mode === 'grip' ? MIN_GRIP_PIXELS : 15) * stage.unitsPerPixel);

const local = (e: PointerEvent | WheelEvent): Point => {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
};

function press(screen: Point): void {
  const fold = pointAtHideout(screen);
  const p = fold && goesInside() ? game.hideout!.toPlane(fold)
    : stage.pick(screen) ?? (fold && game.hideout!.toPlane(fold)); // an open lid can be up in the air
  pressedAt = screen;
  problemShown = '';
  stage.dismissStrip();
  stage.dismissFind();
  if (strip && p && distance(strip.at, p) < 95) {
    if (strip.dry < 1) toast('Espera a que la tira se seque.');
    else {
      mode = 'peel';
      strip.before = strip.peel;
    }
    return;
  }
  if (!p) {
    mode = 'orbit';
    return;
  }
  stage.pointer = p;
  if (fold && (tool.id === 'fingers' || tool.id === 'clamp')) return takeLip(fold);
  if (tool.mode === 'clamp') return toast('La tenaza solo sujeta lo que se puede abrir.');
  if (tool.mode === 'strip') placeStrip(p);
  else if (tool.mode === 'grip' && !popsAt(p)) startGrip(p);
  else {
    mode = 'paint';
    stage.pressed = true;
    last = p;
    lastStamp = performance.now();
    game.beginPaint();
    sound.startTool(tool.id);
    if (tool.id === 'cream') sound.dab();
    // A plain tap counts as a tiny stroke.
    if (!actsOverTime()) paint({ x: p.x, y: p.y + 8 }, 0.05);
    if (!problemShown && diagnoses(tool.id) && !game.nearest(p, reach(), (kind) => tool.kinds.includes(kind))) explainMiss(p);
  }
}

/** Fingers squeeze most things, but run over pores of spores. */
const popsAt = (p: Point) => tool.id === 'fingers' && game.nearest(p, reach(), (kind) => tool.kinds.includes(kind))?.kind === 'spore';

const pointAtHideout = (screen: Point) => (game.hideout ? stage.pickHideout(screen, false, goesInside()) : null);
/** Tools for what is tucked away: they aim at what is in the hideout instead of at what covers it. */
const goesInside = () => tool.id === 'gauze' || tool.id === 'tweezers';

/** Fingers open the hideout for as long as they hold it, or take a clamp off; a clamp stays where it is left. */
function takeLip(p: Point): void {
  const hideout = game.hideout!;
  const clamped = hideout.clampAt(p);
  if (clamped) {
    if (tool.id === 'clamp') return toast('Ese borde ya está sujeto. Quita la tenaza con los dedos.');
    hideout.unclamp(clamped);
    sound.bite();
    return;
  }
  if (!hideout.press(p)) return;
  mode = 'lip';
  hideToast();
}

function letLipGo(): void {
  const hideout = game.hideout!;
  const part = hideout.held;
  if (!hideout.release(tool.id === 'clamp')) return toast('Está muy poco abierto y la tenaza se escurre. Tira un poco más.');
  if (tool.id !== 'clamp' || !part) return;
  stage.bite(part);
  sound.bite();
  navigator.vibrate?.(16);
}

/** The mouth on the cheek has shut. If a tool was in there, it lets go of everything. */
function bitten(): void {
  sound.bite();
  const inside = (grip && isTucked(grip.item)) || (mode === 'paint' && tool.id === 'gauze' && !!cursor && !!pointAtHideout(cursor));
  if (!inside) return;
  release();
  game.slip();
  stage.pain = 1;
  sound.snap();
  navigator.vibrate?.([30, 20, 30]);
  toast('¡Ñam! Te mordió. Sujétala con una tenaza.');
}

function startGrip(p: Point): void {
  const item = game.nearest(p, reach(), (kind) => tool.kinds.includes(kind));
  if (tool.id === 'vacuum') {
    // Keeps sucking while held, so it can slide from pore to pore
    mode = 'grip';
    stage.pressed = true;
    sound.startTool('vacuum');
  }
  if (!item) return explainMiss(p);
  if (!game.canReach(item)) return toast(PROBLEMS.shut);
  grip = new Grip(game, tool, item);
  gripSeconds = 0;
  // A mouse can leave the window while pressed; a finger stops at the edge
  pressure = new Pressure(cursor?.x ?? pressedAt.x, byTouch ? canvas.clientWidth - pressedAt.x : undefined);
  mode = 'grip';
  hideToast(); // the gauge does the talking now, and on short screens they overlap
  // Only from afar. Once zoomed in, the camera belongs to the player.
  if (stage.closeUp) return;
  // Large things need room around them
  if (item.r > 30) stage.focusArea(item, item.r * 5);
  else if (item.kind === 'shroom') stage.focusArea(item, item.r * 13);
  else stage.focus(item);
}

/** Tools that cover wide areas on purpose: pointing out every pimple on their way would only annoy. */
const diagnoses = (id: ToolId) => !['foam', 'razor', 'roller', 'cream'].includes(id);

function placeStrip(p: Point): void {
  if (strip) return toast('Primero despega la tira que ya pusiste.');
  if (!game.stripCatch(p).length) {
    const near = game.nearest(p, tool.radius, (kind, i) => kind === 'blackhead' && isUnderStrip(i, p));
    return near ? tell(near) : toast('Aquí no hay puntos negros que despegar.');
  }
  strip = { at: p, dry: 0, peel: 0, before: 0, direction: 1, seconds: 0, caught: 0 };
  stage.placeStrip(p);
  if (!stage.closeUp) stage.focusArea(p, 240);
}

function tell(item: Item): void {
  const { title, advice } = examine(item);
  toast(`${title}. ${advice}.`);
}

/** Tells the player why nothing is happening here. */
function explainMiss(p: Point): void {
  const other = game.nearest(p, reach(), (kind) => kind !== 'browcore' && kind !== 'hydration');
  if (other) tell(other);
}

const actsOverTime = () => tool.id === 'trimmer' || tool.id === 'fingers';

/** The gauze is going through sebum that it can reach: it sounds greasy and the fold quivers. */
const inGrease = (a: Point, b: Point) =>
  tool.id === 'gauze' && game.items.some((i) => i.kind === 'sebum' && i.hp > 0 && hitDistance(i, a, b) <= reach() && game.canReach(i));

function paint(p: Point, dt: number): void {
  const travel = distance(last, p);
  const result = game.paint(tool, last, p, dt, reach());
  const { problem, touched } = result;
  const greasy = travel > 0.5 && inGrease(last, p);
  // Gauze rubs all the same when it is dirty or too fast
  if (travel > 0.5 && tool.id !== 'fingers' && (!problem || problem === 'grain' || tool.id === 'gauze'))
    sound.glide(greasy ? 'grease' : tool.id, travel / Math.max(dt, 0.004));
  if (!problem || problem === 'grain') stage.stroke(tool.id, last, p, touched, travel);
  if (problem === 'grain' && Math.random() < 0.1) game.hurt(p, 0.4);
  if (problem && problemShown !== problem) {
    problemShown = problem;
    if (problem === 'dry') {
      const item = game.nearest(p, game.radiusOf(tool) * 1.3, (kind) => tool.kinds.includes(kind) && kind !== 'browcore');
      if (item) tell(item);
    } else toast(problem === 'clogged' && tool.id === 'gauze' ? 'La gasa está sucia: cámbiala por una limpia.' : PROBLEMS[problem]);
  }
  if (touched.length || tool.id === 'roller' || tool.id === 'cream') {
    panelDirty = true;
    saveSoon();
  }
  if (washable(tool.id)) updateRinse();
  if (tool.id === 'cream') {
    stage.soil(game.cream);
  }
  if (greasy && touched.length) game.hideout?.nudge(((p.x - last.x) / 250) * 1.6, (-(p.y - last.y) / 250) * 1.6);
  last = p;
}

function release(): void {
  if (mode === 'lip') letLipGo();
  mode = 'idle';
  grip = null;
  gripMessage = null;
  stage.setGrip(null);
  stage.pressed = false;
  sound.stopTool();
  sound.strain(null);
  if (tool.id === 'cream') stage.soil(1);
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  byTouch = e.pointerType === 'touch';
  canvas.setPointerCapture(e.pointerId);
  const p = local(e);
  touches.set(e.pointerId, p);
  cursor = p;
  const camera = touches.size > 1 ? 'pinch'
    : e.button === 1 || (e.button === 2 && e.shiftKey) ? 'orbit'
    : e.button === 2 || heldKeys.has(' ') ? 'pan'
    : cameraTool;
  if (camera) {
    cancelWaitingTouch();
    release();
    mode = camera;
  } else if (e.pointerType === 'touch') {
    waitingTouch = { start: p, timer: window.setTimeout(beginWaitingTouch, TOUCH_DELAY_MS) };
  } else press(p);
});

canvas.addEventListener('pointermove', (e) => {
  const p = local(e);
  const previous = touches.get(e.pointerId);
  if (previous) touches.set(e.pointerId, p);
  cursor = p;

  if (previous && mode === 'pinch') {
    const other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
    if (!other) return;
    // Two fingers: pinch to zoom, drag to move
    stage.pan((p.x - previous.x) / 2, (p.y - previous.y) / 2);
    const middle = stage.pick({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
    stage.zoom(distance(p, other) / Math.max(1, distance(previous, other)), middle ?? undefined);
    return;
  }
  if (previous && mode === 'pan') return stage.pan(p.x - previous.x, p.y - previous.y);
  if (waitingTouch) {
    if (distance(waitingTouch.start, p) < TOUCH_SLOP_PX) return;
    beginWaitingTouch();
  }
  if (previous && mode === 'orbit') stage.orbit(p.x - previous.x, p.y - previous.y);
  if (mode === 'peel' && strip) {
    const dx = p.x - pressedAt.x;
    if (strip.peel === 0 && Math.abs(dx) > 4) strip.direction = Math.sign(dx);
    const before = strip.peel;
    strip.peel = clamp(strip.before + (dx * strip.direction) / 230, strip.peel, 1);
    if (strip.peel > before) sound.glide('strip', 450);
  }
  if (mode === 'lip') {
    const at = stage.pickHideout(p, true);
    if (at) game.hideout!.drag(at);
    if (previous) sound.glide(tool.id, distance(previous, p) * 40);
  }
  if (mode === 'paint') {
    // Coalesced events keep fast strokes continuous.
    const events = e.getCoalescedEvents?.() ?? [];
    const now = performance.now();
    const steps = events.length ? events : [e];
    const dt = Math.max(0.001, (now - lastStamp) / 1000 / steps.length);
    lastStamp = now;
    for (const step of steps) {
      const inside = goesInside() ? pointAtHideout(local(step)) : null;
      const at = inside ? game.hideout!.toPlane(inside) : stage.pick(local(step));
      if (!at) continue;
      stage.pointer = at;
      // Some act over time instead, in update().
      if (tool.id === 'trimmer') last = at;
      else if (tool.id === 'fingers') continue; // the whole stroke counts
      else paint(at, dt);
    }
  }
});

function endPointer(e: PointerEvent): void {
  if (e.type === 'pointerup') beginWaitingTouch(); // quick tap
  else cancelWaitingTouch();
  touches.delete(e.pointerId);
  // After a pinch, the remaining finger must not start working by itself.
  if (mode === 'pinch' && touches.size) return;
  release();
  if (e.pointerType !== 'mouse') cursor = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  if (mode === 'idle') cursor = null;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
      stage.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0024), stage.pick(local(e)) ?? undefined);
  },
  { passive: false },
);
$('zoom-in').addEventListener('click', () => stage.zoom(2));
$('zoom-out').addEventListener('click', () => stage.zoom(1 / 2));
$('zoom-home').addEventListener('click', () => {
  stage.home();
});

// --- Game loop -------------------------------------------------------------
/** Lets go of pores the vacuum has moved away from and latches onto the next one it can take. */
function slideVacuum(): void {
  const p = cursor && stage.pick(cursor);
  if (!p) return;
  if (grip && hitDistance(grip.item, p, p) > reach() * 2) {
    sound.strain(null);
    grip = null;
    stage.setGrip(null);
  }
  if (grip) return;
  const next = game.nearest(p, reach(), (kind) => kind === 'blackhead');
  if (!next) return;
  grip = new Grip(game, tool, next);
  gripSeconds = 0;
}

function updateGrip(dt: number): Gauge | null {
  if (mode === 'grip' && tool.id === 'vacuum') slideVacuum();
  if (!grip || !cursor) return null;
  gripSeconds += dt;
  pressure.move(cursor.x, dt);
  const drag = { x: pressure.reach, y: cursor.y - pressedAt.y };
  // Suction builds up on its own; everything else is pushed or pulled by dragging to the right.
  const force = tool.id === 'vacuum'
    ? suction(gripSeconds)
    : pressure.force;
  const { item } = grip;
  const event = grip.step(force, dt);

  if (event === 'out') {
    navigator.vibrate?.(28);
    if (tool.id === 'vacuum') {
      sound.strain(null);
      grip = null;
      stage.setGrip(null);
    } else release();
    saveSoon();
    return null;
  }
  if (event === 'snapped') {
    sound.snap();
    release();
    toast('El pelo se cortó. Tira más despacio.');
    return null;
  }
  if (event === 'hurt') gripMessage = { text: '¡Muy fuerte!', until: clock + 0.9 };
  if ((event === 'hurt' || event === 'sinking') && item.kind === 'bell') complain(event);
  if (event !== 'sinking') sinking = false;
  sound.strain(event === 'moving' && !isHair(item.kind) ? item : null, grip.progress);
  if (event === 'moving') saveSoon();
  const { phase, waiting } = grip;
  stage.setGrip({ item, tool: tool.id, force, progress: grip.progress, drag, companions: grip.companions });

  const [low, high] = grip.band;
  const pulling = tool.id === 'tweezers';
  let tone: Gauge['tone'] = force < low ? 'low' : force > high ? 'high' : 'good';
  let label = {
    low: tool.id === 'vacuum' ? 'Succionando…' : event === 'sinking' ? '¡Se vuelve a hundir! Tira más →' : pulling ? 'Tira hacia la derecha →' : 'Aprieta hacia la derecha →',
    good: grip.automatic ? 'Aspirando solo…' : pulling ? 'Así, está saliendo' : 'Así, mantén',
    high: tool.id === 'vacuum' ? '¡Suelta!' : '← ¡Afloja!',
  }[tone];
  let band: Gauge['band'] = [low, high];
  if (waiting === 'rest') {
    tone = 'good';
    label = 'Viene otro tramo…';
  } else if (waiting === 'release') {
    // The green part moves to where the hand has to go
    band = [0, LET_GO];
    tone = 'stuck';
    label = '¡Suelta y vuelve a apretar!';
  }
  if (gripMessage && gripMessage.until > clock) label = gripMessage.text;
  return { at: stage.project(item), force, band, progress: grip.progress, parts: phase?.count, label, tone };
}

/** What is said from the chair when something that fights back is handled badly. Said one at a time. */
const COMPLAINTS: Record<'hurt' | 'sinking', string[]> = {
  hurt: [
    '¡MUUU! ¡Que me arrancas la papada!',
    '¡Ay, ay! ¡Con cariño, que ese cencerro era de mi abuela!',
    '¡Oye! ¡Que yo no soy una oveja!',
    '¡Grrr! Más suave, o te como.',
  ],
  sinking: [
    '¡Se me vuelve a meter! ¡Tira, tira!',
    '¡No aflojes ahora, que se hunde!',
    'Uf… lo noto bajando otra vez.',
    '¡Que vuelve para adentro!',
  ],
};
let sinking = false;
let complainedAt = -9;

function complain(why: 'hurt' | 'sinking'): void {
  if (why === 'sinking' && sinking) return;
  if (why === 'sinking') sinking = true;
  if (clock - complainedAt < 1.6) return;
  complainedAt = clock;
  const lines = COMPLAINTS[why];
  toast(`${game.character.name}: «${lines[Math.floor(Math.random() * lines.length)]}»`);
  sound.complain();
}

/** What the player has for the blackheads a strip leaves behind. */
const poreTools = () =>
  joinOptions(TOOLS.filter((t) => t.mode === 'grip' && t.kinds.includes('blackhead') && career.profile.tools.includes(t.id)).map((t) => t.name.toLowerCase()));

function updateStrip(dt: number): void {
  if (!strip) return;
  strip.dry = Math.min(1, strip.dry + dt / STRIP_DRY_SECONDS);
  if (strip.peel > 0 && mode === 'peel') strip.seconds += dt;
  stage.setStrip(strip.dry, strip.peel, strip.direction);

  // Each plug comes out, stuck to the strip, as the peeling edge passes over its pore.
  const { at, peel, direction, seconds } = strip;
  for (const item of game.stripReleases(at, direction, peel)) {
    strip.caught++;
    game.clean(item, 'strip');
    navigator.vibrate?.(10);
    saveSoon();
  }
  if (peel < 1) return;

  const { caught } = strip;
  const left = game.items.filter((i) => i.kind === 'blackhead' && i.hp > 0 && isUnderStrip(i, at)).length;
  strip = null;
  release();
  sound.rip();
  stage.releaseStrip();
  const tooFast = seconds < STRIP_MIN_SECONDS;
  game.endStrip(at, tooFast);
  if (tooFast) {
    toast('¡Ay! Despégala más despacio.');
  } else
    toast(
      (caught === 1 ? 'Salió 1 punto negro pegado.' : `Salieron ${caught} puntos negros pegados.`) +
      (left ? ` ${left === 1 ? 'Quedó 1 muy profundo' : `Quedaron ${left} muy profundos`}: usa ${poreTools()}.` : ''),
    );
  saveSoon();
}

let hovered: { item: Item | null; since: number } = { item: null, since: 0 };

function update(dt: number): void {
  clock += dt;
  updateKeyboardCamera(dt);
  const movingCamera = !!cameraTool || heldKeys.has(' ') || mode === 'pan' || mode === 'orbit' || mode === 'pinch';
  const inside = cursor && !movingCamera && goesInside() ? pointAtHideout(cursor) : null;
  const p = inside ? game.hideout!.toPlane(inside) : cursor && !movingCamera ? stage.pick(cursor) : null;
  if (!grip) stage.pointer = tool.id === 'strip' && (strip || stage.showingStrip) ? null : p;
  if (mode === 'paint' && p && actsOverTime()) {
    if (tool.id === 'trimmer') last = p;
    paint(p, dt);
  }
  updateStrip(dt);
  game.hideout?.update(dt);
  const gauge = updateGrip(dt);
  stage.update(dt);

  overlay.clear();
  if (highlight) {
    const pending = game.items.filter((i) => i.kind === highlight && i.hp > 0);
    const visible = pending.filter((i) => stage.facing(i)).map((i) => stage.project(i)).filter((q) => overlay.contains(q));
    overlay.rings(visible, clock, visible.length > 70 ? 7 : 15);
    // Zoom is kept, so point the way to whatever is out of view.
    if (visible.length < pending.length) overlay.arrows(pending.map((i) => stage.project(i)).filter((q) => !overlay.contains(q)));
  }
  if (gauge) {
    // The second nozzle works a pore away from the hand: shows which one
    if (grip?.tool.id === 'vacuum') overlay.rings(grip.companions.map((i) => stage.project(i)), clock, 11);
    overlay.gauge(gauge);
  }
  else if (cursor && p) {
    if (tool.id === 'strip') {
      if (!strip && !stage.showingStrip) overlay.outline(stage.stripOutline(p));
    } else overlay.cursor(cursor, reach() / stage.unitsPerPixel);
    if (mode === 'idle' && diagnoses(tool.id) && !strip && !stage.showingStrip && !(tool.id === 'strip' && game.stripCatch(p).length)) {
      const near = game.nearest(p, Math.max(5, 9 * stage.unitsPerPixel), (kind) => ['blackhead', 'pimple', 'boil', 'ingrown', 'crust', 'grime', 'spore', 'shroom'].includes(kind));
      // Only after resting on it: with hundreds around, instant tags would flicker nonstop
      if (near !== hovered.item) hovered = { item: near, since: clock };
      if (near && clock - hovered.since > 0.3) overlay.tag({ at: stage.project(near), ...examine(near) });
    }
  }
  canvas.style.cursor = mode === 'orbit' || mode === 'pan' ? 'grabbing' : cursor && !p ? 'grab' : 'none';
}

/** Share of full resolution being rendered. Drops on slow devices so the game stays fluid. */
let quality = 1;
let slowFrames = 0;
let countedFrames = 0;

function adaptQuality(milliseconds: number): void {
  if (document.hidden || milliseconds > 200) return; // a paused tab says nothing about speed
  countedFrames++;
  if (milliseconds > 21) slowFrames++;
  if (countedFrames < 45) return;
  if (slowFrames > 27 && quality > 0.5) {
    quality = Math.max(0.5, quality - 0.15);
    resize();
  }
  countedFrames = slowFrames = 0;
}

let previousFrame = performance.now();
function frame(now: number): void {
  if (!inLobby) adaptQuality(now - previousFrame);
  const dt = Math.min(0.04, Math.max(0.001, (now - previousFrame) / 1000));
  previousFrame = now;
  // The lobby covers everything: no need to keep drawing underneath
  if (canvas.clientWidth && !inLobby) {
    update(dt);
    stage.render();
  }
  if (panelDirty) updatePanel();
  requestAnimationFrame(frame);
}

function resize(): void {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  stage.resize(width, height, ratio * quality);
  overlay.resize(width, height, ratio);
}
new ResizeObserver(resize).observe(canvas);

// --- Visits ----------------------------------------------------------------
const confirmDialog = $<HTMLDialogElement>('confirm');
const finishDialog = $<HTMLDialogElement>('finish');
const badge = createCoinBadge($('wallet'));
const payment = createPayment($('payment'));
/** Who is waiting for the player to confirm dropping the current visit. */
let wanted: ClientId | null = null;
let finishTimer = 0;
/** Everything is clean and paid for, but the result is not on screen yet. */
let finishing = false;

function attach(): void {
  const { name } = game.character;
  $('client').textContent = name;
  $('stage').setAttribute('aria-label', `Cara de ${name}`);
  let celebrated = game.finished;
  game.onClean = (item, usedTool) => {
    stage.cleaned(item, usedTool);
    sound.cleaned(item, usedTool);
    if (item.rare) {
      sound.found(item.rare);
      findCard.show(announce(career, item));
    } else if (!game.finished && game.items.every((i) => i.kind !== item.kind || i.hp <= 0)) sound.goal();
    if (isBelonging(item)) toast(BELONGINGS[item.kind as keyof typeof BELONGINGS]);
    if (item.kind !== 'browcore' && item.kind !== 'hydration' && !isBelonging(item)) jarWidget.update(jarSoFar(career), item.kind);
    panelDirty = true;
    if (!celebrated && game.finished) {
      celebrated = true;
      // Once the stroke that did it is over, which may still hurt the skin
      queueMicrotask(finish);
    }
  };
  if (game.hideout) {
    if ('onBite' in game.hideout) game.hideout.onBite = bitten;
    game.hideout.onUnseal = () => {
      stage.unseal();
      sound.unsealed();
      navigator.vibrate?.(20);
    };
    game.hideout.onOverstretch = () => {
      mode = 'idle';
      game.hurt(game.hideout!.sore);
      toast('¡Ay! No tires tanto.');
    };
  }
  game.onPhase = (item, phase) => {
    const { count } = phaseOf(item)!;
    sound.phase(item.rare!, phase + 1, count);
    navigator.vibrate?.(16);
    // Not in the middle of the stroke: what is being cleaned is still halfway
    queueMicrotask(saveNow);
  };
  game.onCombo = (combo) => {
    comboMeter.update(combo);
    sound.combo(combo);
  };
  game.onHurt = (at) => {
    stage.hurt(at);
    sound.hurt();
    navigator.vibrate?.([18, 30, 18]);
    panelDirty = true;
    saveSoon();
  };
  panelDirty = true;
}

/** Drops whatever was half done with the hands: a grip, a strip, a highlight. */
function letGo(): void {
  cancelWaitingTouch();
  release();
  if (strip) game.endStrip(strip.at, false); // what it already took out still counts
  strip = null;
  highlight = null;
  heldKeys.clear();
  touches.clear();
  cursor = null;
  stage.pointer = null;
  findCard.clear();
}

/** Sits down with the current visit, new or already started. */
function enterGame(): void {
  letGo();
  decorated(); // another tab may have changed it
  stage.load(game);
  attach();
  listGoals();
  layTray();
  // Something that is of use from the start
  const first = GOALS.map(({ kind }) => game.items.find((i) => i.kind === kind && i.hp > 0)).find((i) => !!i);
  selectTool(first ? examine(first).tool : career.profile.tools[0]);
  badge.set(career.profile.coins);
  jarWidget.update(jarSoFar(career));
  comboMeter.update(game.combo, true);
  sound.combo(game.combo, true);
  resize();
  updatePanel();
  countedFrames = slowFrames = 0;
  // Drawn before the lobby opens, so the previous face never flashes by
  stage.update(0.001);
  stage.render();
  inLobby = false;
  app.inert = false;
  hub.hide();
}

function openLobby(): void {
  letGo();
  saveNow();
  inLobby = true;
  app.inert = true;
  hub.show(lobbyView());
  void warmUp();
}

function beginVisit(id: ClientId): void {
  stopFinishing();
  syncProfile(career);
  if (!canServe(career.profile, clientById(id))) return refreshLobby();
  game = career.game = startVisit(career.profile, id);
  stage.home(true);
  enterGame();
  saveNow();
}

function closeVisit(): void {
  stopFinishing();
  clearTimeout(saveTimer);
  saveTimer = 0;
  endVisit(career);
}

let modelling = false;
/** Sculpted clients that can be drawn without making the page wait. */
const warm = new Set<ClientId>();
serve = (id) => {
  const character = characterOf(clientById(id));
  if (character.sculpture && !(sculptureOf(character) && warm.has(id))) {
    if (modelling) return;
    modelling = true;
    toast('Se está acomodando en la silla…');
    void prepareSculpture(character)
      .then(async () => {
        if (inLobby) await stage.prepare(sampleOf(clientById(id)));
        warm.add(id);
        modelling = false;
        if (inLobby) serve(id);
      })
      .then(() => {}, () => toast('Este dispositivo no puede mostrar a este cliente.'))
      .finally(() => (modelling = false));
    return;
  }
  const { game: current } = career;
  if (!current) return beginVisit(id);
  const client = clientOf(current);
  if (client.id === id) return enterGame();
  if (!current.started) return beginVisit(id);
  wanted = id;
  const { done, total } = current.tally();
  const next = clientById(id);
  $('confirm-title').textContent = `¿Dejar a ${client.name} a medias?`;
  $('confirm-text').textContent =
    `Llevas ${done} de ${total} impurezas limpias. Si atiendes a ${next.name}, ese avance se pierde y ${client.name} no te paga.`;
  $('confirm-stay').textContent = `Seguir con ${client.name}`;
  $('confirm-leave').textContent = `Atender a ${next.name}`;
  confirmDialog.returnValue = '';
  confirmDialog.showModal();
};

confirmDialog.addEventListener('close', () => {
  const id = wanted;
  wanted = null;
  if (confirmDialog.returnValue === 'leave' && id) beginVisit(id);
  else if (confirmDialog.returnValue === 'stay') enterGame();
  else void warmUp(); // may have been interrupted
});

/** Everything is clean. The visit is paid right here, before any celebration: closing the page changes nothing. */
function finish(): void {
  saveNow();
  collect(career);
  finishing = true;
  // A special find that comes out last has its moment first
  if (!stage.showingFind) celebrate();
}
stage.onFindGone = () => {
  if (finishing && !finishTimer && !stage.showingFind) celebrate();
};

function celebrate(): void {
  sound.fanfare();
  stage.home();
  stage.celebrate();
  finishTimer = window.setTimeout(showFinish, 2000);
}

function stopFinishing(): void {
  clearTimeout(finishTimer);
  finishTimer = 0;
  finishing = false;
}

const RESULTS: Record<Stars, string> = { 3: '¡Piel impecable!', 2: '¡Buen trabajo!', 1: 'Cara limpia, piel resentida' };

function showFinish(): void {
  stopFinishing();
  release();
  findCard.clear();
  const receipt = receiptOf(career.profile, game)!;
  const { coins } = career.profile;
  const client = clientOf(game);
  const { total } = game.tally();
  const shaved = game.items.some((i) => i.kind === 'browcore' && i.hp <= 0);
  $('finish-title').textContent = RESULTS[receipt.stars];
  $('finish-text').textContent =
    `Quitaste ${total} impurezas de la cara de ${client.name}` +
    (receipt.damage === 0 ? ' sin irritarla ni una vez.' : receipt.damage === 1 ? ' y la irritaste 1 vez.' : ` y la irritaste ${receipt.damage} veces.`) +
    (shaved ? ' Las cejas ya volverán a crecer.' : '');
  showStars($('finish-stars'), receipt.stars);
  stage.portraits([
    { game: game.untouched(), canvas: $<HTMLCanvasElement>('before') },
    { game, canvas: $<HTMLCanvasElement>('after') },
  ]);
  resize();
  finishDialog.returnValue = '';
  finishDialog.showModal();
  finishDialog.scrollTop = 0;
  badge.set(coins);
  payment.show({ client: { name: client.name, thanks: client.thanks[receipt.stars] }, payment: receipt.payment, stars: receipt.stars, coins });
  // After a reload nothing has been touched yet, and browsers stay silent until then
  if (!inLobby) sound.paid();
}

finishDialog.addEventListener('close', () => {
  const { returnValue } = finishDialog;
  if (returnValue === 'ok' || (inLobby && returnValue !== 'admire')) {
    closeVisit();
    openLobby();
  } else if (inLobby) enterGame();
});

$('lobby').addEventListener('click', () => {
  if (finishing) return showFinish(); // still celebrating
  if (game.finished) closeVisit();
  openLobby();
});

let warming = false;
/**
 * Gets the sculpted clients who have come ready one by one, letting the lobby breathe in between, so that sitting them
 * down takes no wait. Their pictures do not depend on it: those are images that come with the game.
 */
async function warmUp(): Promise<void> {
  if (warming) return;
  warming = true;
  for (const client of CLIENTS) {
    const character = characterOf(client);
    if (!character.sculpture || warm.has(client.id) || !hasArrived(career.profile, client)) continue;
    await new Promise((resolve) => setTimeout(resolve, 60));
    if (!(await prepareSculpture(character).then(() => true, () => false))) continue;
    if (!inLobby || document.querySelector('dialog[open]')) break;
    await stage.prepare(sampleOf(client));
    warm.add(client.id);
  }
  warming = false;
}

saveButton.addEventListener('click', () => {
  saveNow();
  toast(saveButton.textContent === 'Guardado' ? 'Guardado en este navegador.' : 'Tu navegador no permite guardar.');
});

// Tools burst like a bubble, every other button knocks like a keycap. With a mouse on the way down; touch may only start audio on release.
const knockButton = (target: EventTarget | null) => {
  const button = target instanceof Element && target.closest('button');
  if (!button) return;
  if (button.closest('.hub-nav, .hub-line, .hub-groups')) return sound.turn();
  const keys = [...toolButtons.values()];
  const index = keys.indexOf(button as HTMLButtonElement);
  if (index < 0) sound.key();
  else sound.pick(index / (keys.length - 1));
};
let mouseKnocked = false;
document.addEventListener('pointerdown', (e) => {
  mouseKnocked = e.pointerType === 'mouse' && e.button === 0;
  if (mouseKnocked) knockButton(e.target);
});
document.addEventListener('click', (e) => {
  if (!mouseKnocked) knockButton(e.target);
  mouseKnocked = false;
});

document.addEventListener('hub:bought', () => sound.bought());

const soundButton = $('sound');
function setSound(on: boolean): void {
  sound.enabled = on;
  if (!on) {
    sound.stopTool();
    sound.strain(null);
  }
  soundButton.setAttribute('aria-pressed', String(on));
}
function toggleSound(): void {
  setSound(!sound.enabled);
  saveSound(sound.enabled);
  refreshLobby();
}
soundButton.addEventListener('click', toggleSound);

// Mobile browsers may kill the page without warning once it is hidden.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  release();
  if (saveTimer) saveNow();
});
window.addEventListener('pagehide', () => {
  if (saveTimer) saveNow();
});

setSound(loadSound());
resize();
refreshLobby(); // the shop has its icons now
if (career.game?.finished) showFinish(); // closed before seeing the result
else {
  if (requested) serve(requested);
  void warmUp();
}
requestAnimationFrame(frame);

/**
 * Only while developing: draws the picture of every client with the game itself and downloads them, to be put in
 * public/portraits whenever a face changes. They never show holes: they come before anyone could ask not to see them.
 */
async function downloadPortraits(): Promise<void> {
  const wasSoft = stage.softHoles;
  for (const client of CLIENTS) {
    await prepareSculpture(characterOf(client)).catch(() => {});
    stage.softHoles = true;
    await stage.prepare(sampleOf(client));
    const face = Object.assign(document.createElement('canvas'), { width: 340, height: 408 });
    stage.portraits([{ game: sampleOf(client), canvas: face }], { keepFace: false, plain: true });
    stage.softHoles = wasSoft;
    const link = Object.assign(document.createElement('a'), { href: face.toDataURL('image/webp', 0.86), download: `${client.id}.webp` });
    link.click();
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

if (import.meta.env.DEV) Object.assign(window, { popina: { downloadPortraits, game: () => game, career, stage, anchor, selectTool, diagnose, grip: () => grip, depthOf, lumpSpot: (id: number) => { const r = canvas.getBoundingClientRect(); const p = stage.project(game.items[id]); return { x: p.x + r.left, y: p.y + r.top }; }, isHair } });
