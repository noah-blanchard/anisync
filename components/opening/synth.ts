/**
 * The opening's soundtrack, synthesized live with Web Audio: drums, bass, pads, arpeggio and a lead,
 * with reverb and delay. Notes are scheduled a little ahead of time (lookahead scheduler) so the
 * timing stays tight, and the visuals read the exact beat from the audio clock.
 */
import { degreeToMidi, triad, type OpeningScript, type OpeningStyle, type Section } from "@/lib/opening";

export type SongEvent =
  | { beat: number; kind: "kick" | "snare" | "hat" | "openhat" | "crash" | "impact"; v: number }
  | { beat: number; kind: "riser"; length: number }
  | { beat: number; kind: "bass" | "pluck" | "lead"; midi: number; length: number; v: number }
  | { beat: number; kind: "pad" | "stab"; midis: number[]; length: number; v: number };

const LOOKAHEAD_S = 0.18;
const TICK_MS = 25;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Every note of the song, in beats. */
export function composeEvents(script: OpeningScript): SongEvent[] {
  const { song, sections, style } = script;
  const events: SongEvent[] = [];
  const chordMidis = (bar: number, octave: number) =>
    triad(song.chords[bar] ?? 0).map((d) => degreeToMidi(song.root + octave * 12, song.mode, d));
  const busy = style === "hype" || style === "epic";

  for (const section of sections) {
    for (let b = 0; b < section.bars; b++) {
      const bar = section.startBar + b;
      const at = bar * 4;
      const last = b === section.bars - 1;
      const chord = chordMidis(bar, 0);
      const bassRoot = degreeToMidi(song.root - 12, song.mode, song.chords[bar] ?? 0);
      drumsFor(events, section, b, at, last, busy);

      switch (section.kind) {
        case "intro": {
          events.push({ beat: at, kind: "pad", midis: chord, length: 4, v: 0.5 + b * 0.1 });
          // A music-box arpeggio that slowly opens up.
          const arp = [chord[0]! + 12, chord[1]! + 12, chord[2]! + 12, chord[1]! + 24];
          for (let k = 0; k < 8; k++) {
            if (b < 2 && k % 2 === 1) continue;
            events.push({ beat: at + k / 2, kind: "pluck", midi: arp[k % 4]!, length: 0.5, v: 0.45 + b * 0.08 });
          }
          if (last) events.push({ beat: at + 2, kind: "riser", length: 2 });
          break;
        }
        case "verse": {
          events.push({ beat: at, kind: "pad", midis: chord, length: 4, v: 0.45 });
          for (let k = 0; k < 8; k++) events.push({ beat: at + k / 2, kind: "bass", midi: bassRoot, length: 0.45, v: k % 2 ? 0.7 : 0.9 });
          const arp = [chord[0]! + 12, chord[1]! + 12, chord[2]! + 12, chord[0]! + 24];
          for (let k = 0; k < 16; k++) {
            events.push({ beat: at + k / 4, kind: "pluck", midi: arp[(k * 3) % 4]!, length: 0.25, v: 0.3 });
          }
          break;
        }
        case "pre": {
          events.push({ beat: at, kind: "pad", midis: chord, length: 4, v: 0.55 + b * 0.08 });
          events.push({ beat: at, kind: "bass", midi: bassRoot, length: last ? 3.5 : 4, v: 0.9 });
          for (let k = 0; k < 4; k++) {
            if (last && k === 3) break;
            events.push({ beat: at + k + (b >= 2 ? 0.5 : 0), kind: "stab", midis: chordMidis(bar, 1), length: 0.3, v: 0.5 + b * 0.1 });
          }
          if (b === 0) events.push({ beat: at, kind: "riser", length: section.bars * 4 - 0.5 });
          break;
        }
        case "chorus": {
          events.push({ beat: at, kind: "pad", midis: [...chord, chord[0]! + 12], length: 4, v: 0.75 });
          for (let k = 0; k < 8; k++) {
            events.push({ beat: at + k / 2, kind: "bass", midi: bassRoot + (k % 2 ? 12 : 0), length: 0.42, v: 1 });
          }
          if (busy) {
            const arp = [chord[0]! + 24, chord[2]! + 12, chord[1]! + 24, chord[2]! + 24];
            for (let k = 0; k < 16; k++) events.push({ beat: at + k / 4, kind: "pluck", midi: arp[k % 4]!, length: 0.2, v: 0.22 });
          }
          break;
        }
        case "outro": {
          if (b === 0) {
            events.push({ beat: at, kind: "pad", midis: [...chordMidis(bar, 0), chordMidis(bar, 1)[0]!], length: 10, v: 0.9 });
            events.push({ beat: at, kind: "bass", midi: bassRoot, length: 6, v: 1 });
            events.push({ beat: at, kind: "stab", midis: chordMidis(bar, 1), length: 1.5, v: 1 });
          }
          break;
        }
      }
    }
  }
  for (const note of song.melody) events.push({ beat: note.beat, kind: "lead", midi: note.midi, length: note.length, v: note.velocity });
  return events.sort((a, b) => a.beat - b.beat);
}

function drumsFor(events: SongEvent[], section: Section, b: number, at: number, last: boolean, busy: boolean) {
  const push = (beat: number, kind: "kick" | "snare" | "hat" | "openhat" | "crash" | "impact", v = 1) =>
    events.push({ beat: at + beat, kind, v });
  switch (section.kind) {
    case "intro":
      if (last) for (let k = 0; k < 8; k++) push(2 + k / 4, "snare", 0.25 + k * 0.08);
      break;
    case "verse":
      if (b === 0) push(0, "crash", 0.6);
      push(0, "kick");
      push(1.5, "kick", 0.8);
      push(2, "kick");
      push(1, "snare", 0.85);
      push(3, "snare", 0.85);
      for (let k = 0; k < 8; k++) push(k / 2, "hat", k % 2 ? 0.35 : 0.55);
      if (last) for (let k = 0; k < 4; k++) push(3 + k / 4, "snare", 0.4 + k * 0.1);
      break;
    case "pre":
      for (let k = 0; k < 4; k++) if (!(last && k === 3)) push(k, "kick", 0.9);
      if (b < 2) {
        push(1, "snare", 0.8);
        push(3, "snare", 0.8);
      } else if (b === 2) {
        for (let k = 0; k < 8; k++) push(k / 2, "snare", 0.45 + k * 0.05);
      } else {
        // Snare roll into the drop, then a half-beat of silence.
        for (let k = 0; k < 14; k++) push(k / 4, "snare", 0.4 + k * 0.045);
      }
      break;
    case "chorus":
      if (b % 4 === 0) push(0, "crash", 1);
      if (b === 0) push(0, "impact", 1);
      for (let k = 0; k < 4; k++) push(k, "kick");
      if (busy) push(2.75, "kick", 0.7);
      push(1, "snare");
      push(3, "snare");
      for (let k = 0; k < 4; k++) push(k + 0.5, "openhat", 0.5);
      for (let k = 0; k < 16; k++) if (k % 2 === 1) push(k / 4, "hat", 0.3);
      if (last) for (let k = 0; k < 4; k++) push(3 + k / 4, "snare", 0.6 + k * 0.1);
      break;
    case "outro":
      if (b === 0) {
        push(0, "impact");
        push(0, "crash");
        push(0, "kick");
      }
      break;
  }
}

export class OpeningSynth {
  readonly ctx: AudioContext;
  /** Recordable copy of the output */
  readonly stream: MediaStream;
  private readonly events: SongEvent[];
  private readonly spb: number;
  private readonly bus: GainNode;
  private readonly reverb: GainNode;
  private readonly delay: GainNode;
  private readonly master: GainNode;
  private readonly noise: AudioBuffer;
  private startTime = 0;
  private cursor = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly style: OpeningStyle;

  constructor(ctx: AudioContext, script: OpeningScript) {
    this.ctx = ctx;
    this.style = script.style;
    this.events = composeEvents(script);
    this.spb = 60 / script.song.bpm;

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.55;
    this.bus.connect(comp);
    comp.connect(this.master);
    this.master.connect(ctx.destination);
    const dest = ctx.createMediaStreamDestination();
    this.master.connect(dest);
    this.stream = dest.stream;

    // Reverb: a convolver fed with a decaying noise impulse.
    const convolver = ctx.createConvolver();
    convolver.buffer = this.impulse(2.4);
    this.reverb = ctx.createGain();
    this.reverb.gain.value = 0.32;
    this.reverb.connect(convolver);
    convolver.connect(comp);

    // Dotted-eighth echo, the anime-rock classic.
    const delayNode = ctx.createDelay(2);
    delayNode.delayTime.value = this.spb * 0.75;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 3200;
    this.delay = ctx.createGain();
    this.delay.gain.value = 0.28;
    this.delay.connect(delayNode);
    delayNode.connect(tone);
    tone.connect(feedback);
    feedback.connect(delayNode);
    tone.connect(comp);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Beat position now (negative before the start). */
  beat(): number {
    return (this.ctx.currentTime - this.startTime) / this.spb;
  }

  /** Beat the listener hears now: the audio clock minus the output latency (for rhythm judging). */
  heardBeat(): number {
    const latency = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency || this.ctx.baseLatency || 0;
    return (this.ctx.currentTime - latency - this.startTime) / this.spb;
  }

  get secondsPerBeat(): number {
    return this.spb;
  }

  start(delay = 0.12) {
    this.startTime = this.ctx.currentTime + delay;
    this.cursor = 0;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setValueAtTime(0.9, this.ctx.currentTime);
    this.schedule();
    this.timer = setInterval(() => this.schedule(), TICK_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.05);
  }

  private schedule() {
    const horizon = this.ctx.currentTime + LOOKAHEAD_S;
    while (this.cursor < this.events.length) {
      const event = this.events[this.cursor]!;
      const time = this.startTime + event.beat * this.spb;
      if (time > horizon) break;
      this.cursor++;
      if (time < this.ctx.currentTime - 0.05) continue;
      this.play(event, Math.max(time, this.ctx.currentTime));
    }
    if (this.cursor >= this.events.length && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  // -------------------------------------------------------------------------
  // Instruments
  // -------------------------------------------------------------------------

  private play(e: SongEvent, t: number) {
    switch (e.kind) {
      case "kick":
        return this.kick(t, e.v);
      case "snare":
        return this.snare(t, e.v);
      case "hat":
        return this.hat(t, e.v, 0.045);
      case "openhat":
        return this.hat(t, e.v, 0.22);
      case "crash":
        return this.crash(t, e.v);
      case "impact":
        return this.impact(t, e.v);
      case "riser":
        return this.riser(t, e.length * this.spb);
      case "bass":
        return this.bass(t, e.midi, e.length * this.spb, e.v);
      case "pluck":
        return this.pluck(t, e.midi, e.v);
      case "lead":
        return this.lead(t, e.midi, e.length * this.spb, e.v);
      case "pad":
        return this.pad(t, e.midis, e.length * this.spb, e.v);
      case "stab":
        return this.stab(t, e.midis, e.length * this.spb, e.v);
    }
  }

  private impulse(seconds: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    return buffer;
  }

  private env(t: number, peak: number, attack: number, decay: number, out: AudioNode = this.bus): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  private noiseSource(t: number, length: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.start(t, Math.random() * 1.5);
    src.stop(t + length);
    return src;
  }

  private kick(t: number, v: number) {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    osc.connect(this.env(t, 1.3 * v, 0.003, 0.38));
    osc.start(t);
    osc.stop(t + 0.45);
  }

  private snare(t: number, v: number) {
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1400;
    const g = this.env(t, 0.7 * v, 0.002, 0.18);
    hp.connect(g);
    const send = this.ctx.createGain();
    send.gain.value = 0.3;
    g.connect(send);
    send.connect(this.reverb);
    this.noiseSource(t, 0.25).connect(hp);
    const body = this.ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(210, t);
    body.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    body.connect(this.env(t, 0.45 * v, 0.002, 0.1));
    body.start(t);
    body.stop(t + 0.15);
  }

  private hat(t: number, v: number, decay: number) {
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7500;
    hp.connect(this.env(t, 0.32 * v, 0.001, decay));
    this.noiseSource(t, decay + 0.05).connect(hp);
  }

  private crash(t: number, v: number) {
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 4200;
    const g = this.env(t, 0.45 * v, 0.002, 2.2);
    hp.connect(g);
    g.connect(this.reverb);
    this.noiseSource(t, 2.3).connect(hp);
  }

  private impact(t: number, v: number) {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 1.2);
    const g = this.env(t, 1.1 * v, 0.005, 1.6);
    osc.connect(g);
    g.connect(this.reverb);
    osc.start(t);
    osc.stop(t + 1.7);
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    lp.connect(this.env(t, 0.6 * v, 0.002, 0.9, this.reverb));
    this.noiseSource(t, 1).connect(lp);
  }

  private riser(t: number, length: number) {
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(7000, t + length);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + length);
    g.gain.setValueAtTime(0.0001, t + length + 0.01);
    bp.connect(g);
    g.connect(this.bus);
    g.connect(this.reverb);
    this.noiseSource(t, length + 0.02).connect(bp);
  }

  private bass(t: number, midi: number, length: number, v: number) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + Math.min(length, 0.35));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * v, t + 0.008);
    g.gain.setValueAtTime(0.5 * v, t + Math.max(0.01, length - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.05);
    lp.connect(g);
    g.connect(this.bus);
    for (const [type, detune, gain] of [["sawtooth", 0, 1], ["square", -1200, 0.6]] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = hz(midi);
      osc.detune.value = detune;
      const og = this.ctx.createGain();
      og.gain.value = gain;
      osc.connect(og);
      og.connect(lp);
      osc.start(t);
      osc.stop(t + length + 0.1);
    }
  }

  private pluck(t: number, midi: number, v: number) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + 0.25);
    const g = this.env(t, 0.22 * v, 0.003, 0.35);
    lp.connect(g);
    const send = this.ctx.createGain();
    send.gain.value = 0.8;
    g.connect(send);
    send.connect(this.delay);
    send.connect(this.reverb);
    const osc = this.ctx.createOscillator();
    osc.type = this.style === "bright" ? "triangle" : "square";
    osc.frequency.value = hz(midi);
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + 0.45);
  }

  private voice(t: number, midi: number, length: number, peak: number, attack: number, release: number, cutoff: number, types: OscillatorType[], detunes: number[]) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + Math.max(attack, length));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, length) + release);
    lp.connect(g);
    const end = t + Math.max(attack, length) + release + 0.05;
    const oscs: OscillatorNode[] = [];
    types.forEach((type, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = hz(midi);
      osc.detune.value = detunes[i] ?? 0;
      osc.connect(lp);
      osc.start(t);
      osc.stop(end);
      oscs.push(osc);
    });
    return { g, end, oscs };
  }

  private pad(t: number, midis: number[], length: number, v: number) {
    for (const midi of midis) {
      const { g } = this.voice(t, midi, length, (0.09 * v) / Math.sqrt(midis.length / 3), 0.25, 0.6, 1900, ["sawtooth", "sawtooth"], [-9, 9]);
      g.connect(this.bus);
      g.connect(this.reverb);
    }
  }

  private stab(t: number, midis: number[], length: number, v: number) {
    for (const midi of midis) {
      const { g } = this.voice(t, midi, length * 0.6, 0.11 * v, 0.005, 0.15, 3200, ["sawtooth", "square"], [-6, 6]);
      g.connect(this.bus);
      g.connect(this.delay);
    }
  }

  private lead(t: number, midi: number, length: number, v: number) {
    const { g, end, oscs } = this.voice(t, midi, length, 0.17 * v, 0.012, 0.12, 3400, ["sawtooth", "sawtooth", "square"], [-7, 7, 0]);
    g.connect(this.bus);
    const send = this.ctx.createGain();
    send.gain.value = 0.9;
    g.connect(send);
    send.connect(this.delay);
    send.connect(this.reverb);
    // Delayed vibrato on held notes.
    if (length > 0.3) {
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 5.6;
      const depth = this.ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(0, t + 0.18);
      depth.gain.linearRampToValueAtTime(14, t + 0.4);
      lfo.connect(depth);
      lfo.start(t);
      lfo.stop(end);
      for (const osc of oscs) depth.connect(osc.detune);
    }
  }
}
