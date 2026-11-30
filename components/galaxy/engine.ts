/**
 * The 3D galaxy: every anime of my list as a cover floating in space, drawn with three.js.
 * One instanced draw call per cover atlas, billboarded in the vertex shader; positions are animated
 * on the CPU (mode morphs, orbits, gravity) and streamed to the GPU each frame.
 */
import * as THREE from "three";
import {
  COVER_RATIO,
  hashString,
  layoutFor,
  rng,
  tunnelLength,
  type GalaxyItem,
  type GalaxyMode,
  type Layout,
} from "@/lib/galaxy";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const BG = new THREE.Color("#03040a");
const CELL_W = 128;
const CELL_H = 192;
const ATLAS = 2048;
const COLS = Math.floor(ATLAS / CELL_W);
const ROWS = Math.floor(ATLAS / CELL_H);
const PER_ATLAS = COLS * ROWS;
const MORPH_S = 1.7;
const LOAD_CONCURRENCY = 8;

export interface EngineOptions {
  reducedMotion: boolean;
  /** Same-origin URL of a cover (WebGL needs CORS-clean images). */
  coverUrl: (url: string) => string;
  genreLabel: (genre: string) => string;
  onSelect: (index: number | null) => void;
  /** Covers loaded so far, for the loading indicator */
  onProgress?: (loaded: number, total: number) => void;
}

interface View {
  target: THREE.Vector3;
  theta: number;
  phi: number;
  radius: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function colorOf(hex: string | null, key: string): THREE.Color {
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) return new THREE.Color(hex);
  // No colour from AniList: a stable hue from the key.
  return new THREE.Color().setHSL((hashString(key) % 360) / 360, 0.55, 0.6);
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const COVER_VERT = /* glsl */ `
attribute vec3 aPos;
attribute float aSize;
attribute vec4 aUv;
attribute vec3 aColor;
attribute float aBirth;
attribute float aDim;
attribute float aSel;
uniform float uReveal;
uniform float uFlash;
uniform float uIntro;
uniform float uFocus;
uniform vec2 uFogRange;
varying vec2 vUv;
varying vec2 vLocal;
varying vec3 vColor;
varying float vFlash;
varying float vDim;
varying float vSel;
varying float vFog;
void main() {
  float age = uReveal - aBirth;
  float shown = step(-0.00001, age);
  float flash = uFlash * shown * (1.0 - smoothstep(0.0, 0.035, age));
  float grow = shown * mix(1.0, smoothstep(0.0, 0.012, age), uFlash);
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float s = aSize * grow * uIntro * (1.0 + 0.9 * flash) * (1.0 + 0.35 * aSel);
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
  vLocal = uv;
  vUv = aUv.xy + uv * aUv.zw;
  vColor = aColor;
  vFlash = flash;
  vDim = max(aDim, uFocus * (1.0 - aSel) * 0.55);
  vSel = aSel;
  vFog = smoothstep(uFogRange.x, uFogRange.y, -mv.z);
}`;

const COVER_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uBg;
varying vec2 vUv;
varying vec2 vLocal;
varying vec3 vColor;
varying float vFlash;
varying float vDim;
varying float vSel;
varying float vFog;
void main() {
  vec2 p = (vLocal - 0.5) * vec2(1.0, ${COVER_RATIO.toFixed(1)});
  vec2 q = abs(p) - vec2(0.5 - 0.07, ${(COVER_RATIO / 2).toFixed(2)} - 0.07);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.07;
  if (d > 0.0) discard;
  vec3 col = texture2D(uMap, vUv).rgb;
  float rim = smoothstep(-0.045 - 0.03 * vSel, 0.0, d);
  col = mix(col, vColor * 1.5 + 0.12, rim * (0.6 + 0.4 * vSel));
  col *= 1.0 - 0.72 * vDim;
  col = mix(col, vec3(1.0), vFlash * 0.85);
  col = mix(col, uBg, vFog * 0.9);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const GLOW_VERT = /* glsl */ `
attribute float aGlow;
attribute vec3 aColor;
attribute float aBirth;
attribute float aPulse;
uniform float uReveal;
uniform float uTime;
uniform float uIntro;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float shown = step(-0.00001, uReveal - aBirth);
  float pulse = 1.0 + aPulse * 0.28 * sin(uTime * 2.6 + position.x * 0.7);
  gl_PointSize = min(aGlow * pulse * uScale * uIntro * shown / max(-mv.z, 0.1), 320.0);
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  vAlpha = 1.0 - smoothstep(180.0, 480.0, -mv.z);
}`;

const GLOW_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(1.0 - d, 0.0), 2.2) * vAlpha;
  gl_FragColor = vec4(vColor * a, a);
  #include <colorspace_fragment>
}`;

const DUST_VERT = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
uniform float uScale;
uniform float uOpacity;
uniform float uTime;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(aSize * uScale / max(-mv.z, 0.1), 14.0);
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  float twinkle = 0.75 + 0.25 * sin(uTime * 1.7 + position.x * 13.0 + position.z * 7.0);
  vAlpha = uOpacity * twinkle;
}`;

const DUST_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(1.0 - d, 0.0), 1.6) * vAlpha;
  gl_FragColor = vec4(vColor * a, a);
  #include <colorspace_fragment>
}`;

const LINK_VERT = /* glsl */ `
attribute float aT;
attribute float aBirth;
uniform float uReveal;
varying float vT;
varying float vShown;
void main() {
  vT = aT;
  vShown = step(-0.00001, uReveal - aBirth);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const LINK_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
varying float vT;
varying float vShown;
void main() {
  // A spark runs from the first season to the next.
  float spark = smoothstep(0.12, 0.0, abs(fract(uTime * 0.35) - vT));
  float a = (0.28 + 0.9 * spark) * uOpacity * vShown;
  gl_FragColor = vec4(uColor * a, a);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------------------
// Small textures
// ---------------------------------------------------------------------------

function radialTexture(inner: string, outer: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function textSprite(text: string, options: { size: number; color?: string; weight?: number; sub?: string }): THREE.Sprite {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = `${options.weight ?? 700} 96px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  g.font = font;
  const w = Math.ceil(Math.max(g.measureText(text).width, options.sub ? g.measureText(options.sub).width * 0.5 : 0)) + 80;
  const h = options.sub ? 190 : 140;
  c.width = w;
  c.height = h;
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = options.color ?? "#9fb8ff";
  g.shadowBlur = 28;
  g.fillStyle = "#ffffff";
  g.fillText(text, w / 2, 70);
  if (options.sub) {
    g.font = `500 48px ui-sans-serif, system-ui, sans-serif`;
    g.shadowBlur = 12;
    g.fillStyle = "rgba(255,255,255,0.72)";
    g.fillText(options.sub, w / 2, 150);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
  sprite.scale.set((options.size * w) / h, options.size, 1);
  return sprite;
}

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      const uniforms = (m as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
      m.dispose();
    }
  });
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

interface AtlasPage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  dirty: boolean;
  indices: number[];
  geometry: THREE.InstancedBufferGeometry;
  mesh: THREE.Mesh;
}

export class GalaxyEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly items: readonly GalaxyItem[];
  private readonly opts: EngineOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 3000);
  private readonly world = new THREE.Group();
  private readonly n: number;

  // Per item state
  private readonly pos: Float32Array;
  private readonly size: Float32Array;
  private readonly from: Float32Array;
  private readonly fromSize: Float32Array;
  private readonly delay: Float32Array;
  private readonly vel: Float32Array;
  private readonly birth: Float32Array;
  private readonly colors: THREE.Color[];
  private readonly active: boolean[];

  private layout: Layout;
  private mode: GalaxyMode = "galaxy";
  private morphStart = -1;
  private gravityStart = -1;
  private gravityFloor = -20;
  private selected: number | null = null;
  private time = 0;
  private last = 0;
  private raf = 0;
  private disposed = false;
  private spin = 0;

  // Layers
  private readonly pages: AtlasPage[] = [];
  private readonly coverUniforms = {
    uReveal: { value: 1.001 },
    uFlash: { value: 0 },
    uIntro: { value: 0 },
    uFocus: { value: 0 },
    uFogRange: { value: new THREE.Vector2(150, 460) },
    uBg: { value: BG.clone() },
  };
  private glow!: THREE.Points;
  private glowPos!: THREE.BufferAttribute;
  private readonly glowUniforms = {
    uReveal: this.coverUniforms.uReveal,
    uIntro: this.coverUniforms.uIntro,
    uTime: { value: 0 },
    uScale: { value: 300 },
  };
  private dust!: THREE.Points;
  private readonly dustUniforms = { uScale: { value: 300 }, uOpacity: { value: 1 }, uTime: this.glowUniforms.uTime };
  private stars!: THREE.Points;
  private warp!: THREE.LineSegments;
  private warpSpeed = 0;
  private links: Array<[number, number]> = [];
  private linkLines: THREE.LineSegments | null = null;
  private readonly linkUniforms = {
    uTime: this.glowUniforms.uTime,
    uReveal: this.coverUniforms.uReveal,
    uOpacity: { value: 1 },
    uColor: { value: new THREE.Color("#8fb4ff") },
  };
  private nebulae = new THREE.Group();
  private markers = new THREE.Group();
  private fading: Array<{ group: THREE.Group; to: number }> = [];
  private core!: THREE.Sprite;

  // Camera
  private view: View;
  private flight: { from: View; to: View; start: number; duration: number } | null = null;
  private velTheta = 0;
  private velPhi = 0;
  private tilt = { x: 0, y: 0, sx: 0, sy: 0 };
  private idleSince = 0;
  private tunnelLen = 0;

  // Input
  private pointers = new Map<number, { x: number; y: number; startX: number; startY: number; t: number }>();
  private pinchDist = 0;
  private readonly resizeObserver: ResizeObserver;

  // Loading
  private loaded = 0;
  private queue: number[] = [];
  private inFlight = 0;
  private lastUpload = 0;

  constructor(canvas: HTMLCanvasElement, items: readonly GalaxyItem[], births: Float32Array, opts: EngineOptions) {
    this.canvas = canvas;
    this.items = items;
    this.opts = opts;
    this.n = items.length;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = BG;
    this.scene.add(this.world);
    this.scene.add(this.camera);

    this.pos = new Float32Array(this.n * 3);
    this.size = new Float32Array(this.n);
    this.from = new Float32Array(this.n * 3);
    this.fromSize = new Float32Array(this.n);
    this.delay = new Float32Array(this.n);
    this.vel = new Float32Array(this.n * 3);
    this.birth = births;
    this.colors = items.map((item) => colorOf(item.color, item.key));
    this.active = items.map((item) => item.status === "watching" || item.status === "rewatching");
    for (let i = 0; i < this.n; i++) this.delay[i] = rng(hashString(item(items, i).key) ^ 0x9e37)() * 0.38;

    this.layout = layoutFor("galaxy", items);
    this.pos.set(this.layout.positions);
    this.size.set(this.layout.sizes);
    const f = this.layout.focus;
    this.view = {
      target: new THREE.Vector3(...f.target),
      theta: 0.6,
      phi: f.elevation,
      radius: opts.reducedMotion ? f.distance : f.distance * 2.4,
    };

    this.buildStars();
    this.buildWarp();
    this.buildDust();
    this.buildCovers();
    this.buildGlow();
    this.world.add(this.nebulae, this.markers);
    this.buildNebulae();
    this.startLoading();

    if (opts.reducedMotion) {
      this.coverUniforms.uIntro.value = 1;
    } else {
      this.warpSpeed = 1;
      this.flyTo(this.homeView(), 2.6, 0.35);
    }

    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  setMode(mode: GalaxyMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.select(null);
    this.layout = layoutFor(mode, this.items);
    this.tunnelLen = mode === "tunnel" ? tunnelLength(this.n) : 0;
    this.startMorph();
    this.buildNebulae();
    this.buildMarkers();
    this.dustTarget = mode === "galaxy" ? 1 : mode === "tunnel" ? 0 : 0.25;
    this.flyTo(this.homeView(), 1.9);
  }

  setLinks(links: Array<[number, number]>) {
    this.links = links;
    if (this.linkLines) {
      this.world.remove(this.linkLines);
      disposeObject(this.linkLines);
      this.linkLines = null;
    }
    if (links.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    const segments = 12;
    const count = links.length * segments * 2;
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const t = new Float32Array(count);
    const b = new Float32Array(count);
    links.forEach(([a, c], l) => {
      const birthMax = Math.max(this.birth[a] ?? 0, this.birth[c] ?? 0);
      for (let s = 0; s < segments; s++) {
        const k = (l * segments + s) * 2;
        t[k] = s / segments;
        t[k + 1] = (s + 1) / segments;
        b[k] = b[k + 1] = birthMax;
      }
    });
    geometry.setAttribute("aT", new THREE.BufferAttribute(t, 1));
    geometry.setAttribute("aBirth", new THREE.BufferAttribute(b, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: LINK_VERT,
      fragmentShader: LINK_FRAG,
      uniforms: this.linkUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.linkLines = new THREE.LineSegments(geometry, material);
    this.linkLines.frustumCulled = false;
    this.world.add(this.linkLines);
  }

  /** 0-1 along my history; `flash` makes newly revealed covers pop. */
  setReveal(value: number, flash: boolean) {
    this.coverUniforms.uReveal.value = value >= 1 ? 1.001 : value;
    this.coverUniforms.uFlash.value = flash ? 1 : 0;
  }

  select(index: number | null) {
    if (this.selected === index) return;
    const prev = this.selected;
    this.selected = index;
    for (const i of [prev, index]) if (i !== null) this.writeSel(i, i === index ? 1 : 0);
    this.coverUniforms.uFocus.value = index === null ? 0 : 1;
    if (index !== null) this.flyTo(this.viewOf(index), 1.3);
    this.opts.onSelect(index);
  }

  recenter() {
    this.select(null);
    this.flyTo(this.homeView(), 1.4);
  }

  /** Everything falls to the floor, bounces, then flies back into place. */
  gravity() {
    if (this.gravityStart >= 0) return;
    this.select(null);
    this.morphStart = -1;
    let minY = Infinity;
    for (let i = 0; i < this.n; i++) minY = Math.min(minY, this.pos[i * 3 + 1]!);
    this.gravityFloor = this.mode === "tunnel" ? -TUNNEL_FLOOR : minY - 14;
    for (let i = 0; i < this.n; i++) {
      const rand = rng(hashString(item(this.items, i).key) ^ 0x5bd1);
      this.vel[i * 3] = (rand() - 0.5) * 9;
      this.vel[i * 3 + 1] = 4 + rand() * 10;
      this.vel[i * 3 + 2] = (rand() - 0.5) * 9;
    }
    this.gravityStart = this.time;
  }

  /** Device tilt in radians (gyroscope parallax). */
  setTilt(x: number, y: number) {
    this.tilt.x = clamp(x, -0.5, 0.5);
    this.tilt.y = clamp(y, -0.35, 0.35);
  }

  /** PNG of the current view with a small caption. */
  async capture(caption: string): Promise<Blob | null> {
    this.render();
    const src = this.renderer.domElement;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const g = out.getContext("2d")!;
    g.drawImage(src, 0, 0);
    const scale = out.width / 1200;
    g.font = `600 ${Math.round(34 * scale)}px ui-sans-serif, system-ui, sans-serif`;
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.shadowColor = "rgba(120,150,255,0.9)";
    g.shadowBlur = 18 * scale;
    g.textBaseline = "bottom";
    g.fillText(caption, 36 * scale, out.height - 32 * scale);
    return new Promise((resolve) => out.toBlob(resolve, "image/png"));
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
    disposeObject(this.scene);
    this.renderer.dispose();
  }

  // -------------------------------------------------------------------------
  // Building
  // -------------------------------------------------------------------------

  private buildStars() {
    const count = 5000;
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    const c = new Float32Array(count * 3);
    const rand = rng(42);
    const tint = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = 700 + rand() * 900;
      const k = Math.sqrt(1 - u * u);
      p.set([Math.cos(a) * k * r, u * r, Math.sin(a) * k * r], i * 3);
      s[i] = 1.2 + rand() ** 4 * 7;
      tint.setHSL(0.55 + rand() * 0.2, 0.5, 0.75 + rand() * 0.25);
      c.set([tint.r, tint.g, tint.b], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(p, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(s, 1));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(c, 3));
    const material = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: { uScale: { value: 900 }, uOpacity: { value: 0.9 }, uTime: this.glowUniforms.uTime },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(geometry, material);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  /** Hyperspace streaks, attached to the camera. */
  private buildWarp() {
    const count = 700;
    const p = new Float32Array(count * 6);
    const rand = rng(7);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 3 + rand() * 60;
      const z = -rand() * 400;
      p.set([Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(p, 3));
    const material = new THREE.LineBasicMaterial({
      color: new THREE.Color("#bcd2ff"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.warp = new THREE.LineSegments(geometry, material);
    this.warp.frustumCulled = false;
    this.camera.add(this.warp);
  }

  private dustTarget = 1;

  /** Spiral arms of glowing dust, so it reads as a galaxy before any cover loads. */
  private buildDust() {
    const count = 14000;
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    const c = new Float32Array(count * 3);
    const rand = rng(1234);
    const warm = new THREE.Color("#ffd29a");
    const blue = new THREE.Color("#5f7bff");
    const pink = new THREE.Color("#d36bff");
    const tmp = new THREE.Color();
    const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
    for (let i = 0; i < count; i++) {
      const arm = i % 2;
      const r = 2 + rand() ** 0.7 * 98;
      const spread = 0.25 + r * 0.004;
      const a = arm * Math.PI + (r - 22) * 0.1278 + gauss() * spread;
      const y = gauss() * (1.6 - r * 0.009) * (r < 10 ? 2.2 : 1);
      p.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
      const k = clamp(r / 90, 0, 1);
      tmp.copy(warm).lerp(rand() > 0.5 ? blue : pink, k);
      c.set([tmp.r, tmp.g, tmp.b], i * 3);
      s[i] = (r < 12 ? 2.6 : 1.4) + rand() * 1.8;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(p, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(s, 1));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(c, 3));
    const material = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: this.dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dust = new THREE.Points(geometry, material);
    this.dust.frustumCulled = false;
    this.world.add(this.dust);

    this.core = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: radialTexture("rgba(255,226,180,0.95)", "rgba(255,180,120,0)"),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.core.scale.set(26, 26, 1);
    this.world.add(this.core);
  }

  private buildCovers() {
    const base = new THREE.PlaneGeometry(1, COVER_RATIO);
    const pages = Math.ceil(this.n / PER_ATLAS);
    for (let p = 0; p < pages; p++) {
      const indices: number[] = [];
      for (let i = p * PER_ATLAS; i < Math.min(this.n, (p + 1) * PER_ATLAS); i++) indices.push(i);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = ATLAS;
      const ctx = canvas.getContext("2d")!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      texture.minFilter = THREE.LinearMipmapLinearFilter;

      const geometry = new THREE.InstancedBufferGeometry();
      geometry.index = base.index;
      geometry.setAttribute("position", base.getAttribute("position"));
      geometry.setAttribute("uv", base.getAttribute("uv"));
      const k = indices.length;
      const aPos = new THREE.InstancedBufferAttribute(new Float32Array(k * 3), 3);
      aPos.setUsage(THREE.DynamicDrawUsage);
      const aSize = new THREE.InstancedBufferAttribute(new Float32Array(k), 1);
      aSize.setUsage(THREE.DynamicDrawUsage);
      const aUv = new THREE.InstancedBufferAttribute(new Float32Array(k * 4), 4);
      const aColor = new THREE.InstancedBufferAttribute(new Float32Array(k * 3), 3);
      const aBirth = new THREE.InstancedBufferAttribute(new Float32Array(k), 1);
      const aDim = new THREE.InstancedBufferAttribute(new Float32Array(k), 1);
      const aSel = new THREE.InstancedBufferAttribute(new Float32Array(k), 1);
      indices.forEach((index, slot) => {
        const col = slot % COLS;
        const row = Math.floor(slot / COLS);
        const inset = 2 / ATLAS;
        // Canvas y goes down, texture v goes up (flipY).
        aUv.setXYZW(
          slot,
          (col * CELL_W) / ATLAS + inset,
          1 - ((row + 1) * CELL_H) / ATLAS + inset,
          CELL_W / ATLAS - inset * 2,
          CELL_H / ATLAS - inset * 2,
        );
        const color = this.colors[index]!;
        aColor.setXYZ(slot, color.r, color.g, color.b);
        aBirth.setX(slot, this.birth[index] ?? 0);
        const status = item(this.items, index).status;
        aDim.setX(slot, status === "dropped" ? 0.7 : status === "plan_to_watch" ? 0.4 : 0);
        this.paintPlaceholder(ctx, slot, index);
      });
      for (const [name, attr] of Object.entries({ aPos, aSize, aUv, aColor, aBirth, aDim, aSel })) geometry.setAttribute(name, attr);
      geometry.instanceCount = k;

      const material = new THREE.ShaderMaterial({
        vertexShader: COVER_VERT,
        fragmentShader: COVER_FRAG,
        uniforms: { ...this.coverUniforms, uMap: { value: texture } },
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.world.add(mesh);
      this.pages.push({ canvas, ctx, texture, dirty: true, indices, geometry, mesh });
    }
  }

  private paintPlaceholder(ctx: CanvasRenderingContext2D, slot: number, index: number) {
    const x = (slot % COLS) * CELL_W;
    const y = Math.floor(slot / COLS) * CELL_H;
    const color = `#${this.colors[index]!.getHexString(THREE.SRGBColorSpace)}`;
    const grad = ctx.createLinearGradient(x, y, x + CELL_W, y + CELL_H);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "#0b0d18");
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, CELL_W, CELL_H);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "600 15px ui-sans-serif, system-ui, sans-serif";
    ctx.textBaseline = "top";
    const words = item(this.items, index).title.split(/\s+/);
    let line = "";
    let ly = y + 12;
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > CELL_W - 20 && line) {
        ctx.fillText(line, x + 10, ly);
        ly += 19;
        line = word;
        if (ly > y + CELL_H - 30) break;
      } else line = next;
    }
    if (ly <= y + CELL_H - 30) ctx.fillText(line, x + 10, ly);
  }

  private buildGlow() {
    const geometry = new THREE.BufferGeometry();
    this.glowPos = new THREE.BufferAttribute(new Float32Array(this.n * 3), 3);
    this.glowPos.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", this.glowPos);
    const glow = new Float32Array(this.n);
    const pulse = new Float32Array(this.n);
    const color = new Float32Array(this.n * 3);
    const birth = new Float32Array(this.n);
    this.items.forEach((it, i) => {
      const score = it.score ?? 0;
      const active = this.active[i]!;
      glow[i] = active ? 4.5 : score >= 7 ? (score - 6) * 1.7 : 0;
      pulse[i] = score >= 10 || active ? 1 : 0;
      const c = this.colors[i]!;
      color.set([c.r, c.g, c.b], i * 3);
      birth[i] = this.birth[i] ?? 0;
    });
    geometry.setAttribute("aGlow", new THREE.BufferAttribute(glow, 1));
    geometry.setAttribute("aPulse", new THREE.BufferAttribute(pulse, 1));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
    geometry.setAttribute("aBirth", new THREE.BufferAttribute(birth, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      uniforms: this.glowUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glow = new THREE.Points(geometry, material);
    this.glow.frustumCulled = false;
    // Drawn before the covers so they sit on top of their halo.
    this.glow.renderOrder = -1;
    this.world.add(this.glow);
  }

  private fadeOut(group: THREE.Group) {
    this.fading = this.fading.filter((f) => f.group !== group);
    this.fading.push({ group, to: 0 });
  }

  private replaceGroup(kind: "nebulae" | "markers"): THREE.Group {
    const old = this[kind];
    this.fadeOut(old);
    const next = new THREE.Group();
    this.world.add(next);
    this[kind] = next;
    this.fading.push({ group: next, to: 1 });
    return next;
  }

  private buildNebulae() {
    const group = this.replaceGroup("nebulae");
    for (const cluster of this.layout.clusters) {
      const members = this.items
        .map((it, i) => ({ it, i }))
        .filter(({ it }) => (cluster.genre ? it.genres.includes(cluster.genre) : true))
        .slice(0, 60);
      const avg = new THREE.Color(0, 0, 0);
      for (const { i } of members) avg.add(this.colors[i]!);
      if (members.length) avg.multiplyScalar(1 / members.length);
      const hsl = { h: 0, s: 0, l: 0 };
      avg.getHSL(hsl);
      const tint = new THREE.Color().setHSL(hsl.h, Math.max(0.55, hsl.s), 0.55);
      const css = `#${tint.getHexString(THREE.SRGBColorSpace)}`;
      const nebula = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: radialTexture(`${css}88`, `${css}00`),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          opacity: 0,
        }),
      );
      nebula.userData.max = 0.55;
      nebula.position.set(...cluster.center);
      nebula.scale.set(cluster.radius * 3.4, cluster.radius * 3.4, 1);
      group.add(nebula);
      const label = textSprite(cluster.genre ? this.opts.genreLabel(cluster.genre) : "Le reste", {
        size: 3.2,
        color: css,
        sub: `${cluster.count} anime`,
      });
      label.userData.max = 0.95;
      label.position.set(cluster.center[0], cluster.radius * 0.55 + 5, cluster.center[2]);
      group.add(label);
    }
    if (this.mode === "galaxy" && this.n > 0) {
      const watching = this.active.filter(Boolean).length;
      if (watching) {
        const core = textSprite("En cours", { size: 2.6, color: "#ffd29a", sub: `${watching} anime` });
        core.userData.max = 0.9;
        core.position.set(0, 9, 0);
        group.add(core);
      }
    }
  }

  private buildMarkers() {
    const group = this.replaceGroup("markers");
    for (const marker of this.layout.markers) {
      const sprite = textSprite(marker.label, { size: this.mode === "tunnel" ? 1.7 : 4.5, color: "#7aa2ff", weight: 800 });
      sprite.userData.max = 0.9;
      sprite.position.set(...marker.position);
      group.add(sprite);
    }
  }

  // -------------------------------------------------------------------------
  // Cover loading (progressive, into the atlases)
  // -------------------------------------------------------------------------

  private startLoading() {
    // Nearest to the start view first: the core, then outwards.
    this.queue = this.items
      .map((it, i) => ({ i, d: Math.hypot(this.pos[i * 3]!, this.pos[i * 3 + 2]!), has: Boolean(it.cover) }))
      .filter((x) => x.has)
      .sort((a, b) => a.d - b.d)
      .map((x) => x.i);
    for (let k = 0; k < LOAD_CONCURRENCY; k++) this.loadNext();
  }

  private loadNext(): void {
    if (this.disposed) return;
    const index = this.queue.shift();
    if (index === undefined) return;
    const url = item(this.items, index).cover;
    if (!url) {
      this.loadNext();
      return;
    }
    this.inFlight++;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      this.drawCover(index, img);
      this.done();
    };
    img.onerror = () => this.done();
    img.src = this.opts.coverUrl(url);
  }

  private done() {
    this.inFlight--;
    this.loaded++;
    this.opts.onProgress?.(this.loaded, this.queueTotal());
    this.loadNext();
  }

  private queueTotal() {
    return this.items.filter((it) => it.cover).length;
  }

  private drawCover(index: number, img: HTMLImageElement) {
    if (this.disposed) return;
    const page = this.pages[Math.floor(index / PER_ATLAS)];
    if (!page) return;
    const slot = index % PER_ATLAS;
    const x = (slot % COLS) * CELL_W;
    const y = Math.floor(slot / COLS) * CELL_H;
    // object-fit: cover
    const ratio = Math.max(CELL_W / img.naturalWidth, CELL_H / img.naturalHeight);
    const w = img.naturalWidth * ratio;
    const h = img.naturalHeight * ratio;
    page.ctx.save();
    page.ctx.beginPath();
    page.ctx.rect(x, y, CELL_W, CELL_H);
    page.ctx.clip();
    page.ctx.drawImage(img, x + (CELL_W - w) / 2, y + (CELL_H - h) / 2, w, h);
    page.ctx.restore();
    page.dirty = true;
  }

  // -------------------------------------------------------------------------
  // Motion
  // -------------------------------------------------------------------------

  private startMorph() {
    this.gravityStart = -1;
    this.from.set(this.pos);
    this.fromSize.set(this.size);
    this.morphStart = this.time;
  }

  private homeView(): View {
    const f = this.layout.focus;
    // Narrow (portrait) screens need to step back to fit the tower and the globe.
    const fit = this.mode === "helix" || this.mode === "sphere" ? Math.max(1, 0.8 / Math.max(this.camera.aspect, 0.1)) : 1;
    return {
      target: new THREE.Vector3(...f.target),
      theta: this.mode === "tunnel" ? 0 : this.view.theta,
      phi: f.elevation,
      radius: f.distance * fit,
    };
  }

  /** World position of an item (the world group spins in galaxy mode). */
  private worldPos(index: number, out = new THREE.Vector3()): THREE.Vector3 {
    out.set(this.pos[index * 3]!, this.pos[index * 3 + 1]!, this.pos[index * 3 + 2]!);
    return out.applyMatrix4(this.world.matrixWorld);
  }

  private viewOf(index: number): View {
    const p = this.worldPos(index);
    if (this.mode === "tunnel") {
      // Stand on the axis, a few steps before the cover, and look at it.
      const eye = new THREE.Vector3(0, 0, p.z + 5);
      const dir = p.clone().sub(eye).normalize();
      return { target: eye, theta: Math.atan2(-dir.x, -dir.z), phi: -Math.asin(dir.y), radius: 0.01 };
    }
    const s = (this.size[index] ?? 1) * 5.5;
    return { target: p, theta: this.view.theta, phi: clamp(this.view.phi, 0.05, 0.5), radius: s + 4 };
  }

  private flyTo(to: View, duration: number, startDelay = 0) {
    this.flight = {
      from: { ...this.view, target: this.view.target.clone() },
      to,
      start: this.time + startDelay,
      duration: this.opts.reducedMotion ? 0.001 : duration,
    };
    this.velTheta = this.velPhi = 0;
  }

  private writeSel(index: number, value: number) {
    const page = this.pages[Math.floor(index / PER_ATLAS)];
    if (!page) return;
    const attr = page.geometry.getAttribute("aSel") as THREE.InstancedBufferAttribute;
    attr.setX(index % PER_ATLAS, value);
    attr.needsUpdate = true;
  }

  private stepItems(dt: number) {
    const t = this.time;
    const L = this.layout;
    if (this.gravityStart >= 0) {
      const g = -38;
      const floor = this.gravityFloor;
      for (let i = 0; i < this.n; i++) {
        const k = i * 3;
        this.vel[k + 1] = this.vel[k + 1]! + g * dt;
        this.pos[k] = this.pos[k]! + this.vel[k]! * dt;
        this.pos[k + 1] = this.pos[k + 1]! + this.vel[k + 1]! * dt;
        this.pos[k + 2] = this.pos[k + 2]! + this.vel[k + 2]! * dt;
        const bottom = floor + (this.size[i]! * COVER_RATIO) / 2;
        if (this.pos[k + 1]! < bottom) {
          this.pos[k + 1] = bottom;
          this.vel[k + 1] = -this.vel[k + 1]! * 0.42;
          this.vel[k] = this.vel[k]! * 0.8;
          this.vel[k + 2] = this.vel[k + 2]! * 0.8;
        }
      }
      if (t - this.gravityStart > 3.2) this.startMorph();
      return;
    }
    if (this.morphStart >= 0) {
      const elapsed = t - this.morphStart;
      let running = false;
      for (let i = 0; i < this.n; i++) {
        const raw = clamp((elapsed - this.delay[i]!) / MORPH_S, 0, 1);
        if (raw < 1) running = true;
        const e = ease(raw);
        const k = i * 3;
        const fx = this.from[k]!;
        const fy = this.from[k + 1]!;
        const fz = this.from[k + 2]!;
        const tx = L.positions[k]!;
        const ty = L.positions[k + 1]!;
        const tz = L.positions[k + 2]!;
        const arc = Math.sin(Math.PI * e) * Math.min(18, Math.hypot(tx - fx, ty - fy, tz - fz) * 0.22);
        this.pos[k] = fx + (tx - fx) * e;
        this.pos[k + 1] = fy + (ty - fy) * e + arc;
        this.pos[k + 2] = fz + (tz - fz) * e;
        this.size[i] = this.fromSize[i]! + (L.sizes[i]! - this.fromSize[i]!) * e;
      }
      if (!running) this.morphStart = -1;
      return;
    }
    // At rest: what I am watching orbits the core.
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      if (this.mode === "galaxy" && this.active[i]) {
        const x = L.positions[k]!;
        const z = L.positions[k + 2]!;
        const a = t * 0.16;
        this.pos[k] = x * Math.cos(a) - z * Math.sin(a);
        this.pos[k + 2] = x * Math.sin(a) + z * Math.cos(a);
        this.pos[k + 1] = L.positions[k + 1]! + Math.sin(t * 0.9 + i) * 0.25;
      }
    }
  }

  private upload() {
    for (const page of this.pages) {
      const aPos = page.geometry.getAttribute("aPos") as THREE.InstancedBufferAttribute;
      const aSize = page.geometry.getAttribute("aSize") as THREE.InstancedBufferAttribute;
      const pa = aPos.array as Float32Array;
      const sa = aSize.array as Float32Array;
      page.indices.forEach((index, slot) => {
        pa[slot * 3] = this.pos[index * 3]!;
        pa[slot * 3 + 1] = this.pos[index * 3 + 1]!;
        pa[slot * 3 + 2] = this.pos[index * 3 + 2]!;
        sa[slot] = this.size[index]!;
      });
      aPos.needsUpdate = true;
      aSize.needsUpdate = true;
    }
    (this.glowPos.array as Float32Array).set(this.pos);
    this.glowPos.needsUpdate = true;

    if (this.linkLines) {
      const attr = this.linkLines.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const segments = 12;
      this.links.forEach(([a, b], l) => {
        const ax = this.pos[a * 3]!, ay = this.pos[a * 3 + 1]!, az = this.pos[a * 3 + 2]!;
        const bx = this.pos[b * 3]!, by = this.pos[b * 3 + 1]!, bz = this.pos[b * 3 + 2]!;
        const lift = Math.min(6, Math.hypot(bx - ax, by - ay, bz - az) * 0.18);
        for (let s = 0; s <= segments; s++) {
          const u = s / segments;
          const x = ax + (bx - ax) * u;
          const y = ay + (by - ay) * u + Math.sin(Math.PI * u) * lift;
          const z = az + (bz - az) * u;
          // Each inner point ends one segment and starts the next.
          if (s < segments) arr.set([x, y, z], (l * segments + s) * 6);
          if (s > 0) arr.set([x, y, z], (l * segments + s - 1) * 6 + 3);
        }
      });
      attr.needsUpdate = true;
    }

    // Atlases: at most four uploads a second while covers stream in.
    if (this.time - this.lastUpload > 0.25) {
      for (const page of this.pages) {
        if (page.dirty) {
          page.texture.needsUpdate = true;
          page.dirty = false;
        }
      }
      this.lastUpload = this.time;
    }
  }

  private stepCamera(dt: number) {
    const v = this.view;
    if (this.flight && this.time >= this.flight.start) {
      const f = this.flight;
      const e = ease(clamp((this.time - f.start) / f.duration, 0, 1));
      v.target.lerpVectors(f.from.target, f.to.target, e);
      let dTheta = f.to.theta - f.from.theta;
      dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
      v.theta = f.from.theta + dTheta * e;
      v.phi = f.from.phi + (f.to.phi - f.from.phi) * e;
      // Zoom on a log scale so long dollies feel even.
      v.radius = Math.exp(Math.log(f.from.radius) + (Math.log(f.to.radius) - Math.log(f.from.radius)) * e);
      if (e >= 1) this.flight = null;
    } else if (!this.flight) {
      // Keep the selected cover centred while it orbits.
      if (this.selected !== null && this.mode !== "tunnel" && this.gravityStart < 0) {
        v.target.lerp(this.worldPos(this.selected), Math.min(1, dt * 4));
      }
      v.theta += this.velTheta * dt;
      v.phi = clamp(v.phi + this.velPhi * dt, this.mode === "tunnel" ? -1.2 : -1.35, this.mode === "tunnel" ? 1.2 : 1.45);
      const damp = Math.exp(-dt * 3.2);
      this.velTheta *= damp;
      this.velPhi *= damp;
      // Idle: a slow cinematic drift (and a stroll down the tunnel).
      if (this.pointers.size === 0 && this.time - this.idleSince > 4 && !this.opts.reducedMotion) {
        if (this.mode === "tunnel") v.target.z = Math.max(v.target.z - dt * 2.2, -this.tunnelLen - 4);
        else if (this.selected === null) v.theta += dt * 0.035;
      }
    }
    // Gyroscope parallax, smoothed.
    this.tilt.sx += (this.tilt.x - this.tilt.sx) * Math.min(1, dt * 6);
    this.tilt.sy += (this.tilt.y - this.tilt.sy) * Math.min(1, dt * 6);
    const theta = v.theta + this.tilt.sx;
    const phi = clamp(v.phi + this.tilt.sy, -1.4, 1.5);
    const dir = new THREE.Vector3(Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta));
    if (this.mode === "tunnel") {
      this.camera.position.copy(v.target);
      this.camera.lookAt(v.target.clone().sub(dir));
    } else {
      this.camera.position.copy(v.target).addScaledVector(dir, v.radius);
      this.camera.lookAt(v.target);
    }
  }

  private stepWarp(dt: number) {
    const mat = this.warp.material as THREE.LineBasicMaterial;
    if (this.warpSpeed <= 0.001) {
      mat.opacity = 0;
      this.warp.visible = false;
      return;
    }
    this.warp.visible = true;
    const t = this.time;
    // Full speed, then a sharp brake as the galaxy comes into view.
    this.warpSpeed = t < 1.1 ? 1 : Math.max(0, 1 - (t - 1.1) / 0.9);
    const speed = 30 + this.warpSpeed * 520;
    const attr = this.warp.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 6) {
      let z = arr[i + 2]! + speed * dt;
      if (z > 0) z -= 400;
      arr[i + 2] = z;
      arr[i + 5] = z - this.warpSpeed * 38 - 0.5;
    }
    attr.needsUpdate = true;
    mat.opacity = this.warpSpeed * 0.9;
  }

  private stepFades(dt: number) {
    const k = Math.min(1, dt * 2.5);
    this.fading = this.fading.filter(({ group, to }) => {
      let settled = true;
      for (const child of group.children) {
        const mat = (child as THREE.Sprite).material as THREE.SpriteMaterial;
        const max = (child.userData.max as number | undefined) ?? 1;
        mat.opacity += (to * max - mat.opacity) * k;
        if (Math.abs(mat.opacity - to * max) > 0.01) settled = false;
      }
      if (settled && to === 0) {
        this.world.remove(group);
        disposeObject(group);
        return false;
      }
      return !settled;
    });
    const intro = this.coverUniforms.uIntro.value;
    const dust = this.dustUniforms.uOpacity;
    dust.value += (this.dustTarget * intro - dust.value) * k;
    // The core dims as the camera gets close, so it never blinds a close-up.
    const near = clamp((this.camera.position.length() - 12) / 50, 0, 1);
    (this.core.material as THREE.SpriteMaterial).opacity = (this.mode === "galaxy" ? 0.8 : 0.12) * intro * near;
    const fog = this.coverUniforms.uFogRange.value;
    const fogTo = this.mode === "tunnel" ? [18, 120] : [150, 460];
    fog.x += (fogTo[0]! - fog.x) * k;
    fog.y += (fogTo[1]! - fog.y) * k;
    this.linkUniforms.uOpacity.value += ((this.mode === "tunnel" ? 0.4 : 1) - this.linkUniforms.uOpacity.value) * k;
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) {
      this.last = now;
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.glowUniforms.uTime.value = this.time;
    if (!this.opts.reducedMotion) {
      const intro = clamp((this.time - 0.9) / 1.3, 0, 1);
      this.coverUniforms.uIntro.value = ease(intro);
    }
    // The whole galaxy turns, very slowly.
    if (this.mode === "galaxy" && this.selected === null) this.spin += dt * 0.012;
    this.world.rotation.y += (this.spin * (this.mode === "galaxy" ? 1 : 0) - this.world.rotation.y) * Math.min(1, dt * 2);
    this.world.updateMatrixWorld();
    this.stepItems(dt);
    this.stepCamera(dt);
    this.stepWarp(dt);
    this.stepFades(dt);
    this.upload();
    this.render();
  };

  private render() {
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 68 : 55;
    this.camera.updateProjectionMatrix();
    const scale = (h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.glowUniforms.uScale.value = scale * 0.9;
    this.dustUniforms.uScale.value = scale * 0.12;
    ((this.stars.material as THREE.ShaderMaterial).uniforms.uScale as { value: number }).value = scale * 0.9;
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  private pick(clientX: number, clientY: number): number | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const focal = rect.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const reveal = this.coverUniforms.uReveal.value;
    const p = new THREE.Vector3();
    const viewPos = new THREE.Vector3();
    let best: number | null = null;
    let bestDepth = Infinity;
    for (let i = 0; i < this.n; i++) {
      if ((this.birth[i] ?? 0) > reveal) continue;
      this.worldPos(i, p);
      viewPos.copy(p).applyMatrix4(this.camera.matrixWorldInverse);
      const depth = -viewPos.z;
      if (depth < 0.2) continue;
      p.project(this.camera);
      const sx = ((p.x + 1) / 2) * rect.width;
      const sy = ((1 - p.y) / 2) * rect.height;
      const half = ((this.size[i] ?? 1) * focal) / depth / 2;
      if (Math.abs(x - sx) <= half && Math.abs(y - sy) <= half * COVER_RATIO && depth < bestDepth) {
        best = i;
        bestDepth = depth;
      }
    }
    return best;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, t: performance.now() });
    this.idleSince = this.time;
    this.flight = this.flight && this.time < this.flight.start ? this.flight : null;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.idleSince = this.time;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (this.pinchDist > 0) this.zoom(this.pinchDist / dist);
      this.pinchDist = dist;
      return;
    }
    const h = this.canvas.clientHeight || 1;
    const sens = this.mode === "tunnel" ? 2.2 : 3.6;
    const dTheta = (-dx / h) * sens * (this.mode === "tunnel" ? -1 : 1);
    const dPhi = (dy / h) * sens * (this.mode === "tunnel" ? -1 : 1);
    this.view.theta += dTheta;
    this.view.phi = clamp(this.view.phi + dPhi, -1.35, 1.45);
    const dt = Math.max(1 / 120, 1 / 60);
    this.velTheta = dTheta / dt;
    this.velPhi = dPhi / dt;
  };

  private onPointerUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (!p) return;
    const moved = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
    if (moved < 8 && performance.now() - p.t < 400 && e.type === "pointerup") {
      this.velTheta = this.velPhi = 0;
      const hit = this.pick(e.clientX, e.clientY);
      if (hit !== null) this.select(hit);
      else if (this.selected !== null) this.select(null);
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.idleSince = this.time;
    this.zoom(Math.exp(e.deltaY * 0.0012));
  };

  /** factor > 1 moves away (or back down the tunnel). */
  private zoom(factor: number) {
    this.flight = null;
    if (this.mode === "tunnel") {
      this.view.target.z = clamp(this.view.target.z + Math.log(factor) * 40, -this.tunnelLen - 4, 14);
      return;
    }
    this.view.radius = clamp(this.view.radius * factor, 3, 420);
  }
}

const TUNNEL_FLOOR = 9;

function item(items: readonly GalaxyItem[], index: number): GalaxyItem {
  return items[index]!;
}
