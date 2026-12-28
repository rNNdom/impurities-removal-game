import type { Point } from './types';

export interface Gauge {
  at: Point;
  force: number;
  band: [number, number];
  progress: number;
  /** Stops the progress is split into, for special finds. */
  parts?: number;
  label: string;
  tone: 'low' | 'good' | 'high' | 'stuck';
}

export interface Tag {
  at: Point;
  title: string;
  advice: string;
}

const INK = '#16443a';
const TONES = { low: '#f7fbf8', good: '#4fd08a', high: '#ff5a45', stuck: '#ffcf4a' };
const START = Math.PI * 0.8;
const SWEEP = Math.PI * 1.4;

/** 2D layer above the 3D scene: force gauge, diagnosis tag and highlight rings. */
export class Overlay {
  private readonly ctx: CanvasRenderingContext2D;
  private ratio = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(width: number, height: number, ratio: number): void {
    this.ratio = ratio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
  }

  clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
  }

  rings(points: Point[], time: number, radius: number): void {
    const { ctx } = this;
    const r = radius * (1 + Math.sin(time * 9) * 0.16);
    for (const [color, width] of [[INK, radius / 3], ['#ffcf4a', radius / 5]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (const p of points) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  contains(p: Point): boolean {
    return p.x >= 0 && p.y >= 0 && p.x <= this.canvas.width / this.ratio && p.y <= this.canvas.height / this.ratio;
  }

  /** Arrows on the border towards points out of view, one per direction. */
  arrows(points: Point[]): void {
    const { ctx } = this;
    const [w, h] = [this.canvas.width / this.ratio, this.canvas.height / this.ratio];
    const sectors = new Set(points.map((p) => Math.round(Math.atan2(p.y - h / 2, p.x - w / 2) / (Math.PI / 6))));
    for (const sector of sectors) {
      const a = sector * (Math.PI / 6);
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const reach = Math.min((w / 2 - 34) / Math.max(1e-6, Math.abs(cos)), (h / 2 - 34) / Math.max(1e-6, Math.abs(sin)));
      ctx.save();
      ctx.translate(w / 2 + cos * reach, h / 2 + sin * reach);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(-13, -11);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-13, 11);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#ffcf4a';
      ctx.fill();
      ctx.restore();
    }
  }

  cursor(p: Point, radius: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  outline(points: Point[]): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  gauge(g: Gauge): void {
    const { ctx } = this;
    const max = 1.15;
    const angle = (force: number) => START + SWEEP * Math.min(1, Math.max(0, force) / max);
    const width = this.canvas.width / this.ratio;
    const radius = Math.min(128, width * 0.27);
    const { x, y } = g.at;
    const arc = (from: number, to: number, r: number, lineWidth: number, color: string) => {
      ctx.beginPath();
      ctx.arc(x, y, r, from, to);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    arc(START, START + SWEEP, radius, 14, 'rgba(12,42,35,0.6)');
    ctx.lineCap = 'butt';
    arc(angle(g.band[1]), START + SWEEP, radius, 8, 'rgba(255,90,69,0.6)');
    arc(angle(g.band[0]), angle(g.band[1]), radius, 8, '#4fd08a');
    ctx.lineCap = 'round';
    const parts = g.parts ?? 1;
    const gap = parts > 1 ? 0.05 : 0;
    ctx.lineCap = parts > 1 ? 'butt' : 'round';
    for (let i = 0; i < parts; i++) {
      const [from, to] = [START + (SWEEP * i) / parts + gap, START + (SWEEP * (i + 1)) / parts - gap];
      if (parts > 1) arc(from, to, radius + 13, 5, 'rgba(12,42,35,0.6)');
      const within = Math.min(1, g.progress * parts - i);
      if (within > 0) arc(from, from + (to - from) * within, radius + (parts > 1 ? 13 : 12), parts > 1 ? 5 : 4, '#ffffff');
    }

    const a = angle(g.force);
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * radius, y + Math.sin(a) * radius, 9, 0, Math.PI * 2);
    ctx.fillStyle = TONES[g.tone];
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    this.pill({ x, y: y + radius * 0.82 + 26 }, [g.label], g.tone);
  }

  tag(t: Tag): void {
    this.pill({ x: t.at.x, y: t.at.y - 40 }, [t.title, t.advice], 'low');
  }

  private pill(at: Point, lines: string[], tone: Gauge['tone']): void {
    const { ctx } = this;
    const fonts = lines.length > 1 ? ["600 14px 'Rubik Variable'", "400 14px 'Rubik Variable'"] : ["600 16px 'Rubik Variable'"];
    const w = Math.max(...lines.map((line, i) => {
      ctx.font = `${fonts[i]}, sans-serif`;
      return ctx.measureText(line).width;
    })) + 26;
    const h = lines.length * 19 + 13;
    const x = Math.min(Math.max(at.x, w / 2 + 8), this.canvas.width / this.ratio - w / 2 - 8);
    const y = Math.min(Math.max(at.y, h / 2 + 8), this.canvas.height / this.ratio - h / 2 - 8);
    ctx.fillStyle = tone === 'high' ? '#a8281a' : 'rgba(12,42,35,0.9)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 10);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.font = `${fonts[i]}, sans-serif`;
      ctx.fillStyle = i ? '#cfe6dc' : '#ffffff';
      ctx.fillText(line, x, y + (i - (lines.length - 1) / 2) * 19 + 1);
    });
  }
}
