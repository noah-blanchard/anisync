/**
 * The rhythm game: notes fall down a perspective highway in time with my opening's song.
 * The beat comes from the audio clock (minus output latency), so what I see, hear and hit line up.
 */
import type { OpeningScript } from "@/lib/opening";
import {
  JUDGEMENT_LABELS,
  LANES,
  WINDOWS_MS,
  judge,
  points,
  type ChartNote,
  type Difficulty,
  type Judgement,
  type Tally,
} from "@/lib/rhythm";
import type { OpeningSynth } from "@/components/opening/synth";

export const LANE_COLORS = ["#ff4d7e", "#ffb020", "#3fd0ff", "#a07bff"] as const;
export const LANE_KEYS = ["d", "f", "j", "k"] as const;

const VISIBLE_SECONDS: Record<Difficulty, number> = { facile: 1.6, normal: 1.3, difficile: 1.05 };
const DEPTH = 2.4;
const HOLD_TICK = 60;

interface NoteState extends ChartNote {
  result: Judgement | null;
  holding: boolean;
  holdOver: boolean;
}

interface Burst {
  lane: number;
  at: number;
  judgement: Judgement;
}

export interface GameStats {
  score: number;
  combo: number;
  maxCombo: number;
  tally: Tally;
  fever: boolean;
  total: number;
  /** 0-1 through the song */
  progress: number;
}

export interface GameCallbacks {
  onJudge?: (j: Judgement, stats: GameStats) => void;
  onEnd: (stats: GameStats) => void;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class RhythmGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly notes: NoteState[];
  private readonly script: OpeningScript;
  private readonly images: ReadonlyMap<string, HTMLImageElement>;
  private readonly synth: OpeningSynth;
  private readonly cb: GameCallbacks;
  private readonly visibleBeats: number;
  private readonly msPerBeat: number;
  private readonly endBeat: number;
  private readonly accent: string;
  private readonly font: string;
  private W = 0;
  private H = 0;
  private dpr = 1;
  private raf = 0;
  private ended = false;
  private pressed = new Array<boolean>(LANES).fill(false);
  private pressAt = new Array<number>(LANES).fill(-99);
  private bursts: Burst[] = [];
  private lastJudgement: { j: Judgement; at: number } | null = null;
  private cursor = 0;
  private readonly resize: ResizeObserver;
  readonly stats: GameStats;

  constructor(
    canvas: HTMLCanvasElement,
    opts: {
      chart: ChartNote[];
      script: OpeningScript;
      images: ReadonlyMap<string, HTMLImageElement>;
      synth: OpeningSynth;
      difficulty: Difficulty;
      accent: string;
      font: string;
    },
    cb: GameCallbacks,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.notes = opts.chart.map((n) => ({ ...n, result: null, holding: false, holdOver: false }));
    this.script = opts.script;
    this.images = opts.images;
    this.synth = opts.synth;
    this.cb = cb;
    this.accent = opts.accent;
    this.font = opts.font;
    this.msPerBeat = opts.synth.secondsPerBeat * 1000;
    this.visibleBeats = VISIBLE_SECONDS[opts.difficulty] / opts.synth.secondsPerBeat;
    const last = opts.chart[opts.chart.length - 1];
    this.endBeat = Math.max(opts.script.song.totalBars * 4, last ? last.beat + last.hold : 0) + 3;
    this.stats = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      tally: { parfait: 0, super: 0, bien: 0, rate: 0 },
      fever: false,
      total: opts.chart.length,
      progress: 0,
    };
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    this.ended = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
  }

  // -------------------------------------------------------------------------
  // Geometry
  // -------------------------------------------------------------------------

  private get hitY() {
    return this.H * 0.8;
  }
  private get horizonY() {
    return this.H * 0.06;
  }
  private get roadWidth() {
    return Math.min(this.W * 0.94, this.H * 0.6);
  }

  /** Perspective factor of a depth (0 at the hit line, 1 at the horizon). */
  private persp(z: number) {
    return 1 / (1 + z * DEPTH);
  }

  private yAt(z: number) {
    const pMin = this.persp(1);
    const p = this.persp(z);
    return this.horizonY + (this.hitY - this.horizonY) * ((p - pMin) / (1 - pMin));
  }

  private xAt(lane: number, z: number) {
    return this.W / 2 + (lane + 0.5 - LANES / 2) * (this.roadWidth / LANES) * this.persp(z);
  }

  /** Lane under a horizontal position (in CSS pixels), at the hit line. */
  laneAt(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width * this.W;
    const lane = Math.floor((x - (this.W - this.roadWidth) / 2) / (this.roadWidth / LANES));
    return clamp(lane, 0, LANES - 1);
  }

  private fit() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = Math.round(this.canvas.clientWidth * this.dpr);
    this.H = Math.round(this.canvas.clientHeight * this.dpr);
    this.canvas.width = this.W;
    this.canvas.height = this.H;
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  press(lane: number) {
    if (this.ended || this.pressed[lane]) return;
    this.pressed[lane] = true;
    const now = this.synth.heardBeat();
    this.pressAt[lane] = now;
    const windowBeats = WINDOWS_MS.bien / this.msPerBeat;
    let best: NoteState | null = null;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i]!;
      if (n.beat > now + windowBeats) break;
      if (n.lane !== lane || n.result) continue;
      if (Math.abs(n.beat - now) <= windowBeats && (!best || Math.abs(n.beat - now) < Math.abs(best.beat - now))) best = n;
    }
    if (!best) return;
    const j = judge((now - best.beat) * this.msPerBeat);
    if (!j) return;
    best.result = j;
    if (best.hold > 0) best.holding = true;
    this.hit(j, lane);
  }

  release(lane: number) {
    this.pressed[lane] = false;
    const now = this.synth.heardBeat();
    for (const n of this.notes) {
      if (n.lane !== lane || !n.holding) continue;
      n.holding = false;
      n.holdOver = true;
      // Let go too early: the combo breaks.
      if (now < n.beat + n.hold - 0.3) this.breakCombo();
    }
  }

  private hit(j: Judgement, lane: number) {
    const s = this.stats;
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.tally[j as keyof Tally]++;
    s.score += points(j, s.combo, s.fever);
    this.bursts.push({ lane, at: performance.now(), judgement: j });
    this.lastJudgement = { j, at: performance.now() };
    this.cb.onJudge?.(j, s);
  }

  private miss(lane: number) {
    this.stats.tally.rate++;
    this.breakCombo();
    this.bursts.push({ lane, at: performance.now(), judgement: "rate" });
    this.lastJudgement = { j: "rate", at: performance.now() };
    this.cb.onJudge?.("rate", this.stats);
  }

  private breakCombo() {
    this.stats.combo = 0;
  }

  // -------------------------------------------------------------------------
  // Loop
  // -------------------------------------------------------------------------

  private update(now: number) {
    const late = WINDOWS_MS.bien / this.msPerBeat;
    // Notes that went past the hit line unplayed are missed.
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i]!;
      if (n.beat > now) break;
      if (!n.result && n.beat < now - late) {
        n.result = "rate";
        n.holdOver = true;
        this.miss(n.lane);
      }
    }
    for (const n of this.notes.slice(this.cursor)) {
      if (n.beat > now) break;
      if (n.holding && now >= n.beat + n.hold) {
        n.holding = false;
        n.holdOver = true;
        this.stats.score += Math.round(HOLD_TICK * n.hold * 4);
      }
    }
    while (this.cursor < this.notes.length) {
      const n = this.notes[this.cursor]!;
      if (n.result && (n.hold === 0 || n.holdOver)) this.cursor++;
      else break;
    }
    const section = this.script.sections.find((s) => now >= s.startBar * 4 && now < (s.startBar + s.bars) * 4);
    this.stats.fever = section?.kind === "chorus" && this.stats.combo >= 30;
    this.stats.progress = clamp(now / this.endBeat);
    if (now >= this.endBeat && !this.ended) {
      this.ended = true;
      this.cb.onEnd(this.stats);
    }
  }

  private frame = () => {
    if (this.ended) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = this.synth.heardBeat();
    this.update(now);
    this.draw(now);
  };

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  private draw(now: number) {
    const { ctx, W, H } = this;
    const beatPulse = Math.exp(-(((now % 1) + 1) % 1) / 0.18);
    ctx.save();
    ctx.fillStyle = "#06060d";
    ctx.fillRect(0, 0, W, H);

    // Background: the covers of the opening, changing every bar.
    const keys = this.script.montage.length ? this.script.montage : this.script.cast.map((c) => c.key);
    const img = keys.length ? this.images.get(keys[Math.max(0, Math.floor(now / 4)) % keys.length]!) : undefined;
    if (img?.naturalWidth) {
      const r = Math.max(W / img.naturalWidth, H / img.naturalHeight) * (1.08 + beatPulse * 0.02);
      ctx.globalAlpha = this.stats.fever ? 0.42 : 0.26;
      ctx.drawImage(img, (W - img.naturalWidth * r) / 2, (H - img.naturalHeight * r) / 2, img.naturalWidth * r, img.naturalHeight * r);
      ctx.globalAlpha = 1;
    }
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, "rgba(6,6,13,0.9)");
    shade.addColorStop(0.5, "rgba(6,6,13,0.45)");
    shade.addColorStop(1, "rgba(6,6,13,0.92)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);

    this.drawRoad(now, beatPulse);
    this.drawNotes(now);
    this.drawReceptors(beatPulse);
    this.drawBursts();
    this.drawHud();
    ctx.restore();
  }

  private drawRoad(now: number, pulse: number) {
    const { ctx } = this;
    const x0 = this.xAt(-0.5, 0);
    const x1 = this.xAt(LANES - 0.5, 0);
    const xt0 = this.xAt(-0.5, 1);
    const xt1 = this.xAt(LANES - 0.5, 1);
    const bottom = this.H;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xt0, this.horizonY);
    ctx.lineTo(xt1, this.horizonY);
    ctx.lineTo(x1 + (x1 - xt1) * 0.15, bottom);
    ctx.lineTo(x0 - (xt0 - x0) * 0.15, bottom);
    ctx.closePath();
    const road = ctx.createLinearGradient(0, this.horizonY, 0, bottom);
    road.addColorStop(0, "rgba(20,20,40,0.2)");
    road.addColorStop(1, "rgba(20,20,40,0.85)");
    ctx.fillStyle = road;
    ctx.fill();
    // Fever: rainbow edges.
    ctx.lineWidth = 3 * this.dpr;
    if (this.stats.fever) {
      const g = ctx.createLinearGradient(0, this.horizonY, 0, bottom);
      LANE_COLORS.forEach((c, i) => g.addColorStop(i / 3, c));
      ctx.strokeStyle = g;
      ctx.shadowColor = this.accent;
      ctx.shadowBlur = 24 * this.dpr * (0.6 + pulse * 0.4);
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Lane separators.
    ctx.strokeStyle = "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1 * this.dpr;
    for (let l = 1; l < LANES; l++) {
      ctx.beginPath();
      ctx.moveTo(this.xAt(l - 0.5, 1), this.horizonY);
      ctx.lineTo(this.xAt(l - 0.5, 0), this.hitY);
      ctx.stroke();
    }
    // Beat lines rushing toward me.
    for (let b = Math.ceil(now); b < now + this.visibleBeats; b++) {
      const z = (b - now) / this.visibleBeats;
      const y = this.yAt(z);
      ctx.strokeStyle = b % 4 === 0 ? `rgba(255,255,255,${0.22 * (1 - z)})` : `rgba(255,255,255,${0.08 * (1 - z)})`;
      ctx.lineWidth = (b % 4 === 0 ? 2 : 1) * this.dpr;
      ctx.beginPath();
      ctx.moveTo(this.xAt(-0.5, z), y);
      ctx.lineTo(this.xAt(LANES - 0.5, z), y);
      ctx.stroke();
    }
    // Lane light when pressed.
    for (let l = 0; l < LANES; l++) {
      if (!this.pressed[l]) continue;
      const g = ctx.createLinearGradient(0, this.hitY, 0, this.horizonY + (this.hitY - this.horizonY) * 0.4);
      g.addColorStop(0, `${LANE_COLORS[l]}55`);
      g.addColorStop(1, `${LANE_COLORS[l]}00`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(this.xAt(l - 0.5, 0), this.hitY);
      ctx.lineTo(this.xAt(l + 0.5, 0), this.hitY);
      ctx.lineTo(this.xAt(l + 0.5, 0.5), this.yAt(0.5));
      ctx.lineTo(this.xAt(l - 0.5, 0.5), this.yAt(0.5));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawNotes(now: number) {
    const { ctx } = this;
    const laneW = this.roadWidth / LANES;
    for (let i = this.notes.length - 1; i >= this.cursor - 4 && i >= 0; i--) {
      const n = this.notes[i]!;
      const z = (n.beat - now) / this.visibleBeats;
      if (z > 1.05) continue;
      const color = LANE_COLORS[n.lane]!;
      // Hold body.
      if (n.hold > 0 && !n.holdOver) {
        const zHead = Math.max(z, n.holding ? 0 : z);
        const zTail = Math.min(1.05, (n.beat + n.hold - now) / this.visibleBeats);
        if (zTail > -0.05) {
          const w0 = laneW * 0.32 * this.persp(Math.max(zHead, 0));
          const w1 = laneW * 0.32 * this.persp(zTail);
          ctx.fillStyle = n.holding ? `${color}cc` : n.result === "rate" ? "rgba(120,120,140,0.35)" : `${color}66`;
          ctx.beginPath();
          ctx.moveTo(this.xAt(n.lane, Math.max(zHead, 0)) - w0, this.yAt(Math.max(zHead, 0)));
          ctx.lineTo(this.xAt(n.lane, Math.max(zHead, 0)) + w0, this.yAt(Math.max(zHead, 0)));
          ctx.lineTo(this.xAt(n.lane, zTail) + w1, this.yAt(zTail));
          ctx.lineTo(this.xAt(n.lane, zTail) - w1, this.yAt(zTail));
          ctx.closePath();
          ctx.fill();
        }
      }
      if (n.result && n.result !== "rate") continue;
      if (z < -0.25) continue;
      const p = this.persp(Math.max(z, 0));
      const x = this.xAt(n.lane, Math.max(z, -0.2));
      const y = z >= 0 ? this.yAt(z) : this.hitY - z * (this.H - this.hitY) * 2;
      const w = laneW * 0.84 * p;
      const h = laneW * 0.3 * p;
      ctx.save();
      ctx.globalAlpha = n.result === "rate" ? 0.3 : clamp((1.05 - z) * 4);
      ctx.shadowColor = color;
      ctx.shadowBlur = 18 * this.dpr * p;
      ctx.fillStyle = color;
      roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      roundRect(ctx, x - w / 2 + w * 0.12, y - h / 2 + h * 0.18, w * 0.76, h * 0.28, h * 0.14);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawReceptors(pulse: number) {
    const { ctx } = this;
    const laneW = this.roadWidth / LANES;
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${0.35 + pulse * 0.4})`;
    ctx.lineWidth = 3 * this.dpr;
    ctx.beginPath();
    ctx.moveTo(this.xAt(-0.5, 0), this.hitY);
    ctx.lineTo(this.xAt(LANES - 0.5, 0), this.hitY);
    ctx.stroke();
    for (let l = 0; l < LANES; l++) {
      const x = this.xAt(l, 0);
      const color = LANE_COLORS[l]!;
      const lit = this.pressed[l];
      ctx.lineWidth = 3 * this.dpr;
      ctx.strokeStyle = color;
      ctx.fillStyle = lit ? color : `${color}22`;
      ctx.shadowColor = color;
      ctx.shadowBlur = lit ? 30 * this.dpr : 8 * this.dpr;
      roundRect(ctx, x - laneW * 0.42, this.hitY - laneW * 0.15, laneW * 0.84, laneW * 0.3, laneW * 0.15);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = `700 ${Math.round(laneW * 0.14)}px ${this.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(LANE_KEYS[l]!.toUpperCase(), x, this.hitY + laneW * 0.36);
    }
    ctx.restore();
  }

  private drawBursts() {
    const { ctx } = this;
    const now = performance.now();
    const laneW = this.roadWidth / LANES;
    this.bursts = this.bursts.filter((b) => now - b.at < 450);
    for (const b of this.bursts) {
      const t = (now - b.at) / 450;
      const x = this.xAt(b.lane, 0);
      const color = b.judgement === "rate" ? "#777" : b.judgement === "parfait" ? "#ffffff" : LANE_COLORS[b.lane]!;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = color;
      ctx.lineWidth = (1 - t) * 8 * this.dpr;
      ctx.beginPath();
      ctx.ellipse(x, this.hitY, laneW * (0.3 + t * 0.6), laneW * (0.12 + t * 0.25), 0, 0, Math.PI * 2);
      ctx.stroke();
      if (b.judgement !== "rate") {
        ctx.fillStyle = LANE_COLORS[b.lane]!;
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI * 2 * k) / 8 + b.at;
          const r = laneW * (0.2 + t * 0.9);
          ctx.fillRect(x + Math.cos(a) * r, this.hitY + Math.sin(a) * r * 0.5 - t * laneW * 0.4, 5 * this.dpr, 5 * this.dpr);
        }
      }
      ctx.restore();
    }
  }

  private drawHud() {
    const { ctx, W } = this;
    const s = this.stats;
    const u = Math.min(W, this.H);
    ctx.save();
    // Progress
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(0, 0, W, 4 * this.dpr);
    ctx.fillStyle = this.accent;
    ctx.fillRect(0, 0, W * s.progress, 4 * this.dpr);
    // Judgement + combo above the hit line.
    const j = this.lastJudgement;
    const age = j ? (performance.now() - j.at) / 1000 : 9;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const midY = this.hitY - (this.hitY - this.horizonY) * 0.42;
    if (j && age < 0.6) {
      const scale = 1 + Math.max(0, 0.15 - age) * 3;
      ctx.save();
      ctx.translate(W / 2, midY);
      ctx.scale(scale, scale);
      ctx.globalAlpha = clamp((0.6 - age) / 0.2);
      ctx.font = `900 ${Math.round(u * 0.065)}px ${this.font}`;
      ctx.fillStyle = j.j === "parfait" ? "#fff" : j.j === "super" ? "#7df0ff" : j.j === "bien" ? "#ffd36b" : "#ff5a6e";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 20 * this.dpr;
      ctx.fillText(JUDGEMENT_LABELS[j.j], 0, 0);
      ctx.restore();
    }
    if (s.combo >= 3) {
      const bump = j && j.j !== "rate" ? Math.max(0, 0.12 - age) * 2 : 0;
      ctx.save();
      ctx.translate(W / 2, midY + u * 0.09);
      ctx.scale(1 + bump, 1 + bump);
      ctx.font = `900 ${Math.round(u * 0.09)}px ${this.font}`;
      ctx.fillStyle = s.fever ? this.accent : "rgba(255,255,255,0.9)";
      ctx.fillText(String(s.combo), 0, 0);
      ctx.font = `700 ${Math.round(u * 0.026)}px ${this.font}`;
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillText(s.fever ? "FEVER ×1,5" : "COMBO", 0, u * 0.06);
      ctx.restore();
    }
    // Score
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.font = `800 ${Math.round(u * 0.045)}px ${this.font}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(new Intl.NumberFormat("fr-FR").format(s.score), W - 16 * this.dpr, 18 * this.dpr);
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}
