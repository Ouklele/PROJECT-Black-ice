/**
 * PROJECT: BLACK ICE — procedural noir soundscape.
 *
 * Fully self-contained: no libraries, no audio assets. Every sound is built
 * with oscillators, noise buffers and filters via the Web Audio API.
 *
 * Usage:
 *   const audio = new NoirAudioEngine();
 *   audio.startAmbient(state.weather.kind); // called on game start / weather change
 *   audio.playSfx('click');                 // called from user interaction
 *   audio.setVolume(0.6);
 *   audio.toggleMute();
 *
 * Browsers block audio until a user gesture. The engine creates the
 * AudioContext lazily, calls resume() and installs one-shot gesture listeners
 * so a suspended context wakes up on the first click/keypress.
 */

/** Weather presets. The game's WeatherKind values are a subset of this union. */
export type NoirWeatherType =
  | 'clear'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'freezing-rain'
  | 'sleet'
  | 'snow'
  | 'ice'
  | 'black-ice'
  | 'wind'
  | 'night'
  | 'city';

export type NoirSfxType = 'click' | 'police_radio' | 'heartbeat' | 'cash' | 'danger';

interface AmbientProfile {
  /** Rain on wet asphalt. */
  rain: number;
  /** Wind layer; howls and rises on ice. */
  wind: number;
  /** Distant night city rumble + mains hum. */
  city: number;
  /** Centre of the resonant wind filter. */
  windFreq: number;
  windQ: number;
}

interface AmbientRig {
  bus: GainNode;
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  rainGain: GainNode;
  windGain: GainNode;
  windBand: BiquadFilterNode;
  cityGain: GainNode;
}

interface ToneOptions {
  at: number;
  duration: number;
  freq: number;
  endFreq?: number;
  peak: number;
  wave?: OscillatorType;
  attack?: number;
  destination: AudioNode;
}

interface NoiseOptions {
  at: number;
  duration: number;
  peak: number;
  filter: BiquadFilterType;
  freq: number;
  endFreq?: number;
  q?: number;
  buffer?: 'white' | 'pink';
  attack?: number;
  destination: AudioNode;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const AMBIENT_PROFILES: Record<NoirWeatherType, AmbientProfile> = {
  clear: { rain: 0, wind: 0.05, city: 0.3, windFreq: 260, windQ: 0.8 },
  overcast: { rain: 0.02, wind: 0.12, city: 0.28, windFreq: 300, windQ: 0.9 },
  fog: { rain: 0.01, wind: 0.06, city: 0.34, windFreq: 220, windQ: 0.7 },
  drizzle: { rain: 0.3, wind: 0.1, city: 0.2, windFreq: 320, windQ: 0.9 },
  rain: { rain: 0.58, wind: 0.16, city: 0.14, windFreq: 380, windQ: 1 },
  'freezing-rain': { rain: 0.32, wind: 0.46, city: 0.12, windFreq: 620, windQ: 1.8 },
  sleet: { rain: 0.24, wind: 0.52, city: 0.12, windFreq: 680, windQ: 1.9 },
  snow: { rain: 0.04, wind: 0.34, city: 0.18, windFreq: 480, windQ: 1.2 },
  ice: { rain: 0.02, wind: 0.6, city: 0.14, windFreq: 760, windQ: 2.2 },
  'black-ice': { rain: 0.02, wind: 0.66, city: 0.12, windFreq: 820, windQ: 2.4 },
  wind: { rain: 0, wind: 0.55, city: 0.16, windFreq: 700, windQ: 1.8 },
  night: { rain: 0, wind: 0.07, city: 0.36, windFreq: 250, windQ: 0.8 },
  city: { rain: 0, wind: 0.04, city: 0.42, windFreq: 240, windQ: 0.7 },
};

export class NoirAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private buffers: { white: AudioBuffer; pink: AudioBuffer } | null = null;
  private ambient: AmbientRig | null = null;
  private stopTimer: number | null = null;
  private gestureHandlers: Array<{ type: string; handler: () => void }> = [];
  private volume: number;
  private muted = false;
  private currentWeather: NoirWeatherType | null = null;
  private disposed = false;

  constructor(volume = 0.7) {
    this.volume = clamp(Number.isFinite(volume) ? volume : 0, 0, 1);
  }

  /** Lazily starts the procedural ambience and crossfades it to a weather preset. */
  startAmbient(weatherType: NoirWeatherType): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;

    void this.resume();
    if (!this.ambient) this.buildAmbient();
    const rig = this.ambient;
    if (!rig) return;

    const profile = AMBIENT_PROFILES[weatherType] ?? AMBIENT_PROFILES.overcast;
    const now = ctx.currentTime;
    const fade = 0.9;

    this.glide(rig.bus.gain, 1, now, fade);
    this.glide(rig.rainGain.gain, profile.rain, now, fade);
    this.glide(rig.windGain.gain, profile.wind, now, fade);
    this.glide(rig.cityGain.gain, profile.city, now, fade);
    this.glide(rig.windBand.frequency, profile.windFreq, now, fade);
    this.glide(rig.windBand.Q, profile.windQ, now, fade);
    this.currentWeather = weatherType;
  }

  /** Fades out and stops every ambient source. Safe to call repeatedly. */
  stopAmbient(fade = 0.6): void {
    const rig = this.ambient;
    const ctx = this.ctx;
    if (!rig || !ctx) return;

    this.ambient = null;
    this.currentWeather = null;

    const now = ctx.currentTime;
    const param = rig.bus.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(0, now + fade);

    const stopAt = now + fade + 0.05;
    for (const source of rig.sources) {
      try {
        source.stop(stopAt);
      } catch {
        // Already stopped — nothing to do.
      }
    }

    if (this.stopTimer !== null) clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      for (const node of rig.nodes) node.disconnect();
      this.stopTimer = null;
    }, Math.ceil((fade + 0.25) * 1000));
  }

  /** One-shot synthesized interface / event sound. */
  playSfx(type: NoirSfxType): void {
    const ctx = this.ensureContext();
    const bus = this.sfxBus;
    if (!ctx || !bus || this.muted || this.volume <= 0) return;

    void this.resume();
    // Scheduling a one-shot while suspended would queue a burst on resume.
    if (ctx.state !== 'running') return;

    const t = ctx.currentTime + 0.008;

    switch (type) {
      case 'click': {
        // Typewriter / toggle: dry tick plus a short wooden thock.
        this.noise({ at: t, duration: 0.045, peak: 0.34, filter: 'bandpass', freq: 2200, q: 1.4, destination: bus });
        this.tone({ at: t, duration: 0.055, freq: 190, endFreq: 85, peak: 0.24, wave: 'triangle', destination: bus });
        this.noise({ at: t + 0.012, duration: 0.022, peak: 0.18, filter: 'highpass', freq: 3600, destination: bus });
        break;
      }
      case 'police_radio': {
        // Hiss of an open channel, then two muffled dispatch beeps.
        this.noise({ at: t, duration: 0.24, peak: 0.16, filter: 'bandpass', freq: 1700, q: 0.7, attack: 0.02, buffer: 'pink', destination: bus });
        this.tone({ at: t + 0.16, duration: 0.12, freq: 520, endFreq: 505, peak: 0.2, wave: 'triangle', destination: bus });
        this.tone({ at: t + 0.34, duration: 0.14, freq: 480, endFreq: 465, peak: 0.18, wave: 'triangle', destination: bus });
        this.noise({ at: t + 0.5, duration: 0.09, peak: 0.1, filter: 'bandpass', freq: 1500, q: 0.8, destination: bus });
        break;
      }
      case 'heartbeat': {
        // Heavy double beat for critical health / stress.
        this.tone({ at: t, duration: 0.17, freq: 110, endFreq: 42, peak: 0.5, wave: 'sine', attack: 0.008, destination: bus });
        this.noise({ at: t, duration: 0.1, peak: 0.13, filter: 'lowpass', freq: 130, destination: bus });
        this.tone({ at: t + 0.23, duration: 0.2, freq: 95, endFreq: 38, peak: 0.38, wave: 'sine', attack: 0.008, destination: bus });
        this.noise({ at: t + 0.23, duration: 0.12, peak: 0.1, filter: 'lowpass', freq: 110, destination: bus });
        break;
      }
      case 'cash': {
        // Inharmonic metallic ring with a paper/banknote shuffle.
        const partials = [1180, 1790, 2640, 3310];
        for (let i = 0; i < partials.length; i += 1) {
          this.tone({
            at: t + i * 0.007,
            duration: 0.28 - i * 0.045,
            freq: partials[i],
            endFreq: partials[i] * 0.99,
            peak: 0.12 / (1 + i * 0.55),
            wave: 'sine',
            destination: bus,
          });
        }
        this.noise({ at: t + 0.02, duration: 0.17, peak: 0.12, filter: 'bandpass', freq: 3200, q: 0.5, attack: 0.03, destination: bus });
        break;
      }
      case 'danger': {
        // Low dissonant noir chord: a minor second and a tritone in the bass.
        const ctxRef = ctx;
        const filter = ctxRef.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.9;
        filter.frequency.setValueAtTime(1100, t);
        filter.frequency.exponentialRampToValueAtTime(180, t + 1.1);
        filter.connect(bus);

        this.tone({ at: t, duration: 0.9, freq: 70, endFreq: 34, peak: 0.3, wave: 'sine', attack: 0.05, destination: filter });
        const chord = [55, 58.27, 82.41, 116.54];
        for (let i = 0; i < chord.length; i += 1) {
          this.tone({
            at: t + i * 0.012,
            duration: 1.3,
            freq: chord[i],
            endFreq: chord[i] * 0.96,
            peak: i % 2 === 0 ? 0.12 : 0.07,
            wave: i % 2 === 0 ? 'sawtooth' : 'triangle',
            attack: 0.18,
            destination: filter,
          });
        }
        setTimeout(() => filter.disconnect(), 1600);
        break;
      }
      default:
        break;
    }
  }

  /** Smooth, clamped master volume (0..1). */
  setVolume(volume: number): void {
    this.volume = clamp(Number.isFinite(volume) ? volume : 0, 0, 1);
    this.applyMasterGain();
  }

  getVolume(): number {
    return this.volume;
  }

  /** Mutes without tearing down the graph; returns the new muted state. */
  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
    if (!muted) void this.resume();
  }

  isMuted(): boolean {
    return this.muted;
  }

  get weather(): NoirWeatherType | null {
    return this.currentWeather;
  }

  /** Call from a user gesture if the browser kept the context suspended. */
  async resume(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    try {
      await ctx.resume();
    } catch {
      // Autoplay is still blocked; gesture listeners will retry later.
    }
  }

  /** Full teardown for hot-reload / app shutdown. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAmbient(0.05);
    this.removeGestureListeners();

    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.buffers = null;
    this.currentWeather = null;

    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {
        // Context may already have been closed by the browser.
      });
    }
  }

  // ---------------------------------------------------------------- internals

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) {
      void this.resume();
      return this.ctx;
    }
    if (typeof window === 'undefined') return null;

    const AudioCtor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    try {
      this.ctx = new AudioCtor();
    } catch {
      return null;
    }

    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.createNoiseBuffers();
    this.applyMasterGain(true);
    this.installGestureResume();
    void this.resume();
    return ctx;
  }

  private createNoiseBuffers(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const length = Math.floor(ctx.sampleRate * 2);
    const white = ctx.createBuffer(1, length, ctx.sampleRate);
    const pink = ctx.createBuffer(1, length, ctx.sampleRate);
    const whiteData = white.getChannelData(0);
    const pinkData = pink.getChannelData(0);

    // Paul Kellet's economical pink-noise filter.
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i += 1) {
      const n = Math.random() * 2 - 1;
      whiteData[i] = n;
      b0 = 0.99886 * b0 + n * 0.0555179;
      b1 = 0.99332 * b1 + n * 0.0750759;
      b2 = 0.969 * b2 + n * 0.153852;
      b3 = 0.8665 * b3 + n * 0.3104856;
      b4 = 0.55 * b4 + n * 0.5329522;
      b5 = -0.7616 * b5 - n * 0.016898;
      pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + n * 0.5362) * 0.11;
      b6 = n * 0.115926;
    }

    this.buffers = { white, pink };
  }

  private buildAmbient(): void {
    const ctx = this.ctx;
    if (!ctx || !this.buffers || !this.master || this.ambient) return;

    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(this.master);

    const nodes: AudioNode[] = [bus];
    const sources: AudioScheduledSourceNode[] = [];

    // Rain: bright white noise, high-passed for hiss and low-passed for body.
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.buffers.white;
    rainSrc.loop = true;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 380;
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 4800;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;
    rainSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainGain);
    rainGain.connect(bus);

    const rainLfo = ctx.createOscillator();
    rainLfo.frequency.value = 0.11;
    const rainLfoDepth = ctx.createGain();
    rainLfoDepth.gain.value = 0.045;
    rainLfo.connect(rainLfoDepth);
    rainLfoDepth.connect(rainGain.gain);

    rainSrc.start();
    rainLfo.start();
    sources.push(rainSrc, rainLfo);
    nodes.push(rainHp, rainLp, rainGain, rainLfoDepth);

    // Wind: resonant pink noise with a slowly sweeping band (howl on ice).
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.buffers.pink;
    windSrc.loop = true;
    const windBand = ctx.createBiquadFilter();
    windBand.type = 'bandpass';
    windBand.frequency.value = 300;
    windBand.Q.value = 0.9;
    const windLp = ctx.createBiquadFilter();
    windLp.type = 'lowpass';
    windLp.frequency.value = 1400;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0001;
    windSrc.connect(windBand);
    windBand.connect(windLp);
    windLp.connect(windGain);
    windGain.connect(bus);

    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.07;
    const windLfoDepth = ctx.createGain();
    windLfoDepth.gain.value = 170;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windBand.frequency);

    const windAmpLfo = ctx.createOscillator();
    windAmpLfo.frequency.value = 0.09;
    const windAmpDepth = ctx.createGain();
    windAmpDepth.gain.value = 0.05;
    windAmpLfo.connect(windAmpDepth);
    windAmpDepth.connect(windGain.gain);

    windSrc.start();
    windLfo.start();
    windAmpLfo.start();
    sources.push(windSrc, windLfo, windAmpLfo);
    nodes.push(windBand, windLp, windGain, windLfoDepth, windAmpDepth);

    // City: distant low rumble plus a faint 50/60 Hz mains hum, slowly breathing.
    const cityGain = ctx.createGain();
    cityGain.gain.value = 0.0001;
    cityGain.connect(bus);

    const citySrc = ctx.createBufferSource();
    citySrc.buffer = this.buffers.pink;
    citySrc.loop = true;
    const cityLp = ctx.createBiquadFilter();
    cityLp.type = 'lowpass';
    cityLp.frequency.value = 160;
    const cityRumbleGain = ctx.createGain();
    cityRumbleGain.gain.value = 0.35;
    citySrc.connect(cityLp);
    cityLp.connect(cityRumbleGain);
    cityRumbleGain.connect(cityGain);

    const hum1 = ctx.createOscillator();
    hum1.type = 'sine';
    hum1.frequency.value = 50;
    const hum1Gain = ctx.createGain();
    hum1Gain.gain.value = 0.035;
    hum1.connect(hum1Gain);
    hum1Gain.connect(cityGain);

    const hum2 = ctx.createOscillator();
    hum2.type = 'sine';
    hum2.frequency.value = 60.5;
    const hum2Gain = ctx.createGain();
    hum2Gain.gain.value = 0.02;
    hum2.connect(hum2Gain);
    hum2Gain.connect(cityGain);

    const cityLfo = ctx.createOscillator();
    cityLfo.frequency.value = 0.045;
    const cityLfoDepth = ctx.createGain();
    cityLfoDepth.gain.value = 0.025;
    cityLfo.connect(cityLfoDepth);
    cityLfoDepth.connect(cityGain.gain);

    citySrc.start();
    hum1.start();
    hum2.start();
    cityLfo.start();
    sources.push(citySrc, hum1, hum2, cityLfo);
    nodes.push(cityGain, cityLp, cityRumbleGain, hum1Gain, hum2Gain, cityLfoDepth);

    this.ambient = { bus, nodes, sources, rainGain, windGain, windBand, cityGain };
  }

  private glide(param: AudioParam, value: number, at: number, seconds: number): void {
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
    param.setTargetAtTime(value, at, Math.max(0.01, seconds / 3));
  }

  private applyMasterGain(immediate = false): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;

    const target = this.muted ? 0 : Math.pow(this.volume, 1.25) * 0.85;
    const now = ctx.currentTime;
    const param = master.gain;
    param.cancelScheduledValues(now);
    if (immediate) {
      param.setValueAtTime(target, now);
    } else {
      param.setValueAtTime(param.value, now);
      param.setTargetAtTime(target, now, 0.06);
    }
  }

  private envelope(param: AudioParam, at: number, duration: number, peak: number, attack = 0.004): void {
    const a = clamp(attack, 0.001, Math.max(0.001, duration * 0.5));
    param.setValueAtTime(0.0001, at);
    param.linearRampToValueAtTime(Math.max(0.0002, peak), at + a);
    param.exponentialRampToValueAtTime(0.0001, at + duration);
  }

  private tone(options: ToneOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.wave ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(1, options.freq), options.at);
    if (options.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(1, options.endFreq),
        options.at + options.duration,
      );
    }
    this.envelope(gain.gain, options.at, options.duration, options.peak, options.attack);
    osc.connect(gain);
    gain.connect(options.destination);
    osc.start(options.at);
    osc.stop(options.at + options.duration + 0.03);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  private noise(options: NoiseOptions): void {
    const ctx = this.ctx;
    if (!ctx || !this.buffers) return;

    const src = ctx.createBufferSource();
    src.buffer = options.buffer === 'pink' ? this.buffers.pink : this.buffers.white;
    const filter = ctx.createBiquadFilter();
    filter.type = options.filter;
    filter.Q.value = options.q ?? 1;
    filter.frequency.setValueAtTime(Math.max(20, options.freq), options.at);
    if (options.endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFreq),
        options.at + options.duration,
      );
    }
    const gain = ctx.createGain();
    this.envelope(gain.gain, options.at, options.duration, options.peak, options.attack);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(options.destination);
    src.start(options.at, Math.random() * 1.5);
    src.stop(options.at + options.duration + 0.02);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  private installGestureResume(): void {
    if (typeof window === 'undefined') return;
    const types = ['pointerdown', 'keydown', 'touchstart', 'click'];
    for (const type of types) {
      const handler = (): void => {
        void this.resume();
      };
      window.addEventListener(type, handler, { passive: true });
      this.gestureHandlers.push({ type, handler });
    }
  }

  private removeGestureListeners(): void {
    if (typeof window === 'undefined') return;
    for (const { type, handler } of this.gestureHandlers) {
      window.removeEventListener(type, handler);
    }
    this.gestureHandlers = [];
  }
}

export default NoirAudioEngine;
