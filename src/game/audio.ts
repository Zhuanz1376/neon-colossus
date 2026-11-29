import { getWeapon } from './loadout';
import type { WeaponId } from './types';

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  unlock(): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 0.32;
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 5;
      this.master.connect(compressor);
      compressor.connect(this.context.destination);
      this.noiseBuffer = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.32, this.context.currentTime, 0.02);
    }
    return this.muted;
  }

  private tone(frequency: number, duration: number, type: OscillatorType, volume: number, endFrequency?: number, delay = 0): void {
    if (!this.context || !this.master || this.muted) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (endFrequency !== undefined) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  private noise(duration: number, volume: number, frequency: number): void {
    if (!this.context || !this.master || !this.noiseBuffer || this.muted) return;
    const start = this.context.currentTime;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(80, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + duration);
  }

  swing(weaponId: WeaponId = 'pulse'): void {
    const style = getWeapon(weaponId).style;
    this.noise(style === 'hammer' ? 0.2 : 0.12, style === 'hammer' ? 0.07 : 0.045, style === 'blade' ? 4200 : 1600);
    this.tone(style === 'hammer' ? 130 : 210, 0.12, 'sine', 0.025, 70);
  }

  ui(kind: 'select' | 'confirm' | 'back' = 'select'): void {
    if (kind === 'confirm') {
      this.tone(440, 0.09, 'sine', 0.07, 660);
      this.tone(880, 0.16, 'triangle', 0.06, 1100, 0.07);
    } else if (kind === 'back') {
      this.tone(420, 0.1, 'sine', 0.055, 240);
    } else {
      this.tone(620, 0.055, 'sine', 0.04, 820);
    }
  }

  light(weaponId: WeaponId = 'pulse'): void {
    const style = getWeapon(weaponId).style;
    if (style === 'blade') {
      this.tone(520, 0.1, 'sawtooth', 0.09, 180);
      this.noise(0.12, 0.07, 3600);
    } else if (style === 'hammer') {
      this.tone(170, 0.2, 'square', 0.13, 55);
      this.noise(0.14, 0.09, 1200);
    } else {
      this.tone(240, 0.12, 'sawtooth', 0.12, 80);
      this.noise(0.1, 0.08, 1800);
    }
  }

  heavy(weaponId: WeaponId = 'pulse'): void {
    const style = getWeapon(weaponId).style;
    if (style === 'blade') {
      this.tone(380, 0.24, 'sawtooth', 0.13, 95);
      this.noise(0.26, 0.1, 3000);
    } else if (style === 'hammer') {
      this.tone(95, 0.38, 'square', 0.2, 28);
      this.noise(0.34, 0.15, 720);
    } else {
      this.tone(120, 0.28, 'sawtooth', 0.16, 42);
      this.noise(0.2, 0.1, 900);
    }
  }

  hit(heavy: boolean, weaponId: WeaponId = 'pulse'): void {
    const style = getWeapon(weaponId).style;
    const base = style === 'hammer' ? 58 : style === 'blade' ? 150 : heavy ? 75 : 110;
    this.tone(base, heavy ? 0.24 : 0.14, style === 'blade' ? 'sawtooth' : 'square', heavy ? 0.2 : 0.12, 35);
    this.noise(heavy ? 0.24 : 0.12, heavy ? 0.22 : 0.12, heavy ? 1200 : style === 'blade' ? 3000 : 2200);
  }

  block(): void {
    this.tone(880, 0.16, 'sine', 0.13, 420);
    this.tone(1320, 0.12, 'triangle', 0.07, 660);
  }

  dodge(): void {
    this.noise(0.24, 0.1, 3200);
    this.tone(180, 0.18, 'sine', 0.06, 520);
  }

  guardBreak(): void {
    this.tone(520, 0.3, 'square', 0.13, 70);
    this.noise(0.28, 0.16, 1700);
  }

  ko(): void {
    this.tone(90, 0.7, 'sawtooth', 0.22, 24);
    this.noise(0.65, 0.28, 1800);
    this.tone(440, 0.5, 'triangle', 0.08, 55, 0.08);
  }

  countdown(value: number): void {
    this.tone(value === 1 ? 880 : 520, 0.11, 'square', 0.08);
  }

  roundStart(): void {
    this.tone(660, 0.13, 'square', 0.1);
    this.tone(990, 0.24, 'square', 0.1, undefined, 0.13);
  }

  roundEnd(): void {
    this.tone(330, 0.18, 'triangle', 0.1);
    this.tone(440, 0.18, 'triangle', 0.1, undefined, 0.18);
    this.tone(660, 0.35, 'triangle', 0.12, undefined, 0.36);
  }
}
