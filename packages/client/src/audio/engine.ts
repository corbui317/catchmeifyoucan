import { DEFAULT_SETTINGS, type AudioSettings } from "../settings/settings";

/**
 * Web Audio engine. Every sound is synthesized at runtime (no audio files are
 * shipped), so there is nothing third-party to license: see docs/AUDIO-LICENSES.md.
 * The context is created lazily on the first user gesture, as browsers require.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private noise!: AudioBuffer;
  private musicTimer: number | undefined;
  audio: AudioSettings = { ...DEFAULT_SETTINGS.audio };

  /** Call from a user gesture (click / key); safe to call repeatedly. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = (this.ctx = new Ctor());
      this.masterGain = ctx.createGain();
      this.musicGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.masterGain.connect(ctx.destination);
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.applyAudio();
      this.startMusic();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** Apply the audio settings: instantly, and again after the context is created. */
  setAudio(a: AudioSettings) {
    this.audio = a;
    this.applyAudio();
  }

  private applyAudio() {
    if (!this.ctx) return;
    this.masterGain.gain.value = this.audio.muteAll ? 0 : this.audio.master;
    this.musicGain.gain.value = this.audio.music * 0.35;
    this.sfxGain.gain.value = this.audio.sfx;
  }

  private tone(freq: number, start: number, dur: number, gain: number, type: OscillatorType, out: AudioNode, endFreq = freq) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(out);
    o.start(start);
    o.stop(start + dur + 0.02);
  }

  private burst(start: number, dur: number, gain: number, filterFrom: number, filterTo: number, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(filterFrom, start);
    f.frequency.exponentialRampToValueAtTime(filterTo, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(this.sfxGain);
    src.start(start);
    src.stop(start + dur + 0.02);
  }

  /** Cartoony pop for entering the game from the welcome screen. */
  pop() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(300, t, 0.14, 0.8, "sine", this.sfxGain, 900);
    this.tone(900, t + 0.05, 0.1, 0.4, "triangle", this.sfxGain, 1400);
    this.burst(t, 0.05, 0.3, 3000, 1200, 0.8);
  }

  /** The finish button fired: a pop, then a short crowd cheer (a swell of filtered noise with a rising whoop). `gain` is 0..1. */
  courseFinish(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(300, t, 0.14, 0.8 * gain, "sine", this.sfxGain, 900);
    this.burst(t, 0.05, 0.3 * gain, 3000, 1200, 0.8);
    this.burst(t + 0.12, 0.9, 0.5 * gain, 900, 2200, 0.5);
    this.tone(440, t + 0.15, 0.25, 0.25 * gain, "triangle", this.sfxGain, 880);
    this.tone(660, t + 0.3, 0.35, 0.25 * gain, "triangle", this.sfxGain, 1320);
  }

  /** Soft tick when the menu cursor moves. */
  tick() {
    if (!this.ctx) return;
    this.tone(1200, this.ctx.currentTime, 0.04, 0.25, "triangle", this.sfxGain, 900);
  }

  /** Boing for a menu error such as a wrong room code: a wobbling low spring. */
  boing() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(260, t, 0.35, 0.7, "sine", this.sfxGain, 110);
    this.tone(130, t + 0.04, 0.3, 0.4, "triangle", this.sfxGain, 70);
  }

  /** `gain` is 0..1, already scaled by distance for positional sounds. */
  footstep(gain: number) {
    if (!this.ctx || gain * this.audio.footsteps < 0.01) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.08, 0.6 * gain * this.audio.footsteps, 500 + Math.random() * 200, 150, 1.2);
  }

  dive(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    this.burst(this.ctx.currentTime, 0.35, 0.7 * gain, 400, 2500, 0.8);
  }

  /** Low scrape-whoosh as a slide starts. */
  slide(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    this.burst(this.ctx.currentTime, 0.6, 0.6 * gain, 1800, 300, 0.6);
  }

  /** A hand or foot on a ladder rung: a short, dry knock. */
  ladderRung(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(320, t, 0.07, 0.35 * gain, "triangle", this.sfxGain, 210);
    this.burst(t, 0.04, 0.2 * gain, 2200, 900, 0.7);
  }

  catchSound(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(160, t, 0.25, 0.9 * gain, "sine", this.sfxGain, 45);
    this.burst(t, 0.12, 0.5 * gain, 1200, 300, 0.7);
  }

  /** A pistol shot: a sharp crack over a short low thump. */
  pistol(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.12, 0.9 * gain, 3500, 500, 0.5);
    this.tone(180, t, 0.14, 0.7 * gain, "square", this.sfxGain, 50);
  }

  /** A smoke bomb bursting: a soft low thump and a long hiss. */
  smoke(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(110, t, 0.2, 0.6 * gain, "sine", this.sfxGain, 50);
    this.burst(t, 0.9, 0.45 * gain, 2500, 600, 0.6);
  }

  /** A grapple fired: a spring twang and a rising whoosh as the pull starts. */
  grapple(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(220, t, 0.18, 0.6 * gain, "sawtooth", this.sfxGain, 660);
    this.burst(t + 0.05, 0.3, 0.4 * gain, 800, 3000, 0.6);
  }

  /** A pad was taken: a quick rising chirp. */
  pickup(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(520, t, 0.1, 0.5 * gain, "square", this.sfxGain, 780);
    this.tone(780, t + 0.09, 0.16, 0.5 * gain, "square", this.sfxGain, 1170);
  }

  /** A pad filled again: a soft bell. */
  padRefill(gain = 1) {
    if (!this.ctx || gain < 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(660, t, 0.3, 0.3 * gain, "sine", this.sfxGain);
    this.tone(990, t + 0.05, 0.35, 0.2 * gain, "sine", this.sfxGain);
  }

  /** Low beep for each countdown number; a higher, longer one for "go". */
  countdown(go: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(go ? 880 : 440, t, go ? 0.5 : 0.18, 0.4, "square", this.sfxGain);
  }

  heartbeat(gain = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = gain * this.audio.heartbeat;
    this.tone(70, t, 0.14, 0.7 * g, "sine", this.sfxGain, 40);
    this.tone(60, t + 0.17, 0.16, 0.5 * g, "sine", this.sfxGain, 35);
  }

  /** Simple looping background music: a gentle pentatonic arpeggio over a drone. */
  private startMusic() {
    const ctx = this.ctx!;
    const scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25];
    const bass = [110, 110, 98, 82.41];
    const stepDur = 0.3;
    let step = 0;
    let next = ctx.currentTime + 0.1;
    const schedule = () => {
      while (next < ctx.currentTime + 0.6) {
        const bar = Math.floor(step / 8) % bass.length;
        if (step % 8 === 0) this.tone(bass[bar]!, next, stepDur * 8, 0.5, "triangle", this.musicGain);
        const pattern = [0, 2, 4, 2, 3, 5, 4, 2];
        const n = scale[(pattern[step % 8]! + bar) % scale.length]!;
        this.tone(n, next, stepDur * 1.5, 0.25, "sine", this.musicGain);
        next += stepDur;
        step++;
      }
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, 250);
  }

  dispose() {
    clearInterval(this.musicTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
