"use client";

import * as React from "react";
import type { AccessoryId, Element, MoodId, Stage } from "@/lib/companion";
import { cn } from "@/lib/utils";

export const PALETTES: Record<Element, { light: string; main: string; dark: string; belly: string; accent: string }> = {
  flamme: { light: "#ffb36b", main: "#ff7a3d", dark: "#e0402c", belly: "#ffe1bd", accent: "#ffd23f" },
  astral: { light: "#b3a6ff", main: "#8a72ff", dark: "#5434d4", belly: "#e3ddff", accent: "#ffe27a" },
  petale: { light: "#ffd0e2", main: "#ff9cc2", dark: "#f0679b", belly: "#fff3f8", accent: "#7ed492" },
  ombre: { light: "#6676c9", main: "#3c4a99", dark: "#1d2357", belly: "#8fa0e6", accent: "#62f2ff" },
};

const STAGE_SCALE: Record<Stage, number> = { 0: 1, 1: 0.64, 2: 0.8, 3: 0.93, 4: 1 };

export interface CreatureProps {
  element: Element;
  secondary?: Element | null;
  stage: Stage;
  mood: MoodId;
  accessories?: readonly AccessoryId[];
  /** Egg only: how close it is to hatching (0-1), shows cracks */
  crack?: number;
  /** Change it to play the "pet" squish */
  petKey?: number;
  /** Plain shape, for locked evolutions and the evolution cinematic */
  silhouette?: "dark" | "light";
  className?: string;
  title?: string;
}

const STYLE = `
.cmp * { transform-box: view-box; }
.cmp-bob { animation: cmp-bob 2.8s ease-in-out infinite; transform-origin: 100px 182px; }
.cmp-sleep .cmp-bob { animation-duration: 4.5s; }
.cmp-blink { animation: cmp-blink 5s infinite; transform-origin: 100px 124px; }
.cmp-flicker { animation: cmp-flicker 0.9s ease-in-out infinite alternate; transform-origin: 100px 74px; }
.cmp-tail { animation: cmp-flicker 0.7s ease-in-out infinite alternate; transform-origin: 160px 170px; }
.cmp-wobble { animation: cmp-wobble 3.2s ease-in-out infinite; transform-origin: 100px 182px; }
.cmp-orbit { animation: cmp-orbit 7s linear infinite; transform-origin: 100px 128px; }
.cmp-sway { animation: cmp-sway 3s ease-in-out infinite; transform-origin: 100px 74px; }
.cmp-z { animation: cmp-z 2.6s ease-in infinite; opacity: 0; }
.cmp-z2 { animation-delay: 0.9s; }
.cmp-z3 { animation-delay: 1.8s; }
.cmp-rise { animation: cmp-rise 3.4s linear infinite; opacity: 0; }
.cmp-pet { animation: cmp-pet 0.55s cubic-bezier(.3,1.6,.5,1); transform-origin: 100px 182px; }
.cmp-twinkle { animation: cmp-twinkle 1.6s ease-in-out infinite alternate; transform-origin: center; }
@keyframes cmp-bob { 0%,100% { transform: scale(1.03, 0.97); } 50% { transform: scale(0.98, 1.03) translateY(-2px); } }
@keyframes cmp-blink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
@keyframes cmp-flicker { from { transform: scale(1, 1); } to { transform: scale(0.94, 1.08); } }
@keyframes cmp-wobble { 0%, 70%, 100% { transform: rotate(0); } 76% { transform: rotate(-5deg); } 82% { transform: rotate(4deg); } 88% { transform: rotate(-2deg); } }
@keyframes cmp-orbit { to { transform: rotate(360deg); } }
@keyframes cmp-sway { 0%,100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
@keyframes cmp-z { 0% { opacity: 0; transform: translate(0, 0) scale(0.6); } 30% { opacity: 1; } 100% { opacity: 0; transform: translate(18px, -40px) scale(1.2); } }
@keyframes cmp-rise { 0% { opacity: 0; transform: translateY(0); } 20% { opacity: 0.9; } 100% { opacity: 0; transform: translateY(-90px); } }
@keyframes cmp-pet { 0% { transform: scale(1, 1); } 30% { transform: scale(1.18, 0.8); } 60% { transform: scale(0.92, 1.12); } 100% { transform: scale(1, 1); } }
@keyframes cmp-twinkle { from { opacity: 0.35; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .cmp-bob, .cmp-blink, .cmp-flicker, .cmp-tail, .cmp-wobble, .cmp-orbit, .cmp-sway, .cmp-pet, .cmp-twinkle { animation: none; }
  .cmp-z, .cmp-rise { animation: none; opacity: 0.8; }
}
`;

function star(cx: number, cy: number, r: number, points = 5, inner = 0.45): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (Math.PI * i) / points - Math.PI / 2;
    const rr = i % 2 ? r * inner : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}

function heart(cx: number, cy: number, s: number): string {
  return `M${cx},${cy + s * 0.9} C${cx - s * 1.6},${cy - s * 0.2} ${cx - s * 0.7},${cy - s * 1.4} ${cx},${cy - s * 0.5} C${cx + s * 0.7},${cy - s * 1.4} ${cx + s * 1.6},${cy - s * 0.2} ${cx},${cy + s * 0.9}Z`;
}

const BODY = "M100 72 C146 72 166 110 166 146 C166 171 140 182 100 182 C60 182 34 171 34 146 C34 110 54 72 100 72 Z";
const EGG = "M100 58 C136 58 154 112 154 140 C154 168 132 183 100 183 C68 183 46 168 46 140 C46 112 64 58 100 58 Z";
const INK = "#22192e";

function Eyes({ mood }: { mood: MoodId }) {
  const L = 80;
  const R = 120;
  const Y = 124;
  const arc = (x: number, up = true) => (
    <path d={`M${x - 7} ${Y + (up ? 3 : -2)} Q${x} ${Y + (up ? -6 : 7)} ${x + 7} ${Y + (up ? 3 : -2)}`} stroke={INK} strokeWidth="4" strokeLinecap="round" fill="none" />
  );
  switch (mood) {
    case "joyeux":
    case "fier":
      return (
        <g>
          {arc(L)}
          {arc(R)}
          {mood === "fier" && (
            <g fill="#fff6a8" className="cmp-twinkle">
              <path d={star(62, 104, 6, 4, 0.35)} />
              <path d={star(140, 100, 5, 4, 0.35)} />
            </g>
          )}
        </g>
      );
    case "emu":
      return (
        <g fill="#ff4d7e">
          <path d={heart(L, Y, 7)} />
          <path d={heart(R, Y, 7)} />
          <path d={`M${R + 8} ${Y + 6} q3 8 0 12 q-4 -4 0 -12z`} fill="#8fd8ff" />
        </g>
      );
    case "endormi":
      return (
        <g>
          {arc(L, false)}
          {arc(R, false)}
        </g>
      );
    case "ennuye":
      return (
        <g fill={INK}>
          <ellipse cx={L} cy={Y + 2} rx="6" ry="4.5" />
          <ellipse cx={R} cy={Y + 2} rx="6" ry="4.5" />
          <path d={`M${L - 9} ${Y - 2} H${L + 8}`} stroke={INK} strokeWidth="3" strokeLinecap="round" />
          <path d={`M${R - 8} ${Y - 2} H${R + 9}`} stroke={INK} strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case "boudeur":
      return (
        <g>
          <g className="cmp-blink" fill={INK}>
            <ellipse cx={L} cy={Y + 1} rx="5.5" ry="7" />
            <ellipse cx={R} cy={Y + 1} rx="5.5" ry="7" />
          </g>
          <path d={`M${L - 9} ${Y - 14} L${L + 7} ${Y - 9}`} stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
          <path d={`M${R + 9} ${Y - 14} L${R - 7} ${Y - 9}`} stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );
    default:
      return (
        <g className="cmp-blink">
          <ellipse cx={L} cy={Y} rx="6.5" ry="8.5" fill={INK} />
          <ellipse cx={R} cy={Y} rx="6.5" ry="8.5" fill={INK} />
          <circle cx={L + 2.2} cy={Y - 3.2} r="2.4" fill="#fff" />
          <circle cx={R + 2.2} cy={Y - 3.2} r="2.4" fill="#fff" />
        </g>
      );
  }
}

function Mouth({ mood }: { mood: MoodId }) {
  switch (mood) {
    case "joyeux":
    case "fier":
      return (
        <g>
          <path d="M92 137 Q100 149 108 137 Z" fill={INK} />
          <path d="M96 142 Q100 146 104 142 Q100 140 96 142Z" fill="#ff7b93" />
        </g>
      );
    case "emu":
      return <path d="M93 139 q3.5 -3 7 0 q3.5 3 7 0" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />;
    case "ennuye":
      return <path d="M94 141 H106" stroke={INK} strokeWidth="3" strokeLinecap="round" />;
    case "endormi":
      return <ellipse cx="100" cy="141" rx="3" ry="3.5" fill={INK} />;
    case "boudeur":
      return <path d="M93 143 Q100 136 107 143" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />;
    default:
      return <path d="M94 138 Q100 144 106 138" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />;
  }
}

/** Element features on top of / around the body, bigger with each stage. */
function Features({ element, stage, ids }: { element: Element; stage: Stage; ids: Record<string, string> }) {
  const p = PALETTES[element];
  const big = stage >= 3;
  switch (element) {
    case "flamme":
      return (
        <>
          <g className="cmp-flicker">
            <path d={big ? "M100 30 C116 50 122 60 116 78 C128 70 132 58 130 46 C142 60 140 80 128 90 H72 C60 80 58 60 70 46 C68 58 72 70 84 78 C78 60 84 50 100 30Z" : "M100 46 C112 60 116 68 112 80 C120 74 122 66 121 58 C130 70 128 84 120 90 H80 C72 84 70 70 79 58 C78 66 80 74 88 80 C84 68 88 60 100 46Z"} fill={`url(#${ids.flame})`} />
          </g>
          {stage >= 2 && (
            <g className="cmp-tail">
              <path d="M156 166 C176 160 182 140 176 124 C190 136 194 158 178 174 C170 180 160 178 156 166Z" fill={`url(#${ids.flame})`} />
            </g>
          )}
        </>
      );
    case "astral":
      return (
        <g>
          <path d="M86 78 Q78 56 66 44" stroke={p.dark} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M114 78 Q122 56 134 44" stroke={p.dark} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d={star(65, 42, big ? 11 : 8)} fill={p.accent} className="cmp-twinkle" />
          <path d={star(135, 42, big ? 11 : 8)} fill={p.accent} className="cmp-twinkle" />
        </g>
      );
    case "petale":
      return (
        <g>
          <path d="M60 96 C40 84 34 62 44 50 C60 56 70 76 68 92Z" fill={p.accent} />
          <path d="M140 96 C160 84 166 62 156 50 C140 56 130 76 132 92Z" fill={p.accent} />
          <g className="cmp-sway">
            <path d="M100 74 V58" stroke="#4caf6a" strokeWidth="3.5" strokeLinecap="round" />
            {stage <= 1 ? (
              <path d="M100 62 C92 54 86 56 84 60 C90 64 96 64 100 62Z M100 62 C108 54 114 56 116 60 C110 64 104 64 100 62Z" fill="#6cc884" />
            ) : stage === 2 ? (
              <ellipse cx="100" cy="52" rx="7" ry="10" fill={p.dark} />
            ) : (
              <g>
                {[0, 72, 144, 216, 288].map((a) => (
                  <ellipse key={a} cx="100" cy={big && stage === 4 ? 40 : 44} rx="6.5" ry={stage === 4 ? 13 : 10} fill={p.main} transform={`rotate(${a} 100 ${stage === 4 ? 52 : 54})`} />
                ))}
                <circle cx="100" cy={stage === 4 ? 52 : 54} r={stage === 4 ? 6 : 5} fill="#ffd54a" />
              </g>
            )}
          </g>
        </g>
      );
    case "ombre":
      return (
        <g>
          <path d="M70 86 C56 72 54 50 66 36 C64 54 72 66 84 76Z" fill={p.accent} opacity="0.95" />
          <path d="M130 86 C144 72 146 50 134 36 C136 54 128 66 116 76Z" fill={p.accent} opacity="0.95" />
          {stage >= 2 && <path d="M160 170 C178 166 186 150 180 136 C176 150 168 156 156 158Z" fill={p.dark} className="cmp-tail" />}
        </g>
      );
  }
}

function Marks({ element, stage }: { element: Element; stage: Stage }) {
  if (stage < 3) return null;
  const p = PALETTES[element];
  if (element === "astral")
    return (
      <g fill="#fff" opacity="0.85" className="cmp-twinkle">
        <path d={star(64, 140, 3.5, 4, 0.35)} />
        <path d={star(138, 150, 3, 4, 0.35)} />
        <path d={star(120, 96, 2.5, 4, 0.35)} />
      </g>
    );
  if (element === "ombre")
    return (
      <g stroke={p.accent} strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.9" className="cmp-twinkle">
        <path d="M54 140 l8 -6 l-2 10 l8 -6" />
        <path d="M146 140 l-8 -6 l2 10 l-8 -6" />
      </g>
    );
  if (element === "flamme")
    return (
      <g fill={p.dark} opacity="0.5">
        <path d="M44 140 q10 -4 14 4 q-8 2 -14 -4z" />
        <path d="M156 140 q-10 -4 -14 4 q8 2 14 -4z" />
      </g>
    );
  return (
    <g fill={p.dark} opacity="0.35">
      <circle cx="56" cy="150" r="3" />
      <circle cx="146" cy="152" r="3" />
    </g>
  );
}

function Gem({ element }: { element: Element }) {
  const p = PALETTES[element];
  const shape =
    element === "flamme"
      ? "M100 92 C104 97 105 100 103 104 C101 106 99 106 97 104 C95 100 96 97 100 92Z"
      : element === "astral"
        ? star(100, 99, 6, 4, 0.4)
        : element === "petale"
          ? "M100 93 C106 97 106 103 100 106 C94 103 94 97 100 93Z"
          : "M103 93 C96 95 95 104 102 106 C98 102 98 97 103 93Z";
  return <path d={shape} fill={p.main} stroke="#fff" strokeWidth="1.2" />;
}

function Accessories({ items }: { items: readonly AccessoryId[] }) {
  return (
    <>
      {items.includes("echarpe") && (
        <g>
          <path d="M42 152 Q100 172 158 152 L160 164 Q100 184 40 164Z" fill="#e8434f" />
          <path d="M132 166 L142 196 L128 196 L122 168Z" fill="#c9303c" />
          <path d="M48 158 Q100 175 152 158" stroke="#ffd166" strokeWidth="2" fill="none" strokeDasharray="4 5" />
        </g>
      )}
      {items.includes("lunettes") && (
        <g stroke="#2b2b2b" strokeWidth="3" fill="rgba(180,220,255,0.25)">
          <circle cx="80" cy="124" r="12.5" />
          <circle cx="120" cy="124" r="12.5" />
          <path d="M92.5 122 Q100 117 107.5 122" fill="none" />
        </g>
      )}
      {items.includes("bandeau") && (
        <g>
          <path d="M40 106 Q100 88 160 106 L158 117 Q100 100 42 117Z" fill="#2f6fe4" />
          <rect x="92" y="96" width="16" height="10" rx="2" fill="#cfd8e6" />
          <path d="M158 108 Q176 104 186 116 Q172 114 160 116Z M158 112 Q172 118 178 130 Q166 122 158 116Z" fill="#2457b8" />
        </g>
      )}
      {items.includes("fleur") && (
        <g>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="136" cy="82" rx="5" ry="9" fill="#ff8fb7" transform={`rotate(${a} 136 90)`} />
          ))}
          <circle cx="136" cy="90" r="4.5" fill="#ffd54a" />
        </g>
      )}
      {items.includes("casque") && (
        <g>
          <path d="M42 124 C42 70 158 70 158 124" stroke="#2b2b3a" strokeWidth="7" fill="none" strokeLinecap="round" />
          <rect x="30" y="112" width="18" height="30" rx="8" fill="#ff5c7a" stroke="#2b2b3a" strokeWidth="3" />
          <rect x="152" y="112" width="18" height="30" rx="8" fill="#ff5c7a" stroke="#2b2b3a" strokeWidth="3" />
        </g>
      )}
      {items.includes("couronne") && (
        <g>
          <path d="M74 80 L70 52 L86 66 L100 46 L114 66 L130 52 L126 80Z" fill="#ffcc33" stroke="#d99a00" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="100" cy="68" r="4" fill="#e8434f" />
          <circle cx="84" cy="73" r="3" fill="#4fb3ff" />
          <circle cx="116" cy="73" r="3" fill="#4fb3ff" />
        </g>
      )}
    </>
  );
}

export function Creature({
  element,
  secondary = null,
  stage,
  mood,
  accessories = [],
  crack = 0,
  petKey = 0,
  silhouette,
  className,
  title,
}: CreatureProps) {
  const raw = React.useId();
  const uid = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  const ids = { body: `b${uid}`, egg: `e${uid}`, flame: `f${uid}`, aura: `a${uid}` };
  const p = PALETTES[element];
  const s = STAGE_SCALE[stage];
  const sleeping = mood === "endormi";
  const filter = silhouette === "dark" ? "brightness(0)" : silhouette === "light" ? "brightness(0) invert(1)" : undefined;

  return (
    <svg
      viewBox="0 0 200 200"
      className={cn("cmp overflow-visible", sleeping && "cmp-sleep", className)}
      style={filter ? { filter } : undefined}
      role="img"
      aria-label={title}
    >
      <style>{STYLE}</style>
      <defs>
        <radialGradient id={ids.body} cx="38%" cy="30%" r="75%">
          <stop offset="0" stopColor={p.light} />
          <stop offset="0.55" stopColor={p.main} />
          <stop offset="1" stopColor={p.dark} />
        </radialGradient>
        <radialGradient id={ids.egg} cx="38%" cy="30%" r="80%">
          <stop offset="0" stopColor="#fffdf6" />
          <stop offset="1" stopColor="#efe3cf" />
        </radialGradient>
        <linearGradient id={ids.flame} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={element === "flamme" ? "#ff5a2c" : p.main} />
          <stop offset="0.6" stopColor={element === "flamme" ? "#ffb13d" : p.light} />
          <stop offset="1" stopColor={element === "flamme" ? "#fff1a8" : "#fff"} />
        </linearGradient>
        <radialGradient id={ids.aura}>
          <stop offset="0" stopColor={p.accent} stopOpacity="0.55" />
          <stop offset="1" stopColor={p.accent} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Ground shadow */}
      <ellipse cx="100" cy="186" rx={stage === 0 ? 46 : 58 * s} ry="7" fill="#000" opacity="0.18" />

      {stage === 4 && !silhouette && (
        <g>
          <circle cx="100" cy="120" r="98" fill={`url(#${ids.aura})`} className="cmp-twinkle" />
          {[30, 70, 130, 165].map((x, i) => (
            <circle key={x} cx={x} cy={170 - (i % 2) * 20} r={2.5 + (i % 2)} fill={p.accent} className="cmp-rise" style={{ animationDelay: `${i * 0.8}s` }} />
          ))}
        </g>
      )}

      {stage === 0 ? (
        <g className="cmp-wobble">
          <g key={petKey} className={petKey ? "cmp-pet" : undefined}>
            <path d={EGG} fill={`url(#${ids.egg})`} stroke="#d9c6a6" strokeWidth="2" />
            <path d="M48 128 L62 120 L76 130 L90 120 L104 130 L118 120 L132 130 L146 120 L152 126" stroke={p.main} strokeWidth="5" fill="none" strokeLinejoin="round" />
            <circle cx="78" cy="96" r="8" fill={p.light} />
            <circle cx="122" cy="84" r="6" fill={p.main} opacity="0.8" />
            <circle cx="112" cy="158" r="10" fill={p.light} />
            <circle cx="76" cy="160" r="5" fill={p.main} opacity="0.7" />
            {crack > 0.25 && <path d="M96 60 L92 72 L100 78 L94 90" stroke="#7a6248" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
            {crack > 0.55 && <path d="M150 112 L138 114 L134 124 L124 122" stroke="#7a6248" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
            {crack > 0.8 && (
              <g>
                <path d="M54 150 L66 146 L70 156 L82 154" stroke="#7a6248" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                <ellipse cx="88" cy="112" rx="3" ry="4" fill={INK} className="cmp-blink" />
                <ellipse cx="108" cy="112" rx="3" ry="4" fill={INK} className="cmp-blink" />
              </g>
            )}
          </g>
        </g>
      ) : (
        <g transform={`translate(100 182) scale(${s}) translate(-100 -182)`}>
          <g className="cmp-bob">
            <g key={petKey} className={petKey ? "cmp-pet" : undefined}>
              {accessories.includes("etoile") && (
                <g className="cmp-orbit">
                  <path d="M178 128 Q170 100 150 92" stroke={p.accent} strokeWidth="3" fill="none" opacity="0.5" strokeLinecap="round" />
                  <path d={star(178, 130, 8)} fill="#ffe066" />
                </g>
              )}
              <Features element={element} stage={stage} ids={ids} />
              <path d={BODY} fill={`url(#${ids.body})`} />
              <ellipse cx="100" cy="156" rx="40" ry="22" fill={p.belly} opacity="0.85" />
              <Marks element={element} stage={stage} />
              {secondary && secondary !== element && <Gem element={secondary} />}
              <ellipse cx="68" cy="138" rx="8" ry="5" fill="#ff6f91" opacity="0.38" />
              <ellipse cx="132" cy="138" rx="8" ry="5" fill="#ff6f91" opacity="0.38" />
              <Eyes mood={mood} />
              <Mouth mood={mood} />
              <Accessories items={accessories} />
            </g>
          </g>
        </g>
      )}

      {sleeping && !silhouette && (
        <g fill="#cfd8ff" fontWeight="800" fontFamily="system-ui, sans-serif">
          <text x="140" y="80" fontSize="16" className="cmp-z">z</text>
          <text x="148" y="66" fontSize="20" className="cmp-z cmp-z2">z</text>
          <text x="156" y="50" fontSize="24" className="cmp-z cmp-z3">Z</text>
        </g>
      )}
    </svg>
  );
}
