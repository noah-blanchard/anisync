/**
 * Draws the opening frame by frame on a 2D canvas, from the beat position given by the audio clock:
 * cinematic intro, the cast introduced one by one, stats counting up over scrolling covers,
 * a chorus cut on every beat, and the title card.
 */
import { seededRandom, type CastMember, type OpeningScript, type Section } from "@/lib/opening";

export type Images = ReadonlyMap<string, HTMLImageElement>;

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** 1 right on the beat, decaying to 0 over `width` beats. */
const pulse = (beat: number, width = 0.25) => Math.exp(-(((beat % 1) + 1) % 1) / width);

const STYLE_ACCENT: Record<OpeningScript["style"], string> = {
  hype: "#ff3b4e",
  epic: "#7c6cff",
  bright: "#ffb020",
  dark: "#3fd0ff",
};

function hexToRgb(hex: string | null): [number, number, number] | null {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function shade(hex: string | null, factor: number, fallback: string): string {
  const rgb = hexToRgb(hex) ?? hexToRgb(fallback)!;
  return `rgb(${rgb.map((c) => Math.round(c * factor)).join(",")})`;
}

interface TextOptions {
  size: number;
  weight?: number;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  align?: CanvasTextAlign;
  skew?: number;
  maxWidth?: number;
  maxLines?: number;
  lineHeight?: number;
  letterSpacing?: number;
  shadow?: string;
  alpha?: number;
}

export class OpeningDirector {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly W: number;
  private readonly H: number;
  private readonly script: OpeningScript;
  private readonly images: Images;
  private readonly font: string;
  private readonly accent: string;
  private readonly grain: HTMLCanvasElement;
  private readonly pool: HTMLImageElement[];
  private readonly name: string;

  constructor(canvas: HTMLCanvasElement, script: OpeningScript, images: Images, font: string, name: string) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.W = canvas.width;
    this.H = canvas.height;
    this.script = script;
    this.images = images;
    this.font = font;
    this.name = name;
    this.accent = STYLE_ACCENT[script.style];
    this.pool = script.montage.map((k) => images.get(k)).filter((i): i is HTMLImageElement => Boolean(i));
    for (const c of script.cast) {
      const img = images.get(c.key);
      if (img && !this.pool.includes(img)) this.pool.push(img);
    }
    this.grain = document.createElement("canvas");
    this.grain.width = this.grain.height = 256;
    const g = this.grain.getContext("2d")!;
    const data = g.createImageData(256, 256);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = Math.random() * 255;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
  }

  get portrait() {
    return this.H > this.W;
  }

  /** Short side, the unit everything is sized from. */
  private get u() {
    return Math.min(this.W, this.H);
  }

  render(beat: number) {
    const { ctx, W, H } = this;
    ctx.save();
    ctx.fillStyle = "#05050a";
    ctx.fillRect(0, 0, W, H);
    const sections = this.script.sections;
    const total = sections.reduce((n, s) => n + s.bars, 0) * 4;
    if (beat < 0) {
      // Before the first beat: black.
    } else if (beat >= total) {
      this.outro(sections[sections.length - 1]!, beat - sections[sections.length - 1]!.startBar * 4, total);
    } else {
      const section = sections.find((s) => beat < (s.startBar + s.bars) * 4)!;
      const local = beat - section.startBar * 4;
      switch (section.kind) {
        case "intro":
          this.intro(local, section);
          break;
        case "verse":
          this.verse(local, section);
          break;
        case "pre":
          this.pre(local, section);
          break;
        case "chorus":
          this.chorus(local, section);
          break;
        case "outro":
          this.outro(section, local, total);
          break;
      }
    }
    this.finish(beat);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private cover(img: HTMLImageElement | undefined, x: number, y: number, w: number, h: number, zoom = 1, panX = 0, panY = 0) {
    if (!img || !img.naturalWidth) {
      this.ctx.fillStyle = "#1b1d2a";
      this.ctx.fillRect(x, y, w, h);
      return;
    }
    const r = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
    const dw = img.naturalWidth * r;
    const dh = img.naturalHeight * r;
    this.ctx.drawImage(img, x + (w - dw) / 2 + panX * (dw - w) * 0.5, y + (h - dh) / 2 + panY * (dh - h) * 0.5, dw, dh);
  }

  private fontAt(size: number, weight = 900) {
    return `${weight} ${Math.round(size)}px ${this.font}`;
  }

  /** Wrapped, auto-shrinking text. Returns the block height. */
  private text(str: string, x: number, y: number, o: TextOptions): number {
    const { ctx } = this;
    const maxWidth = o.maxWidth ?? this.W * 0.9;
    const maxLines = o.maxLines ?? 1;
    let size = o.size;
    let lines: string[] = [str];
    for (let attempt = 0; attempt < 30; attempt++) {
      ctx.font = this.fontAt(size, o.weight);
      if ("letterSpacing" in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${(o.letterSpacing ?? 0) * size}px`;
      lines = wrap(ctx, str, maxWidth, maxLines);
      if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) break;
      size *= 0.92;
    }
    const lh = size * (o.lineHeight ?? 1.02);
    ctx.save();
    ctx.globalAlpha *= o.alpha ?? 1;
    ctx.textAlign = o.align ?? "center";
    ctx.textBaseline = "middle";
    ctx.translate(x, y);
    if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0);
    const top = -((lines.length - 1) * lh) / 2;
    lines.forEach((line, i) => {
      const ly = top + i * lh;
      if (o.shadow) {
        ctx.shadowColor = o.shadow;
        ctx.shadowBlur = size * 0.35;
      }
      if (o.stroke) {
        ctx.lineJoin = "round";
        ctx.lineWidth = o.strokeWidth ?? size * 0.12;
        ctx.strokeStyle = o.stroke;
        ctx.strokeText(line, 0, ly);
      }
      ctx.fillStyle = o.color ?? "#fff";
      ctx.fillText(line, 0, ly);
      ctx.shadowBlur = 0;
    });
    ctx.restore();
    if ("letterSpacing" in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = "0px";
    return lines.length * lh;
  }

  /** Manga speed lines radiating from a point. */
  private speedLines(cx: number, cy: number, color: string, alpha: number, seed: number, count = 90) {
    const { ctx } = this;
    const rand = seededRandom(seed);
    const R = Math.hypot(this.W, this.H);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const w = 0.002 + rand() * 0.012;
      const r0 = R * (0.22 + rand() * 0.25);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R);
      ctx.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private flash(alpha: number, color = "#fff") {
    if (alpha <= 0.002) return;
    this.ctx.save();
    this.ctx.globalAlpha = clamp(alpha);
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, this.W, this.H);
    this.ctx.restore();
  }

  private letterbox(amount: number) {
    if (amount <= 0) return;
    const h = (this.portrait ? this.H * 0.1 : this.H * 0.12) * amount;
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, this.W, h);
    this.ctx.fillRect(0, this.H - h, this.W, h);
  }

  private shake(intensity: number, beat: number) {
    if (intensity <= 0) return;
    const rand = seededRandom(Math.floor(beat * 24) + 7);
    this.ctx.translate((rand() - 0.5) * intensity * this.u, (rand() - 0.5) * intensity * this.u);
  }

  /** A slowly drifting wall of covers, used as a background. */
  private mosaic(beat: number, alpha: number, speed: number, angle = -0.2, rows = 5) {
    const { ctx, W, H } = this;
    if (!this.pool.length) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, H / 2);
    ctx.rotate(angle);
    const diag = Math.hypot(W, H);
    const tileH = diag / rows;
    const tileW = tileH / 1.5;
    const perRow = Math.ceil(diag / tileW) + 3;
    for (let r = 0; r < rows + 1; r++) {
      const dir = r % 2 ? 1 : -1;
      const offset = (((beat * speed * tileW * dir) % tileW) + tileW) % tileW;
      for (let c = -1; c < perRow; c++) {
        const img = this.pool[(r * 7 + c + 1000) % this.pool.length];
        const x = -diag / 2 + c * tileW + offset - tileW;
        const y = -diag / 2 + r * tileH;
        this.cover(img, x + 4, y + 4, tileW - 8, tileH - 8);
      }
    }
    ctx.restore();
  }

  private finish(beat: number) {
    const { ctx, W, H } = this;
    // Vignette
    const v = ctx.createRadialGradient(W / 2, H / 2, this.u * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    // Film grain
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.globalCompositeOperation = "overlay";
    const rand = seededRandom(Math.floor(beat * 12) + 3);
    const pattern = ctx.createPattern(this.grain, "repeat");
    if (pattern) {
      ctx.translate(-rand() * 256, -rand() * 256);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W + 256, H + 256);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Scenes
  // -------------------------------------------------------------------------

  private intro(b: number, section: Section) {
    const { W, H, u } = this;
    const end = section.bars * 4;
    this.mosaic(b, 0.12 + (b / end) * 0.15, 0.08, -0.18);
    // A sweep of light.
    const sweep = (b % 8) / 8;
    const g = this.ctx.createLinearGradient(W * (sweep * 2 - 0.5), 0, W * (sweep * 2), H);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,0.06)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    this.ctx.fillStyle = g;
    this.ctx.fillRect(0, 0, W, H);

    const fade = (from: number, to: number) => clamp((b - from) / 0.8) * clamp((to - b) / 0.8);
    this.text(this.script.kicker, W / 2, H / 2, { size: u * 0.5, color: this.accent, alpha: 0.13 * fade(0, end), weight: 900 });
    this.text("ANISYNC PRÉSENTE", W / 2, H / 2, { size: u * 0.045, letterSpacing: 0.5, weight: 600, alpha: fade(0.5, 4.5) });
    this.text(`D'APRÈS L'HISTOIRE VRAIE DE ${this.name.toUpperCase()}`, W / 2, H / 2, {
      size: u * 0.05,
      weight: 700,
      letterSpacing: 0.2,
      maxLines: 2,
      maxWidth: W * 0.8,
      alpha: fade(5, 10),
    });
    const tension = clamp((b - 11) / (end - 11));
    if (tension > 0) {
      this.speedLines(W / 2, H / 2, "#fff", tension * 0.35, Math.floor(b * 8));
      this.text("…", W / 2, H / 2, { size: u * 0.14, alpha: tension });
    }
    this.letterbox(1 - clamp((b - (end - 1)) / 1));
    this.flash(clamp((b - (end - 0.5)) / 0.5));
  }

  private verse(b: number, section: Section) {
    const { ctx, W, H, u } = this;
    const per = (section.bars * 4) / Math.max(1, this.script.cast.length);
    const index = Math.min(this.script.cast.length - 1, Math.floor(b / per));
    const member = this.script.cast[index];
    if (!member) return;
    const local = b - index * per;
    const img = this.images.get(member.key);
    const color = member.color;
    const side = index % 2 === 0 ? 1 : -1;
    const enter = easeOut(clamp(local / 0.6));
    const punch = 1 + 0.025 * pulse(local, 0.2);

    // Background: the cover blown up and tinted with its colour.
    ctx.save();
    this.cover(img, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1, 1.3 + local * 0.02);
    ctx.fillStyle = shade(color, 0.35, this.accent);
    ctx.globalAlpha = 0.82;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    this.speedLines(side > 0 ? W * 0.3 : W * 0.7, H * 0.4, shade(color, 1.2, this.accent), 0.25, index * 31 + Math.floor(local * 6));

    // Diagonal panel behind the cover.
    ctx.save();
    ctx.fillStyle = shade(color, 0.85, this.accent);
    ctx.beginPath();
    const slant = W * 0.18;
    const px = side > 0 ? -slant + (1 - enter) * -W : W * 0.42 + (1 - enter) * W;
    ctx.moveTo(px + slant, 0);
    ctx.lineTo(px + W * 0.62 + slant, 0);
    ctx.lineTo(px + W * 0.62, H);
    ctx.lineTo(px, H);
    ctx.closePath();
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.restore();

    // The cover, tilted, sliding in.
    const cw = this.portrait ? W * 0.62 : H * 0.55;
    const ch = cw * 1.5;
    const cx = this.portrait ? W / 2 : W * (side > 0 ? 0.3 : 0.7);
    const cy = this.portrait ? H * 0.4 : H * 0.5;
    ctx.save();
    ctx.translate(cx + side * (1 - enter) * -W * 0.8, cy);
    ctx.rotate(side * -0.06 + local * 0.004 * side);
    ctx.scale(punch, punch);
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = u * 0.06;
    ctx.fillStyle = "#fff";
    ctx.fillRect(-cw / 2 - u * 0.012, -ch / 2 - u * 0.012, cw + u * 0.024, ch + u * 0.024);
    ctx.shadowBlur = 0;
    this.cover(img, -cw / 2, -ch / 2, cw, ch, 1.04 + local * 0.006);
    ctx.restore();

    // Words
    const tx = this.portrait ? W / 2 : W * (side > 0 ? 0.72 : 0.28);
    const textEnter = easeOut(clamp((local - 0.4) / 0.6));
    const rolePos = this.portrait ? H * 0.75 : H * 0.36;
    this.text(`${String(index + 1).padStart(2, "0")} — ${member.role.toUpperCase()}`, tx + (1 - textEnter) * side * W * 0.3, rolePos, {
      size: u * 0.05,
      weight: 800,
      color: shade(color, 1.4, this.accent),
      letterSpacing: 0.12,
      maxWidth: this.portrait ? W * 0.9 : W * 0.4,
      alpha: textEnter,
    });
    const titleEnter = easeOut(clamp((local - 0.8) / 0.5));
    ctx.save();
    const s = 1 + (1 - titleEnter) * 0.6;
    const ty = this.portrait ? H * 0.845 : H * 0.53;
    ctx.translate(tx, ty);
    ctx.scale(s, s);
    this.text(member.title.toUpperCase(), 0, 0, {
      size: u * 0.11,
      weight: 900,
      skew: -0.18,
      stroke: "#000",
      strokeWidth: u * 0.014,
      maxWidth: this.portrait ? W * 0.9 : W * 0.42,
      maxLines: 2,
      alpha: titleEnter,
    });
    ctx.restore();
    this.text(member.detail, tx, this.portrait ? H * 0.93 : H * 0.68, {
      size: u * 0.04,
      weight: 600,
      color: "rgba(255,255,255,0.85)",
      maxWidth: this.portrait ? W * 0.9 : W * 0.4,
      alpha: easeOut(clamp((local - 1.4) / 0.6)),
    });

    // Slash wipe between members.
    if (local < 0.35 && b > 0.1) this.slash(local / 0.35, side);
  }

  private slash(t: number, side: number) {
    const { ctx, W, H } = this;
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.globalAlpha = 1 - t;
    const x = side > 0 ? -W + t * W * 2.4 : W * 2 - t * W * 2.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + W * 0.35, 0);
    ctx.lineTo(x - W * 0.15, H);
    ctx.lineTo(x - W * 0.5, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private pre(b: number, section: Section) {
    const { ctx, W, H, u } = this;
    const end = section.bars * 4;
    const build = b / end;
    ctx.save();
    this.shake(0.004 + build * build * 0.02, b);
    this.mosaic(b * (1 + build * 3), 0.55, 0.6 + build * 2, -0.25, this.portrait ? 6 : 4);
    ctx.restore();
    ctx.fillStyle = `rgba(5,5,12,${0.62 - build * 0.15})`;
    ctx.fillRect(0, 0, W, H);

    const stat = this.script.stats[Math.min(this.script.stats.length - 1, Math.floor(b / 4))];
    if (stat) {
      const local = b % 4;
      const p = easeOut(clamp(local / 2));
      const value = countUp(stat.value, p);
      const scale = 1 + 0.08 * pulse(b, 0.25);
      ctx.save();
      ctx.translate(W / 2, H * 0.46);
      ctx.scale(scale, scale);
      this.text(value, 0, 0, {
        size: u * 0.26,
        weight: 900,
        skew: -0.12,
        color: "#fff",
        shadow: this.accent,
        maxWidth: W * 0.9,
      });
      ctx.restore();
      this.text(stat.label.toUpperCase(), W / 2, H * 0.46 + u * 0.18, {
        size: u * 0.055,
        weight: 800,
        color: this.accent,
        letterSpacing: 0.15,
        maxWidth: W * 0.85,
        alpha: easeOut(clamp(local / 0.5)),
      });
    }
    // Bar lines on each beat, closing in.
    const ring = (b % 1) * u * 0.6;
    ctx.save();
    ctx.strokeStyle = this.accent;
    ctx.globalAlpha = (1 - (b % 1)) * 0.5;
    ctx.lineWidth = u * 0.01;
    ctx.strokeRect(W / 2 - (u * 0.6 - ring), H / 2 - (u * 0.6 - ring), (u * 0.6 - ring) * 2, (u * 0.6 - ring) * 2);
    ctx.restore();
    // Black out just before the drop.
    if (b > end - 0.5) this.flash(1, "#000");
    this.flash(clamp((b - (end - 1.5)) / 1) * 0.4);
  }

  private chorus(b: number, section: Section) {
    const { ctx, W, H, u } = this;
    const end = section.bars * 4;
    // One cut per beat, then per half beat for the last two bars.
    const fast = end - 8;
    const cut = b < fast ? Math.floor(b) : fast + Math.floor((b - fast) * 2);
    const cutStart = b < fast ? Math.floor(b) : fast + Math.floor((b - fast) * 2) / 2;
    const cutLen = b < fast ? 1 : 0.5;
    const local = clamp((b - cutStart) / cutLen);
    const rand = seededRandom(this.script.seed + cut * 101);
    const keys = this.script.montage;
    const img = keys.length ? this.images.get(keys[cut % keys.length]!) : undefined;
    const kick = pulse(b, 0.18);

    ctx.save();
    this.shake(kick * 0.012, b);
    const grid = cut >= 16 && cut < 20;
    if (grid) {
      // Kaleidoscope: a 3×3 grid that lights up on eighths.
      const n = 3;
      const cw = W / n;
      const chh = H / n;
      const lit = Math.floor((b - 16) * 2);
      for (let i = 0; i < n * n; i++) {
        const tile = this.images.get(keys[(cut + i * 5) % Math.max(1, keys.length)] ?? "");
        ctx.save();
        ctx.globalAlpha = i <= lit ? 1 : 0.25;
        this.cover(tile, (i % n) * cw + 3, Math.floor(i / n) * chh + 3, cw - 6, chh - 6, 1.1 - (i === lit % 9 ? kick * 0.08 : 0));
        ctx.restore();
      }
    } else {
      const tilt = (rand() - 0.5) * 0.12;
      const zoom = 1.18 - easeOut(local) * 0.16;
      ctx.translate(W / 2, H / 2);
      ctx.rotate(tilt);
      ctx.translate(-W / 2, -H / 2);
      const pan = (rand() - 0.5) * 0.8;
      this.cover(img, -W * 0.08, -H * 0.08, W * 1.16, H * 1.16, zoom, pan, (rand() - 0.5) * 0.6);
      // RGB-split ghosts on the cut.
      if (local < 0.5 && img) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (0.5 - local) * 0.5;
        const off = u * 0.025;
        this.cover(img, -W * 0.08 + off, -H * 0.08, W * 1.16, H * 1.16, zoom, pan);
        this.cover(img, -W * 0.08 - off, -H * 0.08, W * 1.16, H * 1.16, zoom, pan);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();

    if (cut % 4 === 3 && !grid) this.speedLines(W / 2, H / 2, "#fff", 0.35 * (1 - local), cut * 13, 120);

    // Genre slams every two bars.
    const slam = this.script.slams[Math.floor(b / 8) % Math.max(1, this.script.slams.length)];
    const slamLocal = b % 8;
    if (slam && slamLocal < 3 && !grid) {
      const s = 1 + 2.2 * (1 - easeOut(clamp(slamLocal / 0.3)));
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-0.08);
      ctx.scale(s, s);
      this.text(slam, 0, 0, {
        size: u * 0.17,
        weight: 900,
        skew: -0.2,
        stroke: "#000",
        strokeWidth: u * 0.02,
        color: this.accent,
        maxWidth: W * 0.92,
        alpha: clamp((3 - slamLocal) / 0.4),
      });
      ctx.restore();
    }
    // The opening's title flashes in the last bar.
    if (b > end - 4) {
      this.text(this.script.title, W / 2, H * 0.5, {
        size: u * 0.1,
        weight: 900,
        skew: -0.15,
        stroke: "#000",
        strokeWidth: u * 0.016,
        maxWidth: W * 0.9,
        maxLines: 3,
        alpha: pulse(b, 0.35),
      });
    }
    // Downbeat flashes.
    this.flash(b % 4 < 1 ? pulse(b, 0.12) * 0.55 : 0);
    if (b < 0.4) this.flash(1 - b / 0.4);
  }

  private outro(section: Section, b: number, total: number) {
    const { ctx, W, H, u } = this;
    const hero = this.script.cast[0];
    const img = hero ? this.images.get(hero.key) : undefined;
    // Backdrop: the reference cover, huge and dark, slowly zooming.
    ctx.save();
    ctx.globalAlpha = 0.35;
    this.cover(img, 0, 0, W, H, 1.25 + b * 0.01);
    ctx.restore();
    const glow = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, u * 0.8);
    glow.addColorStop(0, `${this.accent}55`);
    glow.addColorStop(1, "rgba(5,5,10,0.9)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const enter = easeOut(clamp(b / 0.5));
    const s = 1 + (1 - enter) * 1.5;
    ctx.save();
    ctx.translate(W / 2, H * 0.47);
    ctx.scale(s, s);
    const h = this.text(this.script.title, 0, 0, {
      size: u * 0.12,
      weight: 900,
      skew: -0.15,
      stroke: "#000",
      strokeWidth: u * 0.018,
      shadow: this.accent,
      maxWidth: W * 0.88,
      maxLines: 3,
      alpha: enter,
    });
    ctx.restore();
    this.text(this.script.kicker, W / 2, H * 0.47 - h / 2 - u * 0.09, { size: u * 0.09, color: this.accent, alpha: enter, weight: 900 });
    // Underline that draws itself.
    const line = easeInOut(clamp((b - 0.3) / 1.2));
    ctx.fillStyle = this.accent;
    ctx.fillRect(W / 2 - (W * 0.35 * line), H * 0.47 + h / 2 + u * 0.03, W * 0.7 * line, u * 0.012);
    this.text(this.script.subtitle, W / 2, H * 0.47 + h / 2 + u * 0.09, {
      size: u * 0.04,
      weight: 700,
      letterSpacing: 0.12,
      maxWidth: W * 0.9,
      alpha: easeOut(clamp((b - 0.8) / 0.8)),
    });
    this.text("OPENING GÉNÉRÉ PAR ANISYNC", W / 2, H * 0.9, {
      size: u * 0.028,
      weight: 600,
      letterSpacing: 0.3,
      color: "rgba(255,255,255,0.6)",
      alpha: easeOut(clamp((b - 3) / 1.5)),
    });
    this.letterbox(easeOut(clamp((b - 2) / 2)));
    this.flash(clamp(1 - b / 0.35));
    // Fade to black after the end.
    const after = b - (total - section.startBar * 4);
    if (after > 0) this.flash(clamp(after / 2), "#000");
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  if (maxLines <= 1) return [text];
  // Plain spaces only: non-breaking ones keep "NOAH !" together.
  const words = text.split(/ +/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** "1 234" counting up: keeps the format, scales the digits. Non-numbers appear as they are. */
export function countUp(value: string, progress: number): string {
  const digits = value.replace(/[\s  ]/g, "");
  if (!/^\d+$/.test(digits)) return value;
  const n = Math.round(Number(digits) * clamp(progress));
  return new Intl.NumberFormat("fr-FR").format(n);
}

export type { CastMember };
