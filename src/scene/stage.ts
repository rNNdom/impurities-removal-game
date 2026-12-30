import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Character } from '../character';
import type { DecorId, Placed } from '../contracts';
import { isDeep, isHair, type Game } from '../game';
import { clamp, lerp } from '../geometry';
import { isBelonging } from '../hideout';
import { Lid } from '../lid';
import { Pouch, Pouches } from '../pouch';
import { closeUpYaw, halfWidth, headNormal, headZ, isEyeItem, itemNormal, itemPosition, ORIGIN, pickFace, surfaceNormal, surfaceZ, toWorld, UNIT } from '../head';
import { reducedMotion } from '../motion';
import { phaseOf } from '../rares';
import { STRIP, stripHalfWidth } from '../strip';
import { toolById } from '../tools';
import { isPimple, type Item, type Point, type Rare, type ToolId } from '../types';
import { Batch } from './batch';
import { createClogGeometry, createClogMaterial } from './clog';
import { createBust, createEar, createEye, createHeadGeometry, createLocks, createSculptedEye, createTowel, type Eye } from './body';
import { createChair, createDecor, createSample } from './decor';
import { timed } from '../timing';
import { SkinLayers } from './layers';
import { createFind, createTrophy, pullLength, type FindLook, type FindModel, type Trophy } from './finds';
import { Growths } from './growths';
import type { HideoutScene } from './hideout-view';
import { LidView } from './lid-view';
import { FoldsView, PouchView } from './pouch-view';
import { clearFolds } from './sculpt/fold';
import { sculptureOf, type Sculpture } from './sculpt';
import { createFoldingShadow, createSculptMaterial, createSkinMaterial, dressSkin, TOOL_DENTS, type SkinUniforms } from './skin';
import { extrusionShape, hairShape, noise, Strand } from './strand';
import { createFinger, createIcon, createTool, type ToolModel } from './tool-models';

const FOV = 30;
/** Plane units visible vertically (and horizontally on narrow screens). */
const FULL_VIEW = { w: 820, h: 1110, x: 500, y: 552 };
const CLOSE_VIEW = 135;
const NEAREST_VIEW = 55;

export interface GripPose {
  item: Item;
  tool: ToolId;
  force: number;
  progress: number;
  /** Drag direction on screen, Y down. */
  drag: Point;
  /** Neighbours coming out with the target. */
  companions: Item[];
}

interface Find {
  item: Item;
  model: FindModel;
  base: THREE.Vector3;
  normal: THREE.Vector3;
  rotation: THREE.Quaternion;
  /** As last drawn. */
  hp: number;
  phase: number;
  /** Seconds since it was let go. */
  loose: number;
}

interface ShownFind {
  item: Item;
  trophy: Trophy;
  halo: THREE.Sprite;
  from: THREE.Vector3;
  age: number;
  /** Less movement was asked for: it just appears, holds still and goes. */
  still: boolean;
}

type PorePart = 'rim' | 'hole' | 'cap' | 'head' | 'dot';

interface Lesion {
  item: Item;
  base: THREE.Vector3;
  normal: THREE.Vector3;
  rotation: THREE.Quaternion;
  /** Slots in the shared batches. */
  parts: Partial<Record<PorePart, number>>;
  /** Skin vertices it raises, with the falloff at each one. */
  bump: { vertex: number; falloff: number; slope: THREE.Vector3 }[];
  bumpHeight: number;
  /** How wide the bump is, in world units. */
  reach: number;
  /** Blackheads sitting on the slope of this bump, with the share of its height they get. */
  riders: { id: number; share: number }[];
  /** How far the bumps around it raise this one. */
  raised: number;
  strand: Strand | null;
  /** Seconds since it was cleaned, or -1. */
  closing: number;
}

interface PoreStrip {
  group: THREE.Group;
  sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  /** Extracted plugs, each glued by its dark head at (u, v) of the sheet. */
  plugs: { strand: Strand; u: number; v: number; length: number }[];
  at: Point;
  peel: number;
  direction: number;
  /** Seconds being shown to the player after coming off, or -1 while on the skin. */
  shown: number;
}

interface Debris {
  object: THREE.Object3D;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  gravity: number;
  age: number;
  life: number;
  dispose: () => void;
}

interface Puff {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  from: number;
  to: number;
  opacity: number;
}

interface Spring {
  target: number;
  value: number;
  velocity: number;
}

const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
/** Size of the plug inside a pore, in world units. */
const plugSize = (item: Item) => {
  const radius = item.r * UNIT * 0.9;
  return { radius, length: (isDeep(item) ? 0.72 : 0.42) * ((item.r * UNIT) / 0.05) };
};
const STRIP_SHOW_SECONDS = 2.4;
const STRIP_TURN_SECONDS = 0.45;
const FIND_SHOW_SECONDS = 2.3;
const random = (min: number, max: number) => min + Math.random() * (max - min);
const Y = new THREE.Vector3(0, 1, 0);
/** Leftovers of food: how many bits, of what shape, how big for their item and in which colours. */
const FOOD: { bits: [number, number]; shape: [number, number, number]; size: number; colors: string[] }[] = [
  { bits: [3, 5], shape: [1, 0.85, 0.7], size: 0.75, colors: ['#d8a65a', '#c08a40', '#e6c07a'] }, // crumbs
  { bits: [2, 4], shape: [1.9, 0.62, 0.6], size: 0.7, colors: ['#f2ecd6', '#e8dfc2'] }, // rice
  { bits: [2, 3], shape: [1.2, 0.9, 0.14], size: 0.9, colors: ['#4e8a2c', '#3c7022'] }, // herbs
  { bits: [1, 2], shape: [1.1, 0.8, 0.35], size: 1, colors: ['#c2432b', '#a8331f'] }, // tomato
  { bits: [3, 6], shape: [1.3, 0.75, 0.5], size: 0.45, colors: ['#3a2a1a', '#4c3824'] }, // seeds
];
/** How much bigger nasty pimples are drawn than they are. */
const NASTY_SIZE = 1.35;

/** Dome of pus on top of a pimple, facing +Z. Nasty ones bulge taller and rounder. */
function pimpleHead(nasty: boolean): THREE.BufferGeometry {
  const [radius, rows, height] = nasty ? [0.72, 12, 0.62] : [0.56, 6, 0.34];
  return new THREE.SphereGeometry(radius, nasty ? 28 : 20, rows, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, height);
}

/** What sits on top of the dome: a dot, or a ragged scab. */
function scab(nasty: boolean): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(nasty ? 0.17 : 0.1, 14);
  if (!nasty) return g;
  const p = g.getAttribute('position');
  for (let i = 1; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i));
    const s = 0.75 + 0.35 * Math.abs(Math.sin(a * 3.5 + 1));
    p.setXY(i, p.getX(i) * s, p.getY(i) * s);
  }
  return g;
}

const GRIP_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(['tweezers', 'fingers', 'extractor', 'vacuum']);

export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
  private readonly head = new THREE.Group();
  readonly layers = new SkinLayers();
  private readonly skin = createSkinMaterial(this.layers);
  private readonly uniforms: SkinUniforms = this.skin.uniforms;
  /** The same skin for faces that are sculptures. */
  private readonly foldingSkin = createSkinMaterial(this.layers, this.uniforms);
  private readonly foldingShadow = createFoldingShadow(this.uniforms);
  private hideout: HideoutScene | null = null;
  private growths: Growths | null = null;
  /** Shows blisters instead of holes. Takes effect on the next load. */
  softHoles = false;
  /** The part of a wig that opens. */
  private wig: THREE.Mesh | null = null;
  /** Who is sitting in front: everything below, up to `game`, belongs to this character. */
  private character: Character | null = null;
  private body: THREE.Object3D[] = [];
  /** Of pimples and plugs, for those who are not quite human. */
  private goo: [THREE.Color, THREE.Color] | undefined;
  private decor: THREE.Group = createDecor({});
  private eyes: Eye[] = [];
  private faceMesh!: THREE.Mesh;
  /** Things already out of the scene, freed after the next frame so their shaders can be reused by whatever replaced them. */
  private retired: (() => void)[] = [];
  private readonly key: THREE.DirectionalLight;
  private game!: Game;

  private lesions = new Map<number, Lesion>();
  private pores: Record<PorePart, Batch> | null = null;
  private eyeBatches: Batch[] = [];
  private eyeSlots = new Map<number, { batch: Batch; index: number; position: THREE.Vector3; rotation: THREE.Quaternion; scale: THREE.Vector3 }[]>();
  private bumps!: THREE.BufferAttribute;
  /** Face vertices grouped in 20-unit cells, to find the ones under a lesion. */
  private readonly vertexCells = new Map<number, number[]>();
  private bumpsReset = true;
  private irritationStale = false;
  private hair: THREE.InstancedMesh | null = null;
  private hairSlots = new Map<number, { index: number; matrix: THREE.Matrix4 }[]>();
  private marks: (Point & { radius: number; life: number; age: number })[] = [];
  private debris: Debris[] = [];
  private puffs: Puff[] = [];
  private springs: Spring[] = Array.from({ length: TOOL_DENTS }, () => ({ target: 0, value: 0, velocity: 0 }));
  private readonly puffTexture = createPuffTexture();
  private readonly sparkTexture = createSparkTexture();
  private readonly dropGeometry = new THREE.SphereGeometry(1, 10, 8);
  private readonly shardGeometry = new THREE.TetrahedronGeometry(1);

  private readonly tools = new Map<ToolId, ToolModel>();
  private readonly fingers = [createFinger(), createFinger()];
  private toolId: ToolId = 'brush';
  /** Where the tool hovers on the face, if anywhere. */
  pointer: Point | null = null;
  pressed = false;
  private gripPose: GripPose | null = null;
  /** Points of the tweezers while they pull a find. */
  private gripTip: THREE.Vector3 | null = null;
  private heldHair: { strand: Strand; item: Item } | null = null;
  private readonly toolPosition = new THREE.Vector3(0, 0, 6);
  private readonly toolRotation = new THREE.Quaternion();

  private strip: PoreStrip | null = null;

  private finds = new Map<number, Find>();
  /** On show, with any others waiting for their turn. */
  private shown: ShownFind | null = null;
  private waiting: Item[] = [];
  /** One is no longer on show. */
  onFindGone: () => void = () => {};

  private width = 1;
  private height = 1;
  private readonly view = { x: FULL_VIEW.x, y: FULL_VIEW.y, z: 100, size: 1200, yaw: 0, pitch: 0 };
  private readonly goal = { ...this.view };
  private framed = false;
  /** Follows the hand tightly while the player drags the view. */
  private dragging = 0;
  private time = 0;
  pain = 0;
  private kick = 0;

  constructor(private readonly canvas: HTMLCanvasElement, game: Game) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.lightRoom();
    // Everything else is uploaded again by itself, but this was drawn by the graphics card and is gone with what it had
    canvas.addEventListener('webglcontextrestored', () => this.lightRoom());
    this.scene.environmentIntensity = 0.3;
    this.scene.background = new THREE.Color('#a4c9bc');

    const key = new THREE.DirectionalLight('#fff0dd', 2.9);
    key.position.set(-6.5, 7, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 32 });
    this.key = key;
    key.shadow.radius = 4;
    const fill = new THREE.DirectionalLight('#cfe9ff', 0.4);
    fill.position.set(8, 1, 7);
    const rim = new THREE.DirectionalLight('#ffd9c0', 1.3);
    rim.position.set(6, 5, -5);
    this.scene.add(key, key.target, fill, rim, this.decor);

    this.scene.add(this.head);
    for (const f of this.fingers) {
      f.visible = false;
      this.head.add(f);
    }
    this.load(game);
  }

  private lightRoom(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  // --- Compiling beforehand --------------------------------------------------
  //
  // A material is compiled the first time it is drawn, with the page waiting for it. On Windows that adds up to
  // many seconds. So whatever is about to be drawn is compiled first, in the background, and kept for good.

  /** How many things are being compiled. Drawing the scene meanwhile would wait for them. */
  preparing = 0;
  private readonly kept = new WeakSet<object>();
  private keptCount = 0;

  /** One more user than there are, and three.js never throws a program away: the next client needs the same ones. */
  private keepPrograms(): void {
    const programs = this.renderer.info.programs ?? [];
    if (programs.length === this.keptCount) return;
    for (const program of programs) {
      if (this.kept.has(program)) continue;
      this.kept.add(program);
      program.usedTimes++;
    }
    this.keptCount = programs.length;
  }

  private async compiled(...what: [content: THREE.Object3D, scene: THREE.Scene][]): Promise<void> {
    this.preparing++;
    const ready = timed('  materiales');
    try {
      const asked = timed('  pedir materiales');
      for (const [content, scene] of what) this.renderer.compile(content, this.camera, scene);
      asked();
      this.keepPrograms();
      // Past this it is drawn anyway, waiting for whatever is left
      const until = performance.now() + 15_000;
      const pending = () => (this.renderer.info.programs as unknown as { isReady: () => boolean }[]).some((p) => !p.isReady());
      while (!this.lost && performance.now() < until && pending()) await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      this.preparing--;
      ready();
    }
  }

  /** Puts this game in front and gets everything ready to draw it. */
  prepare(game: Game): Promise<void> {
    const loaded = timed(`  colocar a ${game.character.name}`);
    this.load(game);
    loaded();
    return this.compiled([this.scene, this.scene]);
  }

  /** The tools, on their own and in use, and whoever is sitting. */
  async prepareTools(ids: Iterable<ToolId>): Promise<void> {
    const tools = new THREE.Group();
    for (const id of ids) tools.add(createIcon(id).root);
    await this.compiled([this.scene, this.scene], [tools, this.scene], [tools, this.studio()]);
    // Their materials are shared with the tools in use
    tools.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }

  /** Everything the place can be decorated with. */
  async prepareDecor(ids: DecorId[]): Promise<void> {
    const samples = new THREE.Group();
    for (const id of ids) samples.add(createSample(id));
    const chair = createChair();
    await this.compiled([samples, this.scene], [chair, this.scene], [samples, this.studio()]);
    disposeTree(samples);
    disposeTree(chair);
  }

  /** The system took the graphics card away, usually for being too busy. Whatever is drawn meanwhile comes out empty. */
  get context() {
    return this.renderer.getContext();
  }
  get lost(): boolean {
    return this.renderer.getContext().isContextLost();
  }

  // --- Building a face -----------------------------------------------------

  private buildBody(c: Character): void {
    for (const part of this.body) {
      part.removeFromParent();
      this.retired.push(() => disposeTree(part, this.skin.material, this.foldingSkin.material));
    }
    this.character = c;
    const painted = dressSkin(this.skin, c);
    if (painted) this.retired.push(() => painted.dispose());

    const sculpture = sculptureOf(c);
    const { goo } = c.palette;
    this.goo = goo && [new THREE.Color(goo.deep), new THREE.Color(goo.pale)];
    if (sculpture) return this.placeSculpture(c, sculpture);

    const geometry = createHeadGeometry(c);
    this.bumps = geometry.getAttribute('aBump') as THREE.BufferAttribute;
    this.indexVertices(geometry);
    this.faceMesh = new THREE.Mesh(geometry, this.skin.material);
    this.faceMesh.receiveShadow = true;
    // A coarse, slightly smaller twin casts the shadow: a quarter of the resolution looks the same
    const caster = new THREE.Mesh(createHeadGeometry(c, 0.25), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    caster.castShadow = true;
    caster.scale.setScalar(0.992);
    this.eyes = c.eyes.map((_, i) => createEye(c, i));
    const head = [caster, this.faceMesh, ...(c.towelStyle ? [createTowel(c, c.towelStyle)] : []), ...(c.locks.length ? [createLocks(c)] : []), ...c.ears.map((_, i) => createEar(c, i)), ...this.eyes.map((e) => e.root)];
    const bust = createBust(c);
    this.head.add(...head);
    this.scene.add(bust);
    this.body = [...head, bust];
  }

  private createHideout({ hideout, items, character }: Game): HideoutScene | null {
    const sculpture = sculptureOf(character);
    if (!sculpture) return null;
    const metal = createSculptMaterial();
    const own = Object.fromEntries((['comb', 'monocle', 'bell', 'duck'] as const).flatMap((kind) => {
      const piece = sculpture.pieces[kind];
      if (!piece) return [];
      const mesh = new THREE.Mesh(piece.geometry, metal);
      mesh.position.copy(piece.at);
      return [[kind, mesh]];
    }));
    if (hideout instanceof Pouches) return new FoldsView(hideout, items, this.faceMesh, own);
    if (hideout instanceof Pouch) return new PouchView(hideout, items, this.faceMesh, own);
    if (!(hideout instanceof Lid) || !this.wig) return null;
    const view = new LidView(hideout, items, this.faceMesh, this.wig, own);
    view.onSnap = (at) => {
      for (let k = 0; k < 4; k++) this.drop(at, view.outwards(), random(0.02, 0.05), '#e2b740');
    };
    return view;
  }

  private placeSculpture(c: Character, { skin, rest, pieces }: Sculpture): void {
    skin.setAttribute('aBump', new THREE.BufferAttribute(new Float32Array(skin.getAttribute('position').count * 4), 4));
    this.bumps = skin.getAttribute('aBump') as THREE.BufferAttribute;
    this.indexVertices(skin);
    this.faceMesh = new THREE.Mesh(skin, this.foldingSkin.material);
    this.faceMesh.customDepthMaterial = this.foldingShadow;
    this.eyes = c.eyes.map((_, i) => createSculptedEye(c, i));
    const matte = createSculptMaterial();
    this.wig = pieces.lid ? new THREE.Mesh(pieces.lid.geometry, matte) : null;
    const others = [...rest.map((geometry) => new THREE.Mesh(geometry, matte)), ...(this.wig ? [this.wig] : [])];
    for (const mesh of [this.faceMesh, ...others]) mesh.castShadow = mesh.receiveShadow = true;
    this.body = [this.faceMesh, ...others, ...this.eyes.map((e) => e.root)];
    this.head.add(...this.body);
  }

  private retireBatch(batch: Batch): void {
    batch.mesh.removeFromParent();
    this.retired.push(() => batch.dispose());
  }

  /** Shows another game, with whoever it belongs to. */
  load(game: Game): void {
    for (const l of this.lesions.values()) this.removeLesion(l);
    this.lesions.clear();
    for (const d of this.debris) d.dispose();
    for (const p of this.puffs) this.dropPuff(p);
    this.debris = [];
    this.puffs = [];
    this.marks = [];
    this.removeStrip();
    this.setGrip(null);
    for (const f of this.finds.values()) f.model.dispose();
    this.finds.clear();
    this.removeShown();
    this.waiting = [];
    this.uniforms.uDentHeight.value.fill(0);
    // From here on, everything is built for the new one
    this.game = game;
    if (game.character !== this.character) this.buildBody(game.character);
    this.hideout?.dispose();
    this.hideout = this.createHideout(game);
    if (this.hideout) this.head.add(this.hideout.root);
    this.growths?.dispose();
    this.growths = game.items.some((i) => i.kind === 'spore' || i.kind === 'shroom') ? new Growths(game.character, game.items, this.softHoles) : null;
    if (this.growths) this.head.add(this.growths.root);
    this.followFold();
    this.bumps.array.fill(0);
    this.bumps.clearUpdateRanges();
    this.bumps.needsUpdate = true;
    this.bumpsReset = true;
    this.springs.forEach((s) => Object.assign(s, { target: 0, value: 0, velocity: 0 }));

    this.buildPores();
    this.buildEyes();
    this.buildHair();
    for (const item of game.items) if (item.rare && item.hp > 0 && !this.lesions.has(item.id)) this.createFind(item);
    this.paintLayers();
  }

  private paintLayers(): void {
    const { layers, game } = this;
    layers.clear();
    for (const i of game.items) {
      if (i.kind === 'hydration') {
        if (i.hp > 0) layers.splat('dry', i, 46, 0.8 * i.hp);
        else layers.splat('moisture', i, 52, 0.6);
      }
      if (i.hp <= 0) continue;
      if (i.kind === 'dust') {
        layers.splat('dust', i, i.r * 1.25, 0.75 * i.hp, 0.3);
        for (let k = 0; k < 4; k++) layers.splat('dust', this.scatter(i, k, i.r), i.r * 0.6, 0.35 * i.hp, 0.2);
      }
      if ((i.kind === 'beard' || i.kind === 'mustache') && i.prep >= 1) layers.splat('foam', i, 26, 0.8, 0.5);
    }
    this.paintIrritation();
  }

  private scatter(i: Item, k: number, reach: number): Point {
    const a = noise(i.seed, k + 20) * Math.PI * 2;
    const d = reach * (0.6 + noise(i.seed, k + 40) * 0.4);
    return { x: i.x + Math.cos(a) * d, y: i.y + Math.sin(a) * d };
  }

  private paintIrritation(): void {
    const { layers, game } = this;
    this.irritationStale = false;
    layers.clear('irritation');
    for (const i of game.items)
      if (i.hp > 0 && (isPimple(i.kind) || i.kind === 'ingrown'))
        layers.splat('irritation', i, i.r * (i.rare ? 2 : i.kind === 'boil' ? 1.9 : this.nasty(i) ? 3.6 : 2.5), this.nasty(i) ? 1 : 0.75, 0.3);
    for (const s of game.sores) layers.splat('irritation', s, 22, s.level, 0.25);
    for (const m of this.marks) layers.splat('irritation', m, m.radius, 0.6 * (1 - m.age / m.life), 0.2);
  }

  // --- Pores and lesions ---------------------------------------------------

  private indexVertices(geometry: THREE.BufferGeometry): void {
    this.vertexCells.clear();
    const face = geometry.getAttribute('aFace');
    const front = geometry.getAttribute('aFront');
    for (let i = 0; i < face.count; i++) {
      if (!front.getX(i)) continue;
      const cell = Math.floor(face.getX(i) / 20) * 1000 + Math.floor(face.getY(i) / 20);
      const list = this.vertexCells.get(cell);
      if (list) list.push(i);
      else this.vertexCells.set(cell, [i]);
    }
  }

  private buildPores(): void {
    if (this.pores) for (const batch of Object.values(this.pores)) this.retireBatch(batch);
    const { items } = this.game;
    const count = (kind: Item['kind']) => items.filter((i) => i.kind === kind && i.hp > 0).length;
    const [blackheads, pimples] = [count('blackhead'), count('pimple') + count('boil')];
    const { head } = this;
    const nasty = !!this.game.character.nastyPimples;
    // Ripe ones stand taller, glisten and turn yellower; their dot is a dark scab
    const pus = nasty ? this.goo ? this.goo[0].clone().lerp(new THREE.Color('#c2c636'), 0.6) : new THREE.Color('#d8ae2c') : (this.goo?.[1] ?? '#f2d894');
    // Unit-sized parts facing +Z, scaled to each pore
    this.pores = {
      rim: new Batch(head, new THREE.TorusGeometry(0.98, 0.17, 5, 18).scale(1, 1, 0.4), new THREE.MeshStandardMaterial({ color: this.game.character.palette.pore, roughness: 0.55 }), blackheads),
      hole: new Batch(head, new THREE.CircleGeometry(0.98, 18).translate(0, 0, 0.1), new THREE.MeshStandardMaterial({ color: '#4a2416', roughness: 0.9 }), blackheads),
      cap: new Batch(head, createClogGeometry(), createClogMaterial(this.uniforms.uNoise.value), blackheads),
      head: new Batch(head, pimpleHead(nasty), new THREE.MeshPhysicalMaterial({ color: pus, roughness: nasty ? 0.16 : 0.3, clearcoat: nasty ? 1 : 0.8 }), pimples),
      dot: new Batch(head, scab(nasty), new THREE.MeshStandardMaterial({ color: nasty ? '#5e3c14' : (this.goo?.[0] ?? '#a8743a'), roughness: nasty ? 0.85 : 0.4 }), pimples),
    };
    // Finds first: the blackheads around them rest on their bump
    for (const item of [...items].sort((a, b) => Number(!!b.rare) - Number(!!a.rare)))
      if (item.hp > 0 && (item.kind === 'blackhead' || isPimple(item.kind) || item.kind === 'ingrown')) this.createLesion(item);
  }

  private createLesion(item: Item): void {
    const c = this.game.character;
    const normal = v3(itemNormal(c, item));
    const lesion: Lesion = {
      item, normal, base: v3(itemPosition(c, item)), rotation: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal),
      parts: {}, bump: [], bumpHeight: 0, reach: item.r * UNIT * 1.25 * (this.nasty(item) ? NASTY_SIZE : 1), riders: [], raised: 0, strand: null, closing: -1,
    };
    const parts: PorePart[] = item.rare ? [] : item.kind === 'blackhead' ? ['rim', 'hole', 'cap'] : isPimple(item.kind) ? ['head', 'dot'] : [];
    // Same speck for all, but turned, stretched and tinted differently on each pore
    const tone = new THREE.Color().setScalar(0.85 + noise(item.seed, 51) * 0.5);
    for (const part of parts) lesion.parts[part] = this.pores![part].add(part === 'cap' ? tone : undefined);
    if (item.kind !== 'blackhead' || item.rare) lesion.bump = this.findBump(lesion.base, item, lesion.reach);
    if (item.kind === 'blackhead')
      for (const other of this.lesions.values()) {
        if (!other.bump.length) continue;
        const share = Math.exp(-other.base.distanceToSquared(lesion.base) / other.reach ** 2);
        if (share < 0.01) continue;
        other.riders.push({ id: item.id, share });
        lesion.raised += share * other.bumpHeight;
      }
    this.lesions.set(item.id, lesion);
    if (item.rare) this.createFind(item, lesion);
    this.poseLesion(lesion, 0);
  }

  /** An ordinary pimple of someone whose pimples are worse than anybody's. */
  private nasty(item: Item): boolean {
    return item.kind === 'pimple' && !item.rare && !!this.game.character.nastyPimples;
  }

  private findBump(base: THREE.Vector3, item: Item, radius: number): Lesion['bump'] {
    const position = this.faceMesh.geometry.getAttribute('position');
    const bump: Lesion['bump'] = [];
    const [column, row] = [Math.floor(item.x / 20), Math.floor(item.y / 20)];
    const cells = item.rare || item.kind === 'boil' ? Math.ceil((radius / UNIT) * 2.5 / 20) : 1;
    for (let x = column - cells; x <= column + cells; x++)
      for (let y = row - cells; y <= row + cells; y++)
        for (const vertex of this.vertexCells.get(x * 1000 + y) ?? []) {
          const d = new THREE.Vector3().fromBufferAttribute(position, vertex).sub(base);
          const falloff = Math.exp(-d.lengthSq() / radius ** 2);
          if (falloff > 0.003) bump.push({ vertex, falloff, slope: d.multiplyScalar((-2 * falloff) / radius ** 2) });
        }
    return bump;
  }

  private setBump(l: Lesion, height: number): void {
    const change = height - l.bumpHeight;
    if (Math.abs(change) < 1e-6 || !l.bump.length) return;
    l.bumpHeight = height;
    const array = this.bumps.array as Float32Array;
    let first = Infinity;
    let last = 0;
    for (const { vertex, falloff, slope } of l.bump) {
      array[vertex * 4] += slope.x * change;
      array[vertex * 4 + 1] += slope.y * change;
      array[vertex * 4 + 2] += slope.z * change;
      array[vertex * 4 + 3] += falloff * change;
      first = Math.min(first, vertex);
      last = Math.max(last, vertex);
    }
    if (!this.bumpsReset) this.bumps.addUpdateRange(first * 4, (last - first + 1) * 4);
    this.bumps.needsUpdate = true;
    for (const { id, share } of l.riders) {
      const rider = this.lesions.get(id);
      if (!rider) continue;
      rider.raised += share * change;
      this.poseLesion(rider, 0);
    }
  }

  private removeLesion(l: Lesion): void {
    l.strand?.dispose();
    this.setBump(l, 0);
    for (const [part, index] of Object.entries(l.parts)) this.pores?.[part as PorePart].set(index, null);
  }

  /** Places every part of a lesion for its current state. `lift` is how far tools raise the skin. */
  private poseLesion(l: Lesion, lift: number): void {
    const find = this.finds.get(l.item.id);
    if (find) {
      const height = find.model.height(phaseOf(l.item)!);
      this.setBump(l, height * (l.closing < 0 ? 1 : Math.max(0, 1 - l.closing * 3)));
      this.poseFind(find, lift, null, l);
      return;
    }
    const { item, normal, base } = l;
    const out = 1 - item.hp;
    const r = item.r * UNIT * (this.nasty(item) ? NASTY_SIZE : 1);
    let height = isPimple(item.kind) ? r * 1.05 * (1 - out * 0.85) : item.kind === 'ingrown' ? r * 0.55 : 0;
    if (l.closing >= 0) height *= Math.max(0, 1 - l.closing * 3);
    this.setBump(l, height);
    const root = base.clone().addScaledVector(normal, lift + height + l.raised);
    const place = (part: PorePart, scale: number, raise = 0) =>
      this.pores![part].set(l.parts[part]!, scale <= 0 ? null : new THREE.Matrix4().compose(
        root.clone().addScaledVector(normal, raise), l.rotation, new THREE.Vector3(scale, scale, scale)));
    const shut = l.closing < 0 ? 1 : Math.max(0, 1 - l.closing / 2.6);

    if (item.kind === 'blackhead') {
      // The pore itself only shows once it opens; until then there is just a smudge on the skin
      const opening = l.closing < 0 ? Math.min(1, out * 8) : shut;
      place('rim', r * opening);
      place('hole', r * opening);
      this.pores!.cap.set(l.parts.cap!, out <= 0 && l.closing < 0 ? new THREE.Matrix4().compose(
        root,
        l.rotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), noise(item.seed, 52) * Math.PI * 2)),
        new THREE.Vector3(r * 1.12, r * (0.86 + noise(item.seed, 53) * 0.26), r)) : null);
      if (out > 0 && l.closing < 0) {
        l.strand ??= this.addStrand(0.32);
        l.strand.update(extrusionShape({
          root: root.clone().addScaledVector(normal, -r * 0.4), normal, ...plugSize(item), seed: item.seed, goo: this.goo, kind: 'plug',
          straight: this.gripPose?.item === item && this.gripPose.tool === 'vacuum',
        }, out));
      }
    } else if (isPimple(item.kind)) {
      place('head', l.closing < 0 ? r * (1 - out) : 0);
      // A nasty one shows its scab from the start, on top of the dome
      const top = this.nasty(item) ? 0.45 : 0.2;
      place('dot', out > 0 || l.closing >= 0 || this.nasty(item) ? r * shut : 0, l.closing < 0 ? r * (top * (1 - out) + 0.03) : r * 0.08);
      if (out > 0 && l.closing < 0) {
        l.strand ??= this.addStrand(0.2);
        l.strand.update(extrusionShape({
          root: root.clone().addScaledVector(normal, -r * 0.15), normal, radius: r * 0.3, seed: item.seed, goo: this.goo, length: r * 5.4, kind: 'pus',
        }, out));
      }
    } else if (l.closing < 0) this.poseIngrown(l, root, r, out);
  }

  private poseIngrown(l: Lesion, root: THREE.Vector3, r: number, out: number): void {
    const { item, normal } = l;
    l.strand ??= this.addStrand(0.45);
    const grip = this.gripPose?.item === item ? this.gripPose : null;
    const side = new THREE.Vector3().crossVectors(normal, Y).normalize().applyAxisAngle(normal, item.angle);
    const across = new THREE.Vector3().crossVectors(normal, side);
    const dark = new THREE.Color('#1c100c');

    if (grip?.tool === 'tweezers' && item.open) {
      // The hair is far longer than it looked: it keeps coming as it is pulled.
      const tip = root.clone().addScaledVector(this.pullDirection(l, grip), r * (lerp(1.8, 9.5, out) + grip.force * 0.9));
      const slack = across.clone().multiplyScalar(r * (1 - grip.force));
      l.strand.update(hairShape(root, tip, slack, r * 0.12, '#1c100c', out > 0.9));
      return;
    }
    // Curled under the skin; once pulled at, the free end stands up.
    const free = Math.min(1, out * 2);
    const visible = 1 + out * 0.8;
    l.strand.update((t, position, color) => {
      const a = 0.4 + t * 4.4 * (1 - free * 0.35);
      const spread = r * (0.55 + free * 0.45 * t) * visible;
      position.copy(root)
        .addScaledVector(side, Math.cos(a) * spread)
        .addScaledVector(across, Math.sin(a) * spread)
        .addScaledVector(normal, r * (0.04 - 0.25 + free * t * 2.2 * visible));
      color.copy(dark).lerp(new THREE.Color('#8a4634'), 0.35 * (1 - free));
      return r * 0.115 * (1 - t * 0.35);
    });
  }

  private addStrand(roughness: number): Strand {
    const strand = new Strand(roughness);
    this.head.add(strand.mesh);
    return strand;
  }

  // --- Special finds -------------------------------------------------------

  private get look(): FindLook {
    const { skin, hair } = this.game.character.palette;
    return { skin, hair, shine: this.scene.environment };
  }

  private createFind(item: Item, lesion?: Lesion): void {
    const c = this.game.character;
    const normal = lesion?.normal ?? v3(itemNormal(c, item));
    const find: Find = {
      item, normal, model: createFind(item, this.look, this.hairDirection(item)),
      base: lesion?.base ?? v3(itemPosition(c, item)),
      rotation: lesion?.rotation ?? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal),
      hp: item.hp, phase: phaseOf(item)!.index, loose: 9,
    };
    const { root } = find.model;
    if (isEyeItem(item)) {
      const { parent, position, rotation } = this.eyeSeat(item, item.x, item.y);
      root.position.copy(position);
      root.quaternion.copy(rotation);
      parent.add(root);
    } else this.head.add(root);
    this.finds.set(item.id, find);
    if (!lesion) this.poseFind(find, 0, null);
  }

  private poseFind(find: Find, lift: number, tip: THREE.Vector3 | null, l?: Lesion): void {
    const { item, model, base, normal, rotation } = find;
    const c = this.game.character;
    const grip = this.gripPose?.item === item ? this.gripPose : null;
    const phase = phaseOf(item)!;
    const gone = item.hp <= 0;
    find.hp = item.hp;
    if (!gone && phase.index > find.phase) this.finishPhase(find);
    find.phase = phase.index;
    const mound = l?.bumpHeight ?? 0;
    model.pose({
      ...phase, normal, rotation, tip: tip ?? (grip && l ? this.gripTip : null), gone,
      open: item.open, opening: 0,
      root: base.clone().addScaledVector(normal, lift + mound + (l?.raised ?? 0)),
      force: grip?.force ?? 0, straight: grip?.tool === 'vacuum',
      shut: !l || l.closing < 0 ? 1 : Math.max(0, 1 - l.closing / 2.6),
      time: this.time, loose: find.loose,
      clear: (p, radius) => {
        const near = l ? (mound + Math.max(0, lift)) * Math.exp(-p.distanceToSquared(base) / l.reach ** 2) : 0;
        p.z = Math.max(p.z, surfaceZ(c, p.x / UNIT + ORIGIN.x, ORIGIN.y - p.y / UNIT) * UNIT + near + radius * 1.5);
      },
    });
  }

  /** What flies off when a stop ends. */
  private scatterBits({ item, base, normal }: Find): void {
    const { id, golden } = item.rare!;
    const r = item.r * UNIT;
    if (id === 'volcano')
      for (let k = 0; k < 14; k++) this.drop(base, normal, r * random(0.05, 0.15), golden ? '#e3b64c' : k % 6 ? '#fbf0cd' : '#c9402f');
    if (id === 'fossil')
      for (let k = 0; k < 9; k++) this.drop(base, normal, r * random(0.1, 0.26), golden ? '#c08a2c' : ['#8b7a60', '#c79a55', '#d9c39a'][k % 3], true);
  }

  private finishPhase(find: Find): void {
    const { item } = find;
    this.scatterBits(find);
    this.kick = 0.7;
    if (isPimple(item.kind)) this.pain = 1;
    this.springs[2].velocity += this.gripPose?.item === item ? 1.4 * this.toolScale : 0;
  }

  /** Takes it from the skin to the front of the camera. */
  private revealFind(find: Find): void {
    const { item } = find;
    if (!this.lesions.has(item.id)) {
      find.model.dispose();
      this.finds.delete(item.id);
    }
    this.scatterBits(find);
    this.waiting.push(item);
    this.showNext();
  }

  /** A strip in front of the camera goes first. */
  private showNext(): void {
    if (this.shown || this.strip) return;
    const item = this.waiting.shift();
    if (!item) return;
    const trophy = createTrophy(item.rare!, this.look, item.seed);
    const { id, golden } = item.rare!;
    // Dark hair stands out over light, everything else over shade
    const light = (id === 'endless' || id === 'antenna') && !golden;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.puffTexture, color: light ? '#fff3e0' : '#2a1410', transparent: true, opacity: 0, depthWrite: false,
    }));
    this.head.add(halo, trophy.root);
    this.shown = { item, trophy, halo, from: v3(itemPosition(this.game.character, item)), age: 0, still: reducedMotion() };
    this.placeShown();
  }

  private placeShown(): void {
    const { shown } = this;
    if (!shown) return;
    const { trophy: { root, animate }, halo, from, still } = shown;
    // Settled in place, at an angle that suits every one of them
    const age = still ? 0.6 : shown.age;
    const { position, quaternion } = this.camera;
    const { x, y, z, size } = this.view;
    const t = clamp(age / 0.55, 0, 1);
    // Overshoots a little before settling
    const show = 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
    const center = v3(toWorld(x, y, z)).lerp(position, 0.3);
    const full = size * UNIT * 0.7 * 0.23 * Math.min(1, this.width / this.height / 0.8);
    root.position.lerpVectors(from, center, show);
    root.position.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion), still ? 0 : Math.sin(age * 2.6) * full * 0.05 * show);
    root.scale.setScalar(lerp(Math.min(full, shown.item.r * UNIT * 0.8), full, show));
    // The fossil is flat: it sways instead of turning its back
    const turn = shown.item.rare!.id === 'fossil' ? 0.75 * Math.sin(age * 2.4 - 0.9) : age * 2.3 - 1.1;
    root.quaternion.copy(quaternion).multiply(new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.22 + 0.12 * Math.sin(age * 1.9), turn + (1 - t) * 5, 0.1 * Math.sin(age * 1.4))));
    animate(still ? 9 : age); // its own swaying is long over by then
    halo.position.copy(root.position).addScaledVector(center.clone().sub(position).normalize(), full * 1.3);
    halo.scale.setScalar(full * 4.4 * show);
    halo.material.opacity = 0.6 * t;
  }

  private updateShown(dt: number): void {
    this.showNext();
    const { shown } = this;
    if (!shown) return;
    const before = shown.age;
    shown.age += dt;
    this.placeShown();
    if (shown.still) {
      if (shown.age > FIND_SHOW_SECONDS) this.dismissFind();
      return;
    }
    if (before < 0.4 && shown.age >= 0.4) this.glitter(shown, shown.item.rare!.golden ? 26 : 12);
    else if (shown.item.rare!.golden && Math.floor(before * 7) !== Math.floor(shown.age * 7)) this.glitter(shown, 1);
    if (shown.age > FIND_SHOW_SECONDS) this.dismissFind();
  }

  private glitter({ trophy: { root }, item }: ShownFind, count: number): void {
    const s = root.scale.x;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = s * random(0.7, 1.5);
      const at = new THREE.Vector3(Math.cos(a) * d, Math.sin(a) * d, s * 0.6).applyQuaternion(this.camera.quaternion);
      this.puff(root.position.clone().add(at), at.clone().multiplyScalar(0.25), {
        color: item.rare!.golden ? '#ffc94a' : '#ffffff', from: 0.03 * s, to: random(0.22, 0.5) * s, life: 0.75, opacity: 1, spark: true, delay: count > 1 ? random(0, 0.35) : 0,
      });
    }
  }

  /** A find is being held up for the player, or about to be. It goes away by itself. */
  get showingFind(): boolean {
    return !!this.shown || (!this.strip && !!this.waiting.length);
  }

  /** Lets go of the find on show. */
  dismissFind(): void {
    const { shown } = this;
    if (!shown) return;
    this.shown = null;
    const { trophy, halo, still } = shown;
    const s = trophy.root.scale.x;
    halo.removeFromParent();
    halo.material.dispose();
    if (still) trophy.dispose();
    else this.debris.push({
      object: trophy.root, velocity: new THREE.Vector3(1.6, 3, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(s), spin: new THREE.Vector3(1, 4, -2),
      gravity: 26 * s, age: 0, life: 0.8, dispose: trophy.dispose,
    });
    this.onFindGone();
  }

  private removeShown(): void {
    if (!this.shown) return;
    this.shown.trophy.dispose();
    this.shown.halo.removeFromParent();
    this.shown.halo.material.dispose();
    this.shown = null;
  }

  // --- Eyes ----------------------------------------------------------------

  /** The closest one. */
  private eyeOf(p: Point): number {
    const away = this.game.character.eyes.map((e) => Math.hypot(p.x - e.x, p.y - e.y));
    return away.indexOf(Math.min(...away));
  }

  /** Where something on the eye area goes: on a lid, in its own space, or straight on the face. */
  private eyeSeat(item: Item, x: number, y: number, turn = 0): { parent: THREE.Object3D; position: THREE.Vector3; rotation: THREE.Quaternion } {
    const c = this.game.character;
    const index = this.eyeOf(item);
    const eye = this.eyes[index];
    const position = v3(toWorld(x, y, surfaceZ(c, x, y)));
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(surfaceNormal(c, x, y)));
    rotation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), turn));
    if (surfaceZ(c, x, y) <= headZ(c, x, y) + 0.5) return { parent: this.head, position, rotation };
    // From head space to the lid's own space, as if it were at its open angle
    const upper = y < c.eyes[index].y;
    const open = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), upper ? -c.eyelids.openUpper : c.eyelids.openLower).invert();
    position.sub(eye.root.position).applyQuaternion(open);
    rotation.premultiply(open);
    return { parent: upper ? eye.upper : eye.lower, position, rotation };
  }

  /**
   * Small lumps of dirt: crusts and grime are fixed to the lid they sit on, so they move when the eye blinks, and
   * leftovers of food sit on the lips.
   */
  private buildEyes(): void {
    for (const batch of this.eyeBatches) this.retireBatch(batch);
    this.eyeBatches = [];
    this.eyeSlots.clear();
    const items = this.game.items.filter((i) => (isEyeItem(i) || i.kind === 'food') && !i.rare);
    const batches = new Map<THREE.Object3D, Batch>();
    const batchFor = (parent: THREE.Object3D) => {
      let batch = batches.get(parent);
      if (!batch) {
        const lump = new THREE.SphereGeometry(1, 11, 8);
        const p = lump.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
          const s = 0.92 + 0.12 * Math.sin(x * 2.4 + y * 1.7) + 0.09 * Math.sin(y * 3.1 + x);
          p.setXYZ(i, x * s, y * s, z * s);
        }
        lump.computeVertexNormals();
        batch = new Batch(parent, lump, new THREE.MeshPhysicalMaterial({ roughness: 0.6, clearcoat: 0.3 }), items.length * 8);
        batches.set(parent, batch);
        this.eyeBatches.push(batch);
      }
      return batch;
    };

    for (const item of items) {
      if (item.kind === 'food') {
        this.eyeSlots.set(item.id, this.foodSlots(item, batchFor(this.head)));
        this.poseEyeItem(item);
        continue;
      }
      const crust = item.kind === 'crust';
      const slots: NonNullable<ReturnType<typeof this.eyeSlots.get>> = [];
      for (let k = 0; k < (crust ? 4 : 8); k++) {
        const a = noise(item.seed, k) * Math.PI * 2;
        const d = k === 0 ? 0 : item.r * (crust ? 0.9 : 1) * (0.4 + noise(item.seed, k + 9) * 0.7);
        const [x, y] = [item.x + Math.cos(a) * d, item.y + Math.sin(a) * d * (crust ? 0.5 : 1)];
        const { parent, position, rotation } = this.eyeSeat(item, x, y, a);
        const size = item.r * UNIT * (crust ? (k ? 0.3 + noise(item.seed, k + 20) * 0.35 : 0.75) : 0.16 + noise(item.seed, k + 20) * 0.3);
        const color = new THREE.Color(crust ? '#e0b868' : '#4a382a').offsetHSL(0, 0, (noise(item.seed, k + 30) - 0.5) * 0.14);
        const batch = batchFor(parent);
        slots.push({ batch, index: batch.add(color), position, rotation, scale: new THREE.Vector3(size * 1.2, size, size * (crust ? 0.65 : 0.12)) });
      }
      this.eyeSlots.set(item.id, slots);
      this.poseEyeItem(item);
    }
  }

  /** A few bits of one meal or another: crumbs, rice, herbs, a seed, a bit of tomato. */
  private foodSlots(item: Item, batch: Batch): NonNullable<ReturnType<typeof this.eyeSlots.get>> {
    const c = this.game.character;
    const kind = FOOD[Math.floor(noise(item.seed, 70) * FOOD.length)];
    const count = kind.bits[0] + Math.floor(noise(item.seed, 71) * (kind.bits[1] - kind.bits[0] + 1));
    return Array.from({ length: count }, (_, k) => {
      const a = noise(item.seed, k + 72) * Math.PI * 2;
      const d = k === 0 ? 0 : item.r * (0.5 + noise(item.seed, k + 80) * 0.6);
      const [x, y] = [item.x + Math.cos(a) * d, item.y + Math.sin(a) * d];
      const normal = v3(surfaceNormal(c, x, y));
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a + noise(item.seed, k + 88) * 2));
      const size = item.r * UNIT * kind.size * (k ? 0.55 + noise(item.seed, k + 96) * 0.4 : 1);
      const [sx, sy, sz] = kind.shape;
      const position = v3(toWorld(x, y, surfaceZ(c, x, y))).addScaledVector(normal, size * sz * 0.6);
      const color = new THREE.Color(kind.colors[k % kind.colors.length]).offsetHSL(0, 0, (noise(item.seed, k + 104) - 0.5) * 0.12);
      return { batch, index: batch.add(color), position, rotation, scale: new THREE.Vector3(size * sx, size * sy, size * sz) };
    });
  }

  private poseEyeItem(item: Item): void {
    const size = item.hp <= 0 ? 0 : 0.35 + 0.65 * item.hp;
    for (const s of this.eyeSlots.get(item.id) ?? [])
      s.batch.set(s.index, size ? new THREE.Matrix4().compose(s.position, s.rotation, s.scale.clone().multiplyScalar(size)) : null);
  }

  // --- Hair ----------------------------------------------------------------

  private buildHair(): void {
    const { hair } = this;
    if (hair) {
      hair.removeFromParent();
      this.retired.push(() => {
        hair.dispose();
        disposeTree(hair);
      });
    }
    this.hairSlots.clear();
    const c = this.game.character;
    const strands: Partial<Record<Item['kind'], number>> = { beard: 7, mustache: 5, browcore: 5, brow: 1, nose: c.wildStrands, ear: c.wildStrands };
    const items = this.game.items.filter((i) => isHair(i.kind) && !i.rare);
    const count = items.reduce((sum, i) => sum + strands[i.kind]!, 0);

    const geometry = new THREE.CylinderGeometry(0.22, 1, 1, 4, 4, true).translate(0, 0.5, 0);
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + p.getY(i) ** 2 * 6);
    geometry.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.42 }), count);
    mesh.castShadow = true;
    mesh.frustumCulled = false;

    const color = new THREE.Color();
    let index = 0;
    for (const item of items) {
      const slots: { index: number; matrix: THREE.Matrix4 }[] = [];
      const n = strands[item.kind]!;
      const spread = n === 1 ? 0 : item.kind === 'browcore' ? c.browHair.spread : item.kind === 'nose' || item.kind === 'ear' ? 7 : 17;
      for (let k = 0; k < n; k++) {
        const at = { ...item, x: item.x + (noise(item.seed, k) - 0.5) * spread, y: item.y + (noise(item.seed, k + 9) - 0.5) * spread };
        const root = v3(itemPosition(c, at));
        const direction = this.hairDirection(at, item.angle + (noise(item.seed, k + 17) - 0.5) * 0.7);
        const q = new THREE.Quaternion().setFromUnitVectors(Y, direction);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, noise(item.seed, k + 23) * 6.28));
        const length = item.r * UNIT * (0.75 + noise(item.seed, k + 31) * 0.5) * (n > 1 ? 1.15 : 1);
        const thickness = n > 1 ? 0.0095 : 0.011;
        const matrix = new THREE.Matrix4().compose(root, q, new THREE.Vector3(thickness, length, thickness));
        color.set(c.palette.hair).offsetHSL(0, 0, (noise(item.seed, k + 41) - 0.35) * 0.07);
        mesh.setColorAt(index, color);
        slots.push({ index: index++, matrix });
      }
      this.hairSlots.set(item.id, slots);
    }
    this.hair = mesh;
    this.head.add(mesh);
    for (const item of items) this.showHair(item, item.hp > 0);
  }

  private hairDirection(item: Item, angle = item.angle): THREE.Vector3 {
    const normal = v3(itemNormal(this.game.character, item));
    const along = new THREE.Vector3(Math.cos(angle), -Math.sin(angle), 0);
    along.addScaledVector(normal, -along.dot(normal)).normalize();
    const lift = { nose: 0.25, ear: 0.7, browcore: 0.35, brow: 0.6 }[item.kind as string] ?? 0.55;
    return along.addScaledVector(normal, lift).normalize();
  }

  private showHair(item: Item, visible: boolean): void {
    for (const slot of this.hairSlots.get(item.id) ?? [])
      this.hair!.setMatrixAt(slot.index, visible ? slot.matrix : new THREE.Matrix4().makeScale(0, 0, 0));
    this.hair!.instanceMatrix.needsUpdate = true;
  }

  // --- Reacting to the game ------------------------------------------------

  /** Refreshes an item whose preparation changed. */
  refresh(item: Item): void {
    const lesion = this.lesions.get(item.id);
    const find = this.finds.get(item.id);
    if (lesion) this.poseLesion(lesion, 0);
    else if (find) this.poseFind(find, 0, null);
    if (isEyeItem(item) || item.kind === 'food') this.poseEyeItem(item);
  }

  cleaned(item: Item, tool: ToolId): void {
    const c = this.game.character;
    const normal = v3(itemNormal(c, item));
    const at = v3(itemPosition(c, item));
    const lesion = this.lesions.get(item.id);
    const find = this.finds.get(item.id);

    if (isHair(item.kind) && !find) {
      this.showHair(item, false);
      if (this.heldHair?.item === item) {
        this.throwStrand(this.heldHair.strand, at, normal, tool);
        this.heldHair = null;
      } else for (let k = 0; k < (item.kind === 'beard' ? 2 : 1); k++) this.throwHair(item, at, normal);
    }
    if (lesion) {
      if (tool === 'strip') {
        lesion.strand?.dispose();
        this.stickToStrip(item);
        this.uniforms.uDents.value[2].set(at.x, at.y, at.z, 0.08);
      } else if (lesion.strand) this.throwStrand(lesion.strand, at, normal, tool);
      lesion.strand = null;
      lesion.closing = 0;
      this.marks.push({ x: item.x, y: item.y, radius: item.kind === 'blackhead' ? item.r * 3 + 4 : item.r * (find ? 2.2 : 2.8), age: 0, life: item.kind === 'blackhead' ? 6 : 12 });
      if (isPimple(item.kind)) {
        this.pain = 1;
        const { palette } = this.game.character;
        for (let k = 0; k < 12; k++) this.drop(at, normal, item.r * UNIT * random(0.09, 0.26), item.rare?.golden ? '#e3b64c' : k % 5 ? (palette.goo?.pale ?? '#fbf0cd') : (palette.blood ?? '#c9402f'));
      }
      if (item.kind === 'ingrown') this.pain = 0.8;
      this.kick = 1;
      // Skin springs back once whatever was holding it is gone.
      this.springs[2].velocity += tool === 'strip' ? 0.2 : 2.6 * this.toolScale;
    }
    if (isEyeItem(item)) {
      this.poseEyeItem(item);
      const color = item.kind === 'crust' ? '#dcb95c' : '#4d3b2b';
      for (let k = 0; k < 3; k++) this.drop(at, normal, item.r * UNIT * random(0.1, 0.25), color);
      if (!this.game.items.some((i) => isEyeItem(i) && i.hp > 0 && Math.abs(i.x - item.x) < 140)) this.sparkle(at, normal, 6);
    }
    const burst = item.kind === 'spore' && this.growths?.burst(item);
    if (burst) {
      const goo = this.softHoles ? '#e9dcb8' : (c.palette.goo?.deep ?? '#a884cf');
      this.puff(burst.at.clone().addScaledVector(burst.normal, 0.08), burst.normal.clone().multiplyScalar(0.7), { color: goo, from: 0.06, to: 0.42, life: 0.7, opacity: 0.55 });
      for (let k = 0; k < 4; k++) this.drop(burst.at, burst.normal, item.r * UNIT * random(0.1, 0.24), goo);
      this.kick = Math.max(this.kick, 0.25);
    }
    const uprooted = item.kind === 'shroom' && this.growths?.take(item);
    if (uprooted) {
      const { x, y } = item;
      this.head.add(uprooted);
      for (let k = 0; k < 8; k++) this.drop(at, normal, item.r * UNIT * random(0.05, 0.14), k % 2 ? '#8a6a3e' : '#e4d5ae', true);
      this.debris.push({
        object: uprooted, velocity: normal.clone().multiplyScalar(2.6).add(new THREE.Vector3(random(-0.5, 0.5), 2.4, 1)),
        spin: new THREE.Vector3(random(-4, 4), random(-3, 3), random(-4, 4)), gravity: 7, age: 0, life: 1.4,
        dispose: () => { uprooted.removeFromParent(); uprooted.geometry.dispose(); },
      });
      this.marks.push({ x, y, radius: item.r * 1.3, age: 0, life: 14 });
      this.irritationStale = true;
      this.pain = 0.7;
      this.kick = 1;
      this.springs[2].velocity += 2.4 * this.toolScale;
    }
    if ((item.kind === 'stone' || isBelonging(item)) && this.hideout) {
      const mesh = this.hideout.take(item);
      const crumbs = isBelonging(item) ? ['#e2b740', '#c99a2e'] : ['#eadfb9', '#cdbb86'];
      const size = Math.min(item.r, 14) * UNIT;
      if (mesh) {
        this.head.add(mesh);
        for (let k = 0; k < 6; k++) this.drop(mesh.position, this.hideout.outwards(item), size * random(0.08, 0.2), crumbs[k % 2], item.kind === 'stone');
        this.debris.push({
          object: mesh, velocity: this.hideout!.outwards(item).multiplyScalar(2.4).add(new THREE.Vector3(random(-0.4, 0.8), 2.2, 0)),
          spin: new THREE.Vector3(random(-6, 6), random(-6, 6), 3), gravity: 7, age: 0, life: 1.3,
          dispose: () => { mesh.removeFromParent(); mesh.geometry.dispose(); },
        });
      }
      this.hideout.hideout.nudge(0.5, 0.7);
      this.kick = 1;
    }
    if (item.kind === 'sebum' && this.hideout) {
      const from = this.hideout.spot(item)!;
      for (let k = 0; k < 10; k++) this.drop(from, new THREE.Vector3(random(-0.4, 0.4), 0.2, 1), item.r * UNIT * random(0.1, 0.28), k % 3 ? '#e2b740' : '#f3d67a');
      this.kick = 0.7;
    }
    if (item.kind === 'food') {
      this.poseEyeItem(item);
      for (let k = 0; k < 4; k++) this.drop(at, normal, item.r * UNIT * random(0.12, 0.3), FOOD[k % FOOD.length].colors[0], true);
    }
    if (item.kind === 'dust') this.layers.splat('dust', item, item.r * 1.9, -1, 0.75);
    if (item.kind === 'hydration') {
      this.layers.splat('dry', item, 62, -1, 0.6);
      this.layers.splat('moisture', item, 52, 0.5);
    }
    if (item.kind === 'dust' || item.kind === 'hydration') this.sparkle(at, normal, 2);
    if (lesion) this.irritationStale = true;
    if (find) this.revealFind(find);
  }

  hurt(at: Point): void {
    this.pain = 1;
    this.kick = 1;
    this.paintIrritation();
    const c = this.game.character;
    const p = v3(toWorld(at.x, at.y, headZ(c, at.x, at.y)));
    this.puff(p, new THREE.Vector3(0, 0, 0.4), { color: '#ff5a45', from: 0.1 * this.nearness, to: 0.75 * this.nearness, life: 0.4, opacity: 0.5 });
  }

  /** Visual side of a paint stroke. The rules already ran in Game.paint(). */
  stroke(tool: ToolId, a: Point, b: Point, touched: Item[], travel: number): void {
    const { layers } = this;
    const c = this.game.character;
    const s = this.brushScale;
    const near = { x: b.x + random(-24, 24) * s, y: b.y + random(-24, 24) * s };
    const at = v3(toWorld(near.x, near.y, headZ(c, near.x, near.y)));
    const normal = v3(headNormal(c, b.x, b.y));
    switch (tool) {
      case 'foam':
        layers.stroke('foam', a, b, 44 * s, 0.3, 0.4);
        break;
      case 'razor':
        layers.stroke('foam', a, b, 36 * s * this.bladeWidth, -1, 0.7);
        break;
      case 'gauze':
        for (const i of touched) this.refresh(i);
        layers.stroke('dust', a, b, 24 * s, -0.01 * travel, 0.4);
        layers.stroke('foam', a, b, 24 * s, -0.6, 0.5);
        layers.stroke('cream', a, b, 24 * s, -0.4, 0.5);
        break;
      case 'brush':
        layers.stroke('dust', a, b, 56 * s, -0.009 * travel, 0.4);
        if (touched.length)
          this.puff(at, normal.multiplyScalar(0.8).add(new THREE.Vector3(random(-1, 1), random(-0.6, 0.4), 0)), {
            color: '#a4937a', from: 0.1 * s, to: 0.7 * s, life: 0.8, opacity: 0.4,
          });
        break;
      case 'cream':
        if (this.game.cream > 0) layers.stroke('cream', a, b, 40 * s, 0.22, 0.25);
        this.paintIrritation();
        break;
      case 'roller':
        layers.stroke('moisture', a, b, 40 * s, 0.04, 0.3);
        this.paintIrritation();
        break;
    }
  }

  rinse(): void {
    for (let k = 0; k < 22; k++)
      this.drop(this.toolPosition, new THREE.Vector3(random(-0.6, 0.6), random(-0.2, 0.8), 0.5), random(0.02, 0.06) * this.nearness, '#bfeaf2');
  }

  celebrate(): void {
    const c = this.game.character;
    for (let k = 0; k < 34; k++) {
      const p = { x: random(230, 770), y: random(330, 950) };
      this.sparkle(v3(toWorld(p.x, p.y, headZ(c, p.x, p.y) + 20)), new THREE.Vector3(0, 0, 1), 1, random(0, 1.1));
    }
  }

  // --- Loose bits ----------------------------------------------------------

  /** Loose bits fly less far when seen up close, so they stay in view. */
  private get nearness(): number {
    return clamp(this.view.size / 260, 0.25, 1);
  }

  private throwStrand(strand: Strand, at: THREE.Vector3, normal: THREE.Vector3, tool: ToolId): void {
    // Pivot at the pore, so it tumbles around itself.
    const pivot = new THREE.Group();
    pivot.position.copy(at);
    strand.mesh.position.copy(at).negate();
    pivot.add(strand.mesh);
    this.head.add(pivot);
    const sucked = tool === 'vacuum';
    const speed = this.nearness;
    this.debris.push({
      object: pivot,
      velocity: (sucked ? normal.clone().multiplyScalar(5.5) : normal.clone().multiplyScalar(1.5).add(new THREE.Vector3(random(-0.7, 0.7), 1.1, 0))).multiplyScalar(speed),
      spin: sucked ? new THREE.Vector3() : new THREE.Vector3(random(-3, 3), random(-3, 3), random(-4, 4)),
      gravity: sucked ? 0 : 5 * speed, age: 0, life: sucked ? 0.16 : 1.5, dispose: () => { strand.dispose(); pivot.removeFromParent(); },
    });
  }

  private throwHair(item: Item, at: THREE.Vector3, normal: THREE.Vector3): void {
    if (this.debris.length > 160) return;
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(this.hair!.geometry, this.hair!.material as THREE.Material);
    mesh.scale.set(0.011, item.r * UNIT, 0.011);
    const pivot = new THREE.Group();
    pivot.position.copy(at);
    pivot.quaternion.setFromUnitVectors(Y, this.hairDirection(item));
    pivot.add(mesh);
    this.head.add(pivot);
    this.tintHair(mesh);
    this.debris.push({
      object: pivot, velocity: normal.clone().multiplyScalar(random(0.6, 1.8)).add(new THREE.Vector3(random(-1, 1), random(0, 1), 0)),
      spin: new THREE.Vector3(random(-8, 8), random(-8, 8), random(-8, 8)), gravity: 9, age: 0, life: 1.1,
      dispose: () => { pivot.removeFromParent(); mesh.material.dispose(); },
    });
  }

  private tintHair(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>): void {
    mesh.material = new THREE.MeshStandardMaterial({ color: this.game.character.palette.hair, roughness: 0.5 });
  }

  private drop(at: THREE.Vector3, normal: THREE.Vector3, size: number, color: string, shard = false): void {
    if (this.debris.length > 200) return;
    const material = shard
      ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.7, flatShading: true })
      : new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, clearcoat: 1 });
    const mesh = new THREE.Mesh(shard ? this.shardGeometry : this.dropGeometry, material);
    mesh.scale.setScalar(size);
    if (shard) mesh.scale.z *= 0.45;
    mesh.position.copy(at);
    this.head.add(mesh);
    this.debris.push({
      object: mesh, velocity: normal.clone().multiplyScalar(random(0.8, 2.6)).add(new THREE.Vector3(random(-1.1, 1.1), random(-0.3, 1.5), 0)).multiplyScalar(this.nearness),
      spin: shard ? new THREE.Vector3(random(-9, 9), random(-9, 9), 0) : new THREE.Vector3(), gravity: 9 * this.nearness, age: 0, life: 0.9, dispose: () => { mesh.removeFromParent(); material.dispose(); },
    });
  }

  private sparkle(at: THREE.Vector3, normal: THREE.Vector3, count: number, delay = 0): void {
    const m = this.nearness;
    for (let k = 0; k < count; k++)
      this.puff(at.clone().addScaledVector(normal, 0.15 * m).add(new THREE.Vector3(random(-0.3, 0.3), random(-0.3, 0.3), 0).multiplyScalar(m)),
        new THREE.Vector3(0, 0.15 * m, 0), { color: '#ffffff', from: 0.02 * m, to: random(0.25, 0.5) * m, life: 0.7, opacity: 1, spark: true, delay });
  }

  private puff(
    at: THREE.Vector3, velocity: THREE.Vector3,
    o: { color: string; from: number; to: number; life: number; opacity: number; spark?: boolean; delay?: number },
  ): void {
    if (this.puffs.length > 110) this.dropPuff(this.puffs.shift()!);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: o.spark ? this.sparkTexture : this.puffTexture, color: o.color, transparent: true, opacity: 0, depthWrite: false,
      depthTest: !o.spark, blending: o.spark ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    sprite.position.copy(at);
    this.head.add(sprite);
    this.puffs.push({ sprite, velocity: velocity.clone(), age: -(o.delay ?? 0), life: o.life, from: o.from, to: o.to, opacity: o.opacity });
  }

  private dropPuff(p: Puff): void {
    p.sprite.removeFromParent();
    p.sprite.material.dispose();
  }

  // --- Tools ---------------------------------------------------------------

  setTool(id: ToolId): void {
    this.toolId = id;
    if (!this.tools.has(id)) {
      const model = createTool(id);
      this.tools.set(id, model);
      this.head.add(model.root);
    }
  }

  soil(amount: number): void {
    this.tools.get(this.toolId)?.soil?.(amount);
  }

  setGrip(pose: GripPose | null): void {
    const before = this.gripPose;
    this.gripPose = pose;
    if (pose) {
      if (isHair(pose.item.kind) && !pose.item.rare && this.heldHair?.item !== pose.item) {
        this.releaseHair();
        this.heldHair = { strand: this.addStrand(0.45), item: pose.item };
        this.showHair(pose.item, false);
      }
      return;
    }
    this.releaseHair();
    this.springs.forEach((s) => (s.target = 0));
    this.gripTip = null;
    this.hideout?.pull(null);
    this.growths?.pull(null);
    const held = before && this.finds.get(before.item.id);
    if (held) held.loose = 0;
    if (before) for (const item of [before.item, ...before.companions]) this.refresh(item);
  }

  private releaseHair(): void {
    if (!this.heldHair) return;
    this.heldHair.strand.dispose();
    this.showHair(this.heldHair.item, this.heldHair.item.hp > 0);
    this.heldHair = null;
  }

  /** Tangent frame at a face point aligned with the screen: right, up, normal. */
  private frameAt(normal: THREE.Vector3): { right: THREE.Vector3; up: THREE.Vector3 } {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    right.addScaledVector(normal, -right.dot(normal)).normalize();
    return { right, up: new THREE.Vector3().crossVectors(normal, right) };
  }

  private pullDirection(l: { normal: THREE.Vector3 }, grip: GripPose): THREE.Vector3 {
    const { right, up } = this.frameAt(l.normal);
    const length = Math.max(1, Math.hypot(grip.drag.x, grip.drag.y));
    const lean = 0.4 + Math.min(1, length / 50) * 1.1;
    return l.normal.clone()
      .addScaledVector(right, (grip.drag.x / length) * lean)
      .addScaledVector(up, (-grip.drag.y / length) * lean)
      .normalize();
  }

  private orient(target: THREE.Quaternion, direction: THREE.Vector3, right: THREE.Vector3): void {
    const y = direction.clone().normalize();
    const x = right.clone().negate();
    x.addScaledVector(y, -x.dot(y)).normalize();
    target.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
  }

  private updateTool(dt: number): void {
    for (const [id, model] of this.tools) model.root.visible = id === this.toolId && !!(this.pointer || this.gripPose);
    this.fingers.forEach((f) => (f.visible = false));
    const model = this.tools.get(this.toolId);
    if (!model) return;
    const size = this.gripPose || GRIP_TOOLS.has(this.toolId) ? this.toolScale : this.brushScale;
    model.root.scale.setScalar(size);
    model.widen?.(this.bladeWidth);
    if (this.toolId === 'strip') {
      model.root.visible = false; // its exact outline on the skin is drawn by the overlay instead
      return;
    }

    if (this.gripPose) {
      this.updateGrip(model, size, dt);
      return;
    }
    if (this.toolId === 'clamp' && this.hideout?.hideout.free === 0) model.root.visible = false; // all in use
    if (this.hideout?.hideout.held) {
      model.root.visible = false;
      if (this.toolId !== 'fingers') return; // the clamp draws itself on the lip
      for (const [i, { tip, along }] of this.hideout.grip().entries()) {
        const finger = this.fingers[i];
        finger.visible = true;
        finger.scale.setScalar(0.62);
        finger.position.copy(tip);
        this.orient(finger.quaternion, along, new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion));
      }
      return;
    }
    if (!this.pointer) return;
    const c = this.game.character;
    const p = this.pointer;
    // Averaged over the tool's footprint, so it does not jitter over the nose.
    const normal = new THREE.Vector3();
    for (const [dx, dy] of [[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]]) normal.add(v3(surfaceNormal(c, p.x + dx * size, p.y + dy * size)));
    normal.normalize();
    const { right, up } = this.frameAt(normal);
    const id = this.toolId;
    const [n, r, u] = ({
      gauze: [1, 0, -0.05], brush: [0.85, 0.35, -0.5], clamp: [0.9, 0.3, -0.7], razor: [0.62, 0.05, -0.8], foam: [0.7, 0.4, -0.6],
      vacuum: [0.95, 0.15, -0.3], roller: [0.6, 0.1, -0.8], fingers: [0.5, 0, -0.85],
    } as Partial<Record<ToolId, number[]>>)[id] ?? [0.55, 0.5, -0.65];
    const direction = normal.clone().multiplyScalar(n).addScaledVector(right, r).addScaledVector(up, u);
    const gap = id === 'foam' ? 0.4 : this.pressed ? 0 : 0.14;
    const covered = id === 'razor' ? 0.05 * size : 0;
    const target = v3(toWorld(p.x, p.y, surfaceZ(c, p.x, p.y))).addScaledVector(normal, gap * size + covered);
    if (this.hideout && (id === 'gauze' || id === 'tweezers')) {
      const { hideout } = this.hideout;
      const inside = hideout.fromPlane(p);
      if (hideout.isOpen && hideout.over(inside)) target.copy(this.hideout.touch(inside));
    }
    const q = new THREE.Quaternion();
    this.orient(q, direction, right);
    const follow = 1 - Math.exp(-dt * 34);
    if (this.toolPosition.distanceTo(target) > 3) this.toolPosition.copy(target);
    this.toolPosition.lerp(target, follow);
    this.toolRotation.slerp(q, 1 - Math.exp(-dt * 16));
    model.root.position.copy(this.toolPosition);
    model.root.quaternion.copy(this.toolRotation);
    if (this.pressed && id === 'trimmer') model.root.position.x += Math.sin(this.time * 190) * 0.008;
    model.press?.(this.pressed ? 1 : 0);

    if (this.pressed && id === 'foam') {
      const toFace = normal.clone().negate().multiplyScalar(2);
      toFace.add(new THREE.Vector3(random(-0.5, 0.5), random(-0.4, 0.6), 0)).multiplyScalar(size);
      this.puff(this.toolPosition, toFace, { color: '#ffffff', from: 0.05 * size, to: 0.3 * size, life: 0.2, opacity: 0.9 });
    }
    // Broad tools press the skin in slightly.
    const soft = this.pressed && ['razor', 'roller', 'cream'].includes(id);
    this.springs[0].target = soft ? -0.05 * size : 0;
    if (soft) this.uniforms.uDents.value[0].set(target.x, target.y, target.z, 0.4 * size);
  }

  /** 1 is the usual one. */
  private get bladeWidth(): number {
    const razor = toolById('razor');
    return this.game.radiusOf(razor) / razor.radius;
  }

  private get toolScale(): number {
    return clamp(this.view.size / 520, 0.13, 1);
  }

  /** Broad tools get finer when zoomed in, both in looks and in reach. */
  get brushScale(): number {
    return clamp(this.view.size / 500, 0.4, 1);
  }

  private updateGrip(model: ToolModel, size: number, dt: number): void {
    const g = this.gripPose!;
    const c = this.game.character;
    const lesion = this.lesions.get(g.item.id);
    const tucked = this.hideout?.spot(g.item);
    const shroom = this.growths?.stand(g.item);
    const base = lesion?.base ?? tucked ?? shroom?.base ?? v3(itemPosition(c, g.item));
    const normal = tucked ? this.hideout!.outwards(g.item) : shroom ? shroom.axis : lesion?.normal ?? v3(itemNormal(c, g.item));
    const { right, up } = this.frameAt(normal);
    const f = Math.min(1.15, g.force);
    const r = g.item.r * UNIT;
    const find = this.finds.get(g.item.id);
    const dents = this.uniforms.uDents.value;
    const tremble = Math.max(0, f - 0.45) * 0.024 * size;
    const shake = new THREE.Vector3(Math.sin(this.time * 47) * tremble, Math.sin(this.time * 39) * tremble, 0);
    const [left, other, centre] = this.springs;
    centre.target = left.target = other.target = 0;

    const position = base.clone();
    let direction: THREE.Vector3;
    if (g.tool === 'fingers') {
      model.root.visible = false;
      const reach = 0.2 * size + r * 1.15 + (1 - Math.min(1, f)) * 0.22 * size;
      this.fingers.forEach((finger, i) => {
        const side = i ? 1 : -1;
        const tip = base.clone().addScaledVector(right, side * reach).addScaledVector(normal, (0.1 - f * 0.13) * size).add(shake);
        finger.visible = true;
        finger.scale.setScalar(size);
        finger.position.copy(tip);
        const along = normal.clone().multiplyScalar(0.62).addScaledVector(right, side * 0.72).addScaledVector(up, -0.42);
        this.orient(finger.quaternion, along, right);
        dents[i].set(tip.x, tip.y, base.clone().addScaledVector(right, side * reach).z, 0.3 * size);
        this.springs[i].target = -0.2 * f * size;
      });
      centre.target = 0.17 * f * size;
      dents[2].set(base.x, base.y, base.z, 0.17 * size + r);
      direction = normal;
    } else if (g.tool === 'extractor') {
      position.addScaledVector(normal, 0.06 * size + left.value + centre.value * 0.4).add(shake);
      direction = normal.clone().multiplyScalar(0.55).addScaledVector(right, 0.35).addScaledVector(up, -0.7);
      dents[0].set(base.x, base.y, base.z, 0.24 * size + r);
      left.target = -0.2 * f * size;
      dents[2].set(base.x, base.y, base.z, 0.13 * size + r * 0.6);
      centre.target = 0.27 * f * size;
    } else if (g.tool === 'vacuum') {
      position.addScaledVector(normal, 0.02 * size).add(shake);
      direction = normal.clone().addScaledVector(up, -0.28).addScaledVector(right, 0.12);
      dents[2].set(base.x, base.y, base.z, 0.16 * size);
      centre.target = 0.2 * f * size;
    } else if (shroom) {
      // It stretches out of the skin, which holds on to the root until the last moment
      const pull = this.pullDirection({ normal }, g).addScaledVector(normal, 1.4).normalize();
      const by = pull.multiplyScalar(r * (0.25 * f + 2.1 * (1 - g.item.hp) ** 1.3)).add(shake.multiplyScalar(2));
      this.growths!.pull(g.item, by);
      position.add(by).addScaledVector(normal, r * 0.75);
      direction = normal.clone().multiplyScalar(0.35).addScaledVector(right, 0.9).addScaledVector(up, -0.35);
      dents[2].set(base.x, base.y, base.z, r * 1.7);
      centre.target = r * (0.3 * f + 0.5 * (1 - g.item.hp));
      model.press?.(1);
    } else if (tucked) {
      // A stone rocks in its bed, and comes out bit by bit
      const pull = this.pullDirection({ normal }, g);
      const small = Math.min(r, 0.13);
      const by = pull.clone().multiplyScalar(small * (0.18 * f + 1.7 * (1 - g.item.hp) ** 1.4)).add(shake.multiplyScalar(1.6));
      this.hideout!.pull(g.item, by);
      position.add(by).addScaledVector(normal, small * 0.55);
      // What has a handle is taken by it: the crest of the comb, the rim of the monocle
      if (g.item.kind === 'bell') position.addScaledVector(up, 0.3);
      if (g.item.kind === 'comb') position.addScaledVector(up, 0.32);
      if (g.item.kind === 'monocle') position.addScaledVector(up, -r);
      direction = normal.clone().addScaledVector(right, 0.7).addScaledVector(up, -0.7);
      model.press?.(1);
    } else {
      // Tweezers: skin tents around the root while the hair resists
      const pull = this.pullDirection({ normal }, g);
      dents[2].set(base.x, base.y, base.z, 0.2 * size + (g.item.rare?.id === 'antenna' ? 0.04 : r * 0.3));
      centre.target = 0.3 * size * f;
      const length = find ? pullLength(g.item, phaseOf(g.item)!, g.force) : g.item.kind === 'ingrown'
        ? r * (lerp(1.8, 9.5, 1 - g.item.hp) + g.force * 0.9)
        : g.item.r * UNIT * (0.65 + 0.75 * (1 - g.item.hp)) + g.force * 0.06;
      const root = base.clone().addScaledVector(normal, centre.value + (find ? lesion?.bumpHeight ?? 0 : g.item.kind === 'ingrown' ? r * 0.55 : 0));
      position.copy(root).addScaledVector(pull, length).add(shake);
      direction = pull.clone().addScaledVector(right, 0.35).addScaledVector(up, -0.45);
      if (this.heldHair)
        this.heldHair.strand.update(hairShape(root, position, up.clone().multiplyScalar(0.1 * size * (1 - Math.min(1, f))), 0.0115, c.palette.hair, g.item.hp < 0.35));
      model.press?.(1);
      if (find) {
        // So long that it can be pulled right over the nose or the lips
        const skin = surfaceZ(c, position.x / UNIT + ORIGIN.x, ORIGIN.y - position.y / UNIT) * UNIT;
        position.z = Math.max(position.z, skin + 0.12 * size);
        if (g.item.kind === 'nose') direction.z += 1.2; // or they would sink into the upper lip
        this.gripTip = position;
        if (!lesion) this.poseFind(find, centre.value, position);
      }
    }
    if (g.tool !== 'fingers') {
      const q = new THREE.Quaternion();
      this.orient(q, direction, right);
      model.root.position.lerp(position, 1 - Math.exp(-dt * 40));
      model.root.quaternion.slerp(q, 1 - Math.exp(-dt * 20));
      this.toolPosition.copy(model.root.position);
      this.toolRotation.copy(model.root.quaternion);
    }
    if (lesion) this.poseLesion(lesion, centre.value + (g.tool === 'extractor' ? left.value : 0));
    for (const item of g.companions) {
      const neighbour = this.lesions.get(item.id);
      if (neighbour) this.poseLesion(neighbour, centre.value * Math.exp(-neighbour.base.distanceToSquared(base) / dents[2].w ** 2));
    }
    if (g.item.kind !== 'blackhead' || f > 0.8) this.pain = Math.max(this.pain, Math.min(0.75, f * 0.75));
  }

  // --- Pore strip ----------------------------------------------------------

  placeStrip(at: Point): void {
    this.removeStrip();
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, 44, 14),
      new THREE.MeshStandardMaterial({ color: this.game.upgrades.has('strip-deep') ? '#4d5d63' : '#e3eef2', roughness: 0.35, transparent: true, opacity: 0.62, side: THREE.DoubleSide }),
    );
    sheet.castShadow = sheet.receiveShadow = true;
    sheet.frustumCulled = false;
    const group = new THREE.Group();
    group.add(sheet);
    this.head.add(group);
    this.strip = { group, sheet, plugs: [], at, peel: 0, direction: 1, shown: -1 };
    this.shapeStrip();
  }

  setStrip(dry: number, peel: number, direction: number): void {
    const { strip } = this;
    if (!strip || strip.shown >= 0) return;
    Object.assign(strip, { peel, direction });
    strip.sheet.material.opacity = 0.62 + dry * 0.33;
    strip.sheet.material.roughness = 0.35 + dry * 0.6;
    this.shapeStrip();

    // Skin lifts a little along the line where the strip is letting go
    const lifting = this.springs[1];
    lifting.target = peel > 0 && peel < 1 ? 0.03 : 0;
    if (lifting.target) {
      const x = strip.at.x + direction * (peel - 0.5) * STRIP.length;
      const p = toWorld(x, strip.at.y, headZ(this.game.character, x, strip.at.y));
      this.uniforms.uDents.value[1].set(p.x, p.y, p.z, 0.24);
    }
  }

  /** The plug leaves its pore glued to the strip. */
  private stickToStrip(item: Item): void {
    const { strip } = this;
    if (!strip) return;
    const size = plugSize(item);
    const strand = new Strand(0.32);
    strand.update(extrusionShape(
      { root: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1), ...size, seed: item.seed, goo: this.goo, kind: 'plug', straight: true }, 1));
    strip.group.add(strand.mesh);
    strip.plugs.push({
      strand, length: size.length,
      u: (item.x - strip.at.x) / STRIP.length + 0.5,
      v: 0.5 - (item.y - strip.at.y) / (2 * stripHalfWidth(item.x - strip.at.x)),
    });
    this.shapeStrip();
  }

  /** Point of the sheet while it is on the face or being peeled off it. */
  private peeledPoint(strip: PoreStrip, u: number, v: number): THREE.Vector3 {
    const { at, peel, direction } = strip;
    const c = this.game.character;
    const dx = (u - 0.5) * STRIP.length;
    const y = at.y - (v - 0.5) * 2 * stripHalfWidth(dx);
    const along = direction > 0 ? u : 1 - u; // 0 is the end that lifts first
    const behind = Math.max(0, peel - along) * STRIP.length;
    // The peeled part curls up and folds back over the part still stuck.
    const radius = 18;
    const turn = Math.min(Math.PI * 0.72, behind / radius);
    const rest = Math.max(0, behind - turn * radius);
    const front = at.x + dx + direction * behind;
    const edge = Math.max(0, halfWidth(c, y) - 8);
    const x = front + direction * (rest * 0.64 - Math.sin(turn) * radius);
    const lift = radius * (1 - Math.cos(turn)) + rest * 0.77;
    const z = headZ(c, clamp(behind > 0 ? front : x, 500 - edge, 500 + edge), y);
    const point = v3(toWorld(x, y, z + lift));
    // Clear of the skin along its own slope: on the sides of the nose, depth alone is not enough
    return point.addScaledVector(v3(headNormal(c, clamp(behind > 0 ? front : x, 500 - edge, 500 + edge), y)), 0.045);
  }

  /** Point of the sheet when held up in front of the camera, sticky side to the player. */
  private shownPoint(u: number, v: number): THREE.Vector3 {
    const { position, quaternion } = this.camera;
    const { x, y, z, size } = this.view;
    const center = v3(toWorld(x, y, z)).lerp(position, 0.3);
    const scale = clamp(size / 300, 0.3, 2.6) * UNIT;
    const dx = (u - 0.5) * STRIP.length;
    const local = new THREE.Vector3(-dx * scale, (v - 0.5) * 2 * stripHalfWidth(dx) * scale, -((dx / STRIP.length) ** 2) * 50 * scale);
    // Tilted, so the plugs are seen standing on it instead of end-on
    local.applyEuler(new THREE.Euler(-0.75, 0.35 * Math.sin(this.time * 1.6), 0.08));
    return local.applyQuaternion(quaternion).add(center);
  }

  private shapeStrip(): void {
    const { strip } = this;
    if (!strip) return;
    const t = clamp(strip.shown / STRIP_TURN_SECONDS, 0, 1);
    const show = t * t * (3 - 2 * t);
    const point = (u: number, v: number) => {
      const p = this.peeledPoint(strip, u, v);
      return show > 0 ? p.lerp(this.shownPoint(u, v), show) : p;
    };
    const { geometry } = strip.sheet;
    const uv = geometry.getAttribute('uv');
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const p = point(uv.getX(i), uv.getY(i));
      position.setXYZ(i, p.x, p.y, p.z);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();

    const scale = lerp(1, clamp(this.view.size / 300, 0.3, 2.6), show);
    const e = 0.02;
    for (const plug of strip.plugs) {
      const p = point(plug.u, plug.v);
      const alongU = point(plug.u + e, plug.v).sub(point(plug.u - e, plug.v));
      const alongV = point(plug.u, plug.v + e).sub(point(plug.u, plug.v - e));
      const sticky = alongV.cross(alongU).normalize(); // faces the skin until the strip folds over
      const { mesh } = plug.strand;
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sticky.clone().negate());
      mesh.scale.setScalar(scale);
      mesh.position.copy(p).addScaledVector(sticky, (plug.length - 0.015) * scale);
    }
  }

  /** Fully peeled: holds it up for a moment so the player can admire the catch. */
  releaseStrip(): void {
    if (!this.strip) return;
    this.strip.peel = 1;
    this.strip.shown = 0;
    this.strip.sheet.material.opacity = 1;
    this.strip.sheet.material.transparent = false;
    this.strip.sheet.material.needsUpdate = true;
    this.springs[1].target = 0;
    this.kick = 1;
  }

  get showingStrip(): boolean {
    return !!this.strip && this.strip.shown >= 0;
  }

  /** Screen outline of what a strip placed at p would cover. */
  stripOutline(p: Point): Point[] {
    const c = this.game.character;
    const edge = Array.from({ length: 25 }, (_, i) => (i / 24 - 0.5) * STRIP.length);
    const corners = [...edge.map((dx) => ({ dx, side: -1 })), ...edge.reverse().map((dx) => ({ dx, side: 1 }))];
    return corners.map(({ dx, side }) => {
      const [x, y] = [p.x + dx, p.y + side * stripHalfWidth(dx)];
      return this.toScreen(v3(toWorld(x, y, headZ(c, x, y))));
    });
  }

  /** Throws away a strip that is being shown. */
  dismissStrip(): void {
    const { strip } = this;
    if (!strip || strip.shown < 0) return;
    this.strip = null;
    this.debris.push({
      object: strip.group, velocity: new THREE.Vector3(strip.direction * 3, 1, 0.5), spin: new THREE.Vector3(), gravity: 16, age: 0, life: 0.8,
      dispose: () => this.disposeStrip(strip),
    });
  }

  private updateStrip(dt: number): void {
    if (!this.strip || this.strip.shown < 0) return;
    this.strip.shown += dt;
    if (this.strip.shown > STRIP_SHOW_SECONDS) this.dismissStrip();
    else this.shapeStrip();
  }

  private disposeStrip(strip: PoreStrip): void {
    strip.group.removeFromParent();
    strip.sheet.geometry.dispose();
    strip.sheet.material.dispose();
    for (const plug of strip.plugs) plug.strand.dispose();
  }

  private removeStrip(): void {
    if (this.strip) this.disposeStrip(this.strip);
    this.strip = null;
  }

  // --- Camera --------------------------------------------------------------

  resize(width: number, height: number, pixelRatio: number): void {
    const before = this.fullSize;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.framed) {
      this.framed = true;
      this.home(true);
      return;
    }
    // Same framing on the new size: the player's view is never reset behind their back.
    const ratio = this.fullSize / before;
    this.goal.size *= ratio;
    this.view.size *= ratio;
  }

  private get fullSize(): number {
    return Math.max(FULL_VIEW.h, (FULL_VIEW.w * this.height) / this.width);
  }

  get closeUp(): boolean {
    return this.goal.size < this.fullSize * 0.8;
  }

  /** Plane units per screen pixel. */
  get unitsPerPixel(): number {
    return this.view.size / this.height;
  }

  home(instant = false): void {
    Object.assign(this.goal, { x: FULL_VIEW.x, y: FULL_VIEW.y, z: 100, size: this.fullSize, yaw: 0, pitch: 0 });
    if (instant) Object.assign(this.view, this.goal);
  }

  focus(item: Item): void {
    const c = this.game.character;
    const n = itemNormal(c, item);
    const size = Math.max(CLOSE_VIEW, (CLOSE_VIEW * this.height) / this.width);
    const p = itemPosition(c, item);
    Object.assign(this.goal, {
      x: item.x, y: item.y, z: p.z / UNIT, size: Math.min(this.goal.size, size),
      yaw: closeUpYaw(c, item), pitch: clamp(Math.asin(n.y) * 0.55, -0.5, 0.5),
    });
  }

  /** Closer look at an area, seen straight on. */
  focusArea(p: Point, size: number): void {
    const z = headZ(this.game.character, p.x, p.y);
    Object.assign(this.goal, { x: p.x, y: p.y, z, size: Math.max(size, (size * this.height) / this.width), yaw: 0.25, pitch: 0 });
  }

  /** Rotates around whatever is at the centre of the view. */
  orbit(dx: number, dy: number): void {
    this.settle();
    this.dragging = 0.2;
    this.goal.yaw = clamp(this.goal.yaw - dx * 0.006, -1.3, 1.3);
    this.goal.pitch = clamp(this.goal.pitch + dy * 0.005, -0.8, 0.8);
  }

  /** Zooms keeping the given face point (or the centre of the view) in place. */
  zoom(factor: number, at?: Point): void {
    this.settle();
    const size = clamp(this.goal.size / factor, NEAREST_VIEW, this.fullSize);
    const share = 1 - size / this.goal.size;
    this.goal.size = size;
    if (at) {
      this.goal.x += (at.x - this.goal.x) * share;
      this.goal.y += (at.y - this.goal.y) * share;
      this.goal.z += (surfaceZ(this.game.character, at.x, at.y) - this.goal.z) * share;
    }
    this.keepInFrame();
  }

  /** Slides the view over the face by a distance in pixels, keeping zoom and angle. */
  pan(dx: number, dy: number): void {
    const { goal } = this;
    const units = goal.size / this.height;
    const right = -dx * units;
    const up = dy * units;
    const [sinYaw, cosYaw, sinPitch, cosPitch] = [Math.sin(goal.yaw), Math.cos(goal.yaw), Math.sin(goal.pitch), Math.cos(goal.pitch)];
    this.dragging = 0.2;
    goal.x += right * cosYaw - up * sinPitch * sinYaw;
    goal.y -= up * cosPitch;
    goal.z += -right * sinYaw - up * sinPitch * cosYaw;
    this.keepInFrame();
    this.settle();
  }

  /** Moves the target along the line of sight onto the skin. Invisible, but keeps depth right. */
  private settle(): void {
    const { goal } = this;
    const c = this.game.character;
    const sight = new THREE.Vector3(
      -Math.sin(goal.yaw) * Math.cos(goal.pitch), -Math.sin(goal.pitch), -Math.cos(goal.yaw) * Math.cos(goal.pitch));
    const origin = v3(toWorld(goal.x, goal.y, goal.z)).addScaledVector(sight, -12);
    const hit = pickFace(c, origin, sight);
    if (hit) Object.assign(goal, { x: hit.x, y: hit.y, z: surfaceZ(c, hit.x, hit.y) });
  }

  private keepInFrame(): void {
    const slack = Math.max(0.25, 1 - this.goal.size / this.fullSize);
    this.goal.x = clamp(this.goal.x, FULL_VIEW.x - 340 * slack, FULL_VIEW.x + 340 * slack);
    this.goal.y = clamp(this.goal.y, FULL_VIEW.y - 300 * slack, FULL_VIEW.y + 460 * slack);
  }

  /** Face point under a screen position, or null for the background. */
  pick(screen: Point): Point | null {
    const ndc = new THREE.Vector2((screen.x / this.width) * 2 - 1, 1 - (screen.y / this.height) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const inverse = this.head.matrixWorld.clone().invert();
    ray.ray.applyMatrix4(inverse);
    // Tweezers go for the mushroom that is seen, even where there is no face behind it
    const shroom = this.toolId === 'tweezers' && this.growths?.pick(ray.ray);
    if (shroom) return { x: shroom.x, y: shroom.y };
    return pickFace(this.game.character, ray.ray.origin, ray.ray.direction);
  }

  /** Screen position of an item. */
  project(item: Item): Point {
    return this.toScreen(this.hideout?.spot(item) ?? this.capOf(item) ?? v3(itemPosition(this.game.character, item)));
  }

  /** The middle of a mushroom, not its foot. */
  private capOf(item: Item): THREE.Vector3 | null {
    const stand = this.growths?.stand(item);
    return stand ? stand.base.addScaledVector(stand.axis, item.r * UNIT * 1.2) : null;
  }

  private toScreen(point: THREE.Vector3): Point {
    const p = point.applyMatrix4(this.head.matrixWorld).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  /** False for items hidden behind the curve of the head. */
  facing(item: Item): boolean {
    const n = v3(itemNormal(this.game.character, item));
    const p = v3(itemPosition(this.game.character, item));
    return n.dot(this.camera.position.clone().sub(p)) > 0;
  }

  // --- Frame ---------------------------------------------------------------

  update(dt: number): void {
    this.time += dt;
    this.pain = Math.max(0, this.pain - dt * 1.8);
    this.kick = Math.max(0, this.kick - dt * 5);

    this.dragging = Math.max(0, this.dragging - dt);
    const ease = 1 - Math.exp(-dt * (this.dragging > 0 ? 28 : 7));
    for (const k of ['x', 'y', 'z', 'size', 'yaw', 'pitch'] as const) this.view[k] = lerp(this.view[k], this.goal[k], ease);
    this.placeCamera();

    this.updateTool(dt);
    this.updateStrip(dt);
    this.updateShown(dt);
    for (const f of this.finds.values()) {
      f.loose += dt;
      // Some tools wear them down without a grip, and a hair let go keeps swinging for a while
      if (this.gripPose?.item !== f.item && f.item.hp > 0 && (f.hp !== f.item.hp || (f.loose < 1.6 && !this.lesions.has(f.item.id)))) this.refresh(f.item);
    }
    for (let i = 0; i < TOOL_DENTS; i++) {
      const s = this.springs[i];
      // Under-damped on purpose: flesh wobbles when let go.
      s.velocity += ((s.target - s.value) * 520 - s.velocity * 17) * dt;
      s.value += s.velocity * dt;
      this.uniforms.uDentHeight.value[i] = Math.abs(s.value) < 1e-4 ? 0 : s.value;
    }

    for (const [id, l] of this.lesions) {
      if (l.closing < 0) continue;
      l.closing += dt;
      this.poseLesion(l, this.springs[2].value * Math.max(0, 1 - l.closing * 4));
      if (l.closing > 2.6) {
        this.removeLesion(l);
        this.lesions.delete(id);
        this.finds.get(id)?.model.dispose();
        this.finds.delete(id);
      }
    }
    if (this.marks.length) {
      const before = Math.floor(this.time * 8);
      for (const m of this.marks) m.age += dt;
      this.marks = this.marks.filter((m) => m.age < m.life);
      if (Math.floor((this.time + dt) * 8) !== before) this.paintIrritation();
    }
    if (this.irritationStale) this.paintIrritation();
    this.layers.update(dt, !this.game.items.some((i) => i.hp > 0 && i.prep >= 1 && (i.kind === 'beard' || i.kind === 'mustache')));

    for (const d of this.debris) {
      d.age += dt;
      d.velocity.y -= d.gravity * dt;
      d.object.position.addScaledVector(d.velocity, dt);
      d.object.rotation.x += d.spin.x * dt;
      d.object.rotation.y += d.spin.y * dt;
      d.object.rotation.z += d.spin.z * dt;
      if (d.age >= d.life) d.dispose();
    }
    this.debris = this.debris.filter((d) => d.age < d.life);
    for (const p of this.puffs) {
      p.age += dt;
      const t = clamp(p.age / p.life, 0, 1);
      p.sprite.position.addScaledVector(p.velocity, p.age > 0 ? dt : 0);
      p.sprite.scale.setScalar(lerp(p.from, p.to, Math.sqrt(t)));
      p.sprite.material.opacity = p.age < 0 ? 0 : p.opacity * Math.sin(Math.min(1, t * 1.05 + 0.08) * Math.PI);
      if (t >= 1) this.dropPuff(p);
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    this.growths?.update(dt, this.time);
    if (this.hideout) {
      this.hideout.update(dt, this.camera.position, this.toolId === 'clamp');
      this.followFold();
    }
    this.updateFace();
  }

  private placeCamera(): void {
    const { x, y, z, size, yaw, pitch } = this.view;
    const target = v3(toWorld(x, y, z));
    const d = (size * UNIT) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.position.set(
      target.x + d * Math.sin(yaw) * Math.cos(pitch), target.y + d * Math.sin(pitch), target.z + d * Math.cos(yaw) * Math.cos(pitch));
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();

    // Shadows cover only what is in view, so tiny things still cast a crisp one up close
    const reach = clamp(size * UNIT * 0.62 * Math.max(1, this.width / this.height), 0.8, 7);
    const { key } = this;
    key.target.position.copy(target);
    if (reach >= 7) key.target.position.set(0, 0, 0);
    key.position.copy(key.target.position).add(new THREE.Vector3(-6.5, 7, 9));
    if (Math.abs(key.shadow.camera.right - reach) > 0.01 * reach) {
      Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.normalBias = reach * 0.007;
    }
  }

  /** What the skin has to know of the hideout. */
  private followFold(): void {
    clearFolds(this.uniforms);
    this.hideout?.dress(this.uniforms);
    const stains = this.uniforms.uStains.value;
    for (let i = this.hideout?.stains(stains) ?? 0; i < stains.length; i++) stains[i].w = 0;
    this.uniforms.uClean.value = this.hideout?.clean ?? 0;
  }

  /**
   * Where the pointer is over the hideout, in its space, or null away from it unless `anywhere` will do.
   * With `pieces`, the ones under it count wherever they are.
   */
  pickHideout(screen: Point, anywhere = false, pieces = false): Point | null {
    if (!this.hideout) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((screen.x / this.width) * 2 - 1, 1 - (screen.y / this.height) * 2), this.camera);
    const q = this.hideout.locate(ray.ray, pieces);
    return q && (anywhere || this.hideout.hideout.over(q)) ? q : null;
  }

  /** A clamp has just closed on an edge. */
  bite(part: string): void {
    this.hideout?.bite(part);
    this.kick = 0.6;
  }

  /** Sticky drops from the edge that has come unstuck. */
  unseal(): void {
    if (!this.hideout) return;
    this.kick = 1;
    const { hideout } = this.hideout;
    const at = this.hideout.touch(hideout.fromPlane(hideout.sore));
    for (let k = 0; k < 9; k++) this.drop(at, new THREE.Vector3(0.3, 0, 1), random(0.03, 0.07), '#e2b740');
  }

  private updateFace(): void {
    const { done, total } = this.game.tally();
    const mood = lerp(-0.45, 1, done / total) - this.pain * 1.1;
    this.uniforms.uSmile.value = lerp(this.uniforms.uSmile.value, mood, 0.15);
    this.head.rotation.x = -this.kick * 0.012 * clamp(this.view.size / this.fullSize, 0.08, 1);
    this.head.updateMatrixWorld();

    const look = this.gripPose ?? this.pointer;
    const c = this.game.character;
    const focus = look && ('item' in look ? itemPosition(c, look.item) : toWorld(look.x, look.y, surfaceZ(c, look.x, look.y) + 60));
    this.eyes.forEach((eye, index) => {
      // With more than two, every one minds its own business
      const blink = (this.time + (this.eyes.length > 2 ? index * 1.37 : 0)) % 4.7 < 0.14 ? 1 : 0;
      const at = c.eyes[index];
      const pending = this.game.items.filter((i) => isEyeItem(i) && this.eyeOf(i) === index);
      const dirt = pending.length ? pending.filter((i) => i.hp > 0).length / pending.length : 0;
      eye.white.color.set('#ffffff').lerp(new THREE.Color('#f2b8a6'), dirt * 0.8);
      // An eye being wiped half closes and waits without blinking
      const wiped = this.toolId === 'gauze' && this.pressed && !!this.pointer && Math.hypot(this.pointer.x - at.x, this.pointer.y - at.y) < 95;
      const tending = this.toolId === 'gauze' && this.closeUp;
      const shut = Math.max(tending ? 0 : blink, this.pain * 0.85, wiped ? 0.3 : 0);
      const target = focus ? v3(focus) : this.camera.position.clone();
      target.sub(eye.root.position);
      const yaw = clamp(Math.atan2(target.x, Math.max(0.6, target.z)), -0.42, 0.42);
      const pitch = clamp(Math.atan2(-target.y, Math.max(0.6, Math.hypot(target.x, target.z))), -0.3, 0.34);
      eye.ball.rotation.y = lerp(eye.ball.rotation.y, yaw, 0.2);
      eye.ball.rotation.x = lerp(eye.ball.rotation.x, pitch, 0.2);
      eye.upper.rotation.x = lerp(eye.upper.rotation.x, lerp(-c.eyelids.openUpper, 0.2, shut), 0.45);
      eye.lower.rotation.x = lerp(eye.lower.rotation.x, lerp(c.eyelids.openLower, 0.12, shut), 0.45);
    });
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
    this.keepPrograms();
    this.bumpsReset = false;
    for (const dispose of this.retired) dispose();
    this.retired = [];
  }

  // --- Stills --------------------------------------------------------------

  /**
   * Draws the given games, seen from the front, into 2D canvases. They can belong to anyone: whoever
   * was in front, what covers their skin, the view and any strip in place are put back afterwards.
   * `keepFace: false` saves that work when the next thing to happen is another `load`.
   * `plain` leaves the decoration out, for pictures that will outlive it.
   */
  portraits(shots: { game: Game; canvas: HTMLCanvasElement }[], { keepFace = true, plain = false } = {}): void {
    const current = this.game;
    const saved = { view: { ...this.view }, goal: { ...this.goal }, pointer: this.pointer, w: this.width, h: this.height, ratio: this.renderer.getPixelRatio() };
    const { framed, time, pain, kick, strip, gripPose, marks, shown, waiting } = this;
    const smile = this.uniforms.uSmile.value;
    const gaze = this.eyes.map((e) => [e.ball, e.upper, e.lower].map((o) => o.rotation.clone()));
    const layers = keepFace && this.layers.snapshot();
    // Kept aside, or loading another game would throw it away
    strip?.group.removeFromParent();
    this.strip = null;
    shown?.trophy.root.removeFromParent();
    shown?.halo.removeFromParent();
    this.shown = null;
    this.pointer = null;
    const { decor } = this;
    if (plain) this.hang(createDecor({}));
    for (const { game, canvas } of shots) {
      this.load(game);
      this.uniforms.uSmile.value = 0;
      this.resize(canvas.width, canvas.height, 1);
      Object.assign(this.view, { x: FULL_VIEW.x, y: FULL_VIEW.y, z: 100, size: this.fullSize, yaw: 0, pitch: 0 });
      this.pain = 0;
      this.time = 1;
      for (let i = 0; i < 40; i++) this.update(0.001);
      this.render();
      canvas.getContext('2d')!.drawImage(this.canvas, 0, 0, canvas.width, canvas.height);
    }
    if (plain) {
      const bare = this.decor;
      this.hang(decor);
      disposeTree(bare);
    }
    if (keepFace) this.load(current);
    this.resize(saved.w, saved.h, saved.ratio);
    Object.assign(this.view, saved.view);
    Object.assign(this.goal, saved.goal);
    this.pointer = saved.pointer;
    if (!layers) {
      if (strip) this.disposeStrip(strip);
      this.shown = shown;
      this.removeShown();
      Object.assign(this, { framed, time, pain: 0, kick: 0 });
      return;
    }
    Object.assign(this, { framed, time, pain, kick, strip, marks, shown, waiting });
    if (strip) this.head.add(strip.group);
    if (shown) this.head.add(shown.halo, shown.trophy.root);
    this.setGrip(gripPose);
    this.uniforms.uSmile.value = smile;
    this.eyes.forEach((e, i) => [e.ball, e.upper, e.lower].forEach((o, k) => o.rotation.copy(gaze[i][k])));
    this.layers.restore(layers);
    this.placeCamera();
    if (framed) this.render();
  }

  private hang(decor: THREE.Group): void {
    this.decor.removeFromParent();
    this.decor = decor;
    this.scene.add(decor);
  }

  /** Changes what is on the wall behind whoever is sitting. */
  decorate(placed: Placed): void {
    const before = this.decor;
    this.hang(createDecor(placed));
    this.retired.push(() => disposeTree(before));
  }

  /** Renders a scene into a picture of its own, leaving the visible canvas as it was. */
  private still(scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number): HTMLCanvasElement {
    const image = Object.assign(document.createElement('canvas'), { width, height });
    const ratio = this.renderer.getPixelRatio();
    const before = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.render(scene, camera);
    image.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(before.x, before.y, false);
    return image;
  }

  /** The place with nobody in it. */
  roomImage(width: number, height: number): HTMLCanvasElement {
    const { shadow } = this.key;
    const frustum = shadow.camera;
    const { left, right, top, bottom } = frustum;
    const { position, target } = this.key;
    const [from, to] = [position.clone(), target.position.clone()];
    // The shadow usually covers just the face
    Object.assign(frustum, { left: -14, right: 14, top: 12, bottom: -12 });
    frustum.updateProjectionMatrix();
    position.set(-6.5, 7, 9);
    target.position.set(0, 0, 0);
    target.updateMatrixWorld();
    const present = [this.head, ...this.body.filter((part) => part.parent === this.scene)];
    for (const part of present) part.visible = false;
    const chair = createChair();
    this.scene.add(chair);
    const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.1, 120);
    // Far enough back for both sides of the wall to fit
    camera.position.set(0, -0.2, 26 / camera.aspect);
    const image = this.still(this.scene, camera, width, height);
    chair.removeFromParent();
    disposeTree(chair);
    for (const part of present) part.visible = true;
    Object.assign(frustum, { left, right, top, bottom });
    frustum.updateProjectionMatrix();
    position.copy(from);
    target.position.copy(to);
    target.updateMatrixWorld();
    if (this.framed) this.render();
    return image;
  }

  /** A piece of decoration on its own, or a sample of a wall. */
  decorImage(id: DecorId, size: number): HTMLCanvasElement {
    const scene = this.studio();
    const sample = createSample(id);
    if (!id.startsWith('wall')) sample.rotation.set(0.08, -0.3, 0);
    scene.add(sample);
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
    camera.position.z = 17.5;
    const image = this.still(scene, camera, size, size);
    disposeTree(sample);
    if (this.framed) this.render();
    return image;
  }

  /** Lights to draw something on its own. */
  private studio(): THREE.Scene {
    const scene = new THREE.Scene();
    scene.environment = this.scene.environment;
    scene.environmentIntensity = 0.8;
    const light = new THREE.DirectionalLight('#ffffff', 2.2);
    light.position.set(-3, 5, 6);
    scene.add(light);
    return scene;
  }

  /** A find on its own over nothing, `size` pixels wide and high, for the album. What is on screen stays as it was. */
  findImage(rare: Rare, size: number): HTMLCanvasElement {
    const image = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const scene = this.studio();
    // Always the same hair and skin: the album does not depend on who is sitting in front
    const trophy = createTrophy(rare, { skin: '#dfa074', hair: '#2b1d18', shine: this.scene.environment });
    trophy.root.rotation.set(0.2, -0.35, 0);
    scene.add(trophy.root);
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 50);
    camera.position.z = 7.2;
    const ratio = this.renderer.getPixelRatio();
    const before = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.render(scene, camera);
    image.getContext('2d')!.drawImage(this.canvas, 0, 0);
    trophy.dispose();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(before.x, before.y, false);
    if (this.framed) this.render();
    return image;
  }

  /** Draws every tool for the tray and the shop, at whatever size each canvas has. */
  icons(targets: Map<ToolId, HTMLCanvasElement>): void {
    const scene = this.studio();
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 50);
    const ratio = this.renderer.getPixelRatio();
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(1);
    for (const [id, canvas] of targets) {
      const { root, frame } = createIcon(id);
      const flat = id === 'gauze' || id === 'strip';
      const holder = new THREE.Group();
      if (id === 'gauze') root.children.at(-1)!.visible = false; // the finger would hide the pad
      root.position.y = -frame.center;
      holder.add(root);
      holder.rotation.set(flat ? 0.75 : 0.18, flat ? 0 : 0.25, flat ? 0 : id === 'fingers' ? 0 : -0.3);
      scene.add(holder);
      this.renderer.setSize(canvas.width, canvas.height, false);
      camera.aspect = canvas.width / canvas.height;
      camera.position.z = (frame.size * 0.54) / Math.tan(THREE.MathUtils.degToRad(10)) / Math.min(1, flat || id === 'fingers' ? camera.aspect : 1);
      camera.updateProjectionMatrix();
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.render(scene, camera);
      canvas.getContext('2d')!.drawImage(this.canvas, 0, 0);
      scene.remove(holder);
      holder.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        // Materials are shared with the tools in use
        o.geometry.dispose();
        (o.material as THREE.MeshStandardMaterial).bumpMap?.dispose();
      });
    }
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(size.x, size.y, false);
  }
}

/** Frees everything a branch of the scene holds on the GPU, except a material that is still in use elsewhere. */
function disposeTree(root: THREE.Object3D, ...keep: THREE.Material[]): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const material of [o.material].flat() as THREE.Material[]) {
      if (keep.includes(material)) continue;
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

function createPuffTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function createSparkTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(32, 0);
  for (const [x, y] of [[64, 32], [32, 64], [0, 32], [32, 0]]) ctx.quadraticCurveTo(32, 32, x, y);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

