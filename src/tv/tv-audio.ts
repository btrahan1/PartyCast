export type MusicMood = 'tavern' | 'forest' | 'crypt' | 'travel' | 'combat' | 'boss' | 'victory';

const MOOD_LABELS: Record<MusicMood, string> = {
  tavern: 'Tavern Hearth',
  forest: 'Emerald Woods',
  crypt: 'Haunted Crypt',
  travel: 'Journey March',
  combat: 'Battle Drums',
  boss: 'Boss Confrontation',
  victory: 'Heroes’ Fanfare'
};

export class TVSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Ambient bed layers (hearth crackle / wind / dungeon drone)
  private ambLoopAudio: HTMLAudioElement | null = null;
  private ambLoopGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;

  private enabled = true;
  private ducked = false;
  private mood: MusicMood = 'tavern';
  private stepIndex = 0;
  private schedulerTimer: number | null = null;
  private crackleTimer: number | null = null;
  private unlocked = false;

  constructor() {
    const saved = localStorage.getItem('partycast_music_enabled');
    this.enabled = saved === null ? true : saved === '1';

    // Unlock Web Audio cleanly on the first user interaction
    const unlock = () => {
      this.unlocked = true;
      if (this.enabled) {
        this.ensureContext();
        this.ctx?.resume().catch(() => {});
        this.syncAmbienceBed();
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getMoodLabel(): string {
    return MOOD_LABELS[this.mood];
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    localStorage.setItem('partycast_music_enabled', on ? '1' : '0');

    if (on) {
      this.unlocked = true;
      this.ensureContext();
      this.ctx?.resume().catch(() => {});
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.25);
      }
      this.syncAmbienceBed();
      this.startLoops();
    } else {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      }
      if (this.ambLoopAudio) {
        this.ambLoopAudio.pause();
      }
      this.stopLoops();
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public setMood(nextMood: MusicMood): void {
    if (this.mood === nextMood) return;
    this.mood = nextMood;
    this.stepIndex = 0;

    if (this.enabled && this.ctx) {
      this.syncAmbienceBed();
      this.startLoops(); // Restart tempo cleanly for new mood
    }
  }

  public setDucking(isSpeaking: boolean): void {
    this.ducked = isSpeaking;
    if (!this.duckGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(now);
    // Smoothly tuck music to 22% underneath DM speech, swell back to 100% when done
    this.duckGain.gain.setTargetAtTime(isSpeaking ? 0.22 : 1.0, now, isSpeaking ? 0.18 : 0.45);
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.32 : 0.0001;
    master.connect(ctx.destination);
    this.masterGain = master;

    const duck = ctx.createGain();
    duck.gain.value = this.ducked ? 0.22 : 1.0;
    duck.connect(master);
    this.duckGain = duck;

    // Warm master low-pass to keep synthesized tones silky & cinematic
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.value = 3600;
    warmth.Q.value = 0.7;
    warmth.connect(duck);

    const bus = ctx.createGain();
    bus.gain.value = 0.85;
    bus.connect(warmth);
    this.musicBus = bus;

    // Lush 2.2s stereo hall reverb send
    const reverb = ctx.createConvolver();
    reverb.buffer = this.createReverbImpulse(ctx, 2.2, 2.6);
    const revGain = ctx.createGain();
    revGain.gain.value = 0.36;
    bus.connect(reverb);
    reverb.connect(revGain);
    revGain.connect(warmth);
    this.reverbNode = reverb;

    // Shared white noise buffer for hearth crackles, wind, and soft drum brushes
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    // Continuous subtle breeze / hearth air bed
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 380;
    windFilter.Q.value = 1.4;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0001;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(duck);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // Warm deep string/cello drone bed
    const d1 = ctx.createOscillator();
    const d2 = ctx.createOscillator();
    d1.type = 'triangle';
    d2.type = 'sine';
    d1.frequency.value = 73.42; // D2
    d2.frequency.value = 110.0; // A2
    const dFilter = ctx.createBiquadFilter();
    dFilter.type = 'lowpass';
    dFilter.frequency.value = 280;
    const dGain = ctx.createGain();
    dGain.gain.value = 0.0001;
    d1.connect(dFilter);
    d2.connect(dFilter);
    dFilter.connect(dGain);
    dGain.connect(duck);
    d1.start();
    d2.start();
    this.droneOsc1 = d1;
    this.droneOsc2 = d2;
    this.droneGain = dGain;

    // Subtle real dungeon ambience MP3 bed for crypt/boss moods
    try {
      const audio = new Audio('/audio/sfx/amb_dungeon.mp3');
      audio.loop = true;
      audio.volume = 1.0;
      const src = ctx.createMediaElementSource(audio);
      const ag = ctx.createGain();
      ag.gain.value = 0.0001;
      src.connect(ag);
      ag.connect(duck);
      this.ambLoopAudio = audio;
      this.ambLoopGain = ag;
    } catch {
      // Optional MP3 bed
    }

    this.syncAmbienceBed();
    this.startLoops();
  }

  private createReverbImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  private syncAmbienceBed(): void {
    if (!this.ctx || !this.unlocked || !this.enabled) return;
    const now = this.ctx.currentTime;

    // Tune drone pitch & level per mood
    const droneCfg: Record<MusicMood, { f1: number; f2: number; gain: number }> = {
      tavern: { f1: 73.42, f2: 110.0, gain: 0.14 },     // D2 + A2 warm hearth fifth
      forest: { f1: 98.0, f2: 146.83, gain: 0.11 },     // G2 + D3 airy open fifth
      crypt: { f1: 65.41, f2: 77.78, gain: 0.22 },      // C2 + Eb2 ominous minor drone
      travel: { f1: 73.42, f2: 110.0, gain: 0.17 },     // D2 + A2 marching fifth
      combat: { f1: 73.42, f2: 103.83, gain: 0.18 },    // D2 + Ab2 tense tritone/dark bed
      boss: { f1: 55.0, f2: 82.41, gain: 0.24 },        // A1 + E2 colossal boss bass
      victory: { f1: 130.81, f2: 196.0, gain: 0.16 }    // C3 + G3 bright triumphant fifth
    };
    const dc = droneCfg[this.mood];
    this.droneOsc1?.frequency.setTargetAtTime(dc.f1, now, 0.6);
    this.droneOsc2?.frequency.setTargetAtTime(dc.f2, now, 0.6);
    this.droneGain?.gain.setTargetAtTime(dc.gain, now, 0.6);

    // Tune wind / hearth air
    const windLevel =
      this.mood === 'tavern' ? 0.055 :
      this.mood === 'forest' ? 0.065 :
      this.mood === 'travel' ? 0.075 :
      this.mood === 'crypt' ? 0.04 : 0.02;
    const windFreq =
      this.mood === 'tavern' ? 240 :
      this.mood === 'forest' ? 620 :
      this.mood === 'travel' ? 480 : 300;
    this.windFilter?.frequency.setTargetAtTime(windFreq, now, 0.5);
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.5);

    // Subtle real dungeon ambience loop in crypt/boss/combat
    const wantDungeonAmb = this.mood === 'crypt' || this.mood === 'boss';
    if (this.ambLoopAudio && this.ambLoopGain) {
      this.ambLoopGain.gain.setTargetAtTime(wantDungeonAmb ? 0.22 : 0.0001, now, 0.6);
      if (wantDungeonAmb && this.ambLoopAudio.paused) {
        this.ambLoopAudio.play().catch(() => {});
      }
    }
  }

  private stopLoops(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.crackleTimer !== null) {
      window.clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
  }

  private startLoops(): void {
    this.stopLoops();
    if (!this.enabled || !this.ctx) return;

    const stepMs =
      this.mood === 'boss' ? 230 :
      this.mood === 'combat' ? 260 :
      this.mood === 'travel' ? 300 :
      this.mood === 'victory' ? 340 :
      this.mood === 'tavern' ? 420 :
      this.mood === 'forest' ? 520 :
      780; // crypt slow atmospheric chimes

    this.schedulerTimer = window.setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      this.playMoodStep();
    }, stepMs);

    // Cozy fireplace crackle in Tavern mood!
    this.crackleTimer = window.setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      if (this.mood === 'tavern' && Math.random() < 0.65) {
        this.playFireCrackle();
      }
    }, 380);
  }

  private playMoodStep(): void {
    const i = this.stepIndex++;

    if (this.mood === 'tavern') {
      // Cozy medieval lute / hearth harp pattern in D Dorian
      const melody = [293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63, 293.66, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0, 349.23];
      const bass = [146.83, 0, 0, 0, 130.81, 0, 0, 0, 116.54, 0, 0, 0, 130.81, 0, 146.83, 0];
      const note = melody[i % melody.length];
      if (i % 2 === 0 || Math.random() < 0.6) {
        this.playPluck(note, 0.16, 1.15);
      }
      const b = bass[i % bass.length];
      if (b > 0) this.playPluck(b, 0.2, 1.8);
      return;
    }

    if (this.mood === 'forest') {
      // Shimmering Celtic / woodland harp in G Major pentatonic
      const scale = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 659.25, 587.33];
      const pattern = [0, 2, 4, 5, 3, 2, 1, 4, 0, 3, 5, 6, 4, 2, 3, 1];
      const freq = scale[pattern[i % pattern.length]];
      if (i % 4 !== 3 || Math.random() < 0.5) {
        this.playHarp(freq, 0.14, 1.9);
      }
      if (i % 8 === 0) {
        this.playPadChord([196.0, 246.94, 293.66], 0.08, 3.6);
      } else if (i % 8 === 4) {
        this.playPadChord([164.81, 246.94, 329.63], 0.07, 3.6);
      }
      return;
    }

    if (this.mood === 'crypt') {
      // Sparse eerie subterranean bell chimes + deep minor chords
      const eerie = [261.63, 311.13, 392.0, 369.99, 293.66, 246.94];
      if (i % 3 === 0) {
        const f = eerie[(i / 3) % eerie.length | 0];
        this.playHarp(f, 0.11, 2.8);
      }
      if (i % 6 === 0) {
        this.playPadChord([130.81, 155.56, 196.0], 0.11, 4.4);
      }
      if (i % 8 === 4) {
        this.playDrum(62, 0.18, 0.35);
      }
      return;
    }

    if (this.mood === 'travel') {
      // Heroic marching rhythm + adventure horn fifths
      const drumPattern = [1, 0, 0.45, 0.7, 1, 0, 0.5, 0];
      const hit = drumPattern[i % drumPattern.length];
      if (hit > 0) this.playDrum(hit >= 1 ? 82 : 112, 0.22 * hit, 0.22);

      const marchNotes = [293.66, 0, 349.23, 392.0, 440.0, 0, 392.0, 349.23, 329.63, 0, 293.66, 329.63, 349.23, 0, 440.0, 0];
      const m = marchNotes[i % marchNotes.length];
      if (m > 0) this.playPluck(m, 0.18, 0.9);
      if (i % 8 === 0) {
        this.playPadChord([146.83, 220.0, 293.66], 0.11, 2.2);
      }
      return;
    }

    if (this.mood === 'combat' || this.mood === 'boss') {
      const isBoss = this.mood === 'boss';
      // Driving war-drum pulse + minor battle ostinato
      const drumBeat = isBoss
        ? [1, 0.4, 0.75, 0.45, 1, 0.5, 0.85, 0.5]
        : [1, 0, 0.65, 0.35, 1, 0, 0.75, 0];
      const d = drumBeat[i % drumBeat.length];
      if (d > 0) this.playDrum(d >= 1 ? (isBoss ? 58 : 70) : 115, (isBoss ? 0.32 : 0.24) * d, 0.2);

      const ostinato = isBoss
        ? [110.0, 110.0, 130.81, 110.0, 146.83, 130.81, 123.47, 110.0]
        : [146.83, 146.83, 174.61, 164.81, 146.83, 130.81, 146.83, 164.81];
      this.playPluck(ostinato[i % ostinato.length], isBoss ? 0.24 : 0.19, 0.42);

      if (i % 8 === 0) {
        const chord = isBoss
          ? [110.0, 130.81, 164.81, 220.0]
          : [146.83, 174.61, 220.0];
        this.playPadChord(chord, isBoss ? 0.14 : 0.11, 1.9);
      }
      return;
    }

    if (this.mood === 'victory') {
      // Celebratory golden fanfare arpeggios in C Major
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 783.99, 698.46, 880.0, 1046.5, 880.0, 783.99, 987.77, 1046.5, 0];
      const f = fanfare[i % fanfare.length];
      if (f > 0) this.playHarp(f, 0.19, 1.6);
      if (i % 8 === 0) {
        this.playPadChord([261.63, 329.63, 392.0], 0.12, 2.6);
      } else if (i % 8 === 4) {
        this.playPadChord([196.0, 246.94, 293.66], 0.11, 2.6);
      }
    }
  }

  private playPluck(freq: number, volume: number, duration: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.5, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.1), now + duration * 0.7);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  private playHarp(freq: number, volume: number, duration: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    const hGain = this.ctx.createGain();
    hGain.gain.value = 0.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    harmonic.connect(hGain);
    hGain.connect(gain);
    gain.connect(this.musicBus);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + duration + 0.05);
    harmonic.stop(now + duration + 0.05);
  }

  private playPadChord(freqs: number[], volume: number, duration: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, now);
    chordGain.gain.linearRampToValueAtTime(volume, now + 0.45);
    chordGain.gain.setValueAtTime(volume, now + duration * 0.55);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    chordGain.connect(filter);
    filter.connect(this.musicBus);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(chordGain);
      osc.start(now);
      osc.stop(now + duration + 0.08);
    }
  }

  private playDrum(baseFreq: number, volume: number, duration: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.45, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, baseFreq * 0.65), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  private playFireCrackle(): void {
    if (!this.ctx || !this.duckGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400 + Math.random() * 1800;
    filter.Q.value = 4.0;

    const gain = this.ctx.createGain();
    const dur = 0.02 + Math.random() * 0.035;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09 + Math.random() * 0.08, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.duckGain);
    src.start(now, Math.random() * 1.5, dur + 0.01);
  }
}
