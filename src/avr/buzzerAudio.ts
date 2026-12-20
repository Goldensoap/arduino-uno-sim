/**
 * Web Audio API piezo buzzer synthesizer.
 * Converts detected Arduino GPIO toggle frequency (e.g. tone()) into clean square-wave audio.
 */

export class BuzzerAudio {
  private ctx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private muted = false;
  private currentFreq = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.setFrequency(0);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Must be called from a user gesture once to unlock browser AudioContext */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setFrequency(freqHz: number): void {
    const validFreq = !this.muted && freqHz >= 30 && freqHz <= 12000 ? freqHz : 0;

    if (validFreq === 0) {
      if (this.currentFreq !== 0 && this.gainNode && this.ctx) {
        this.gainNode.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008);
      }
      this.currentFreq = 0;
      return;
    }

    if (!this.ctx || !this.gainNode) {
      this.unlock();
    }
    if (!this.ctx || !this.gainNode || this.ctx.state !== 'running') {
      return;
    }

    if (!this.oscillator) {
      this.oscillator = this.ctx.createOscillator();
      this.oscillator.type = 'square';
      this.oscillator.frequency.value = validFreq;
      this.oscillator.connect(this.gainNode);
      this.oscillator.start();
    } else if (Math.abs(validFreq - this.currentFreq) > 0.5) {
      this.oscillator.frequency.setTargetAtTime(validFreq, this.ctx.currentTime, 0.004);
    }

    this.gainNode.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.008);
    this.currentFreq = validFreq;
  }

  public stop(): void {
    this.setFrequency(0);
  }
}
