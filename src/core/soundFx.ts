/**
 * Procedural Web Audio synthesizer for subtle game-style tactical UI cues.
 * Zero external audio files; gracefully no-ops when muted or when AudioContext is unavailable.
 */

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.ensureContext();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delaySec = 0,
  ): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playCameraGlide(): void {
    this.playTone(260, 420, 0.14, 0.032, 'triangle');
    this.playTone(520, 660, 0.11, 0.018, 'sine', 0.04);
  }

  public playConnectIgnition(): void {
    this.playTone(220, 330, 0.22, 0.04, 'triangle', 0);
    this.playTone(330, 440, 0.24, 0.04, 'sine', 0.09);
    this.playTone(554.37, 659.25, 0.32, 0.036, 'sine', 0.18);
  }

  public playDisconnect(): void {
    this.playTone(440, 220, 0.22, 0.035, 'triangle', 0);
    this.playTone(260, 140, 0.24, 0.025, 'sine', 0.08);
  }

  public playRadarPing(): void {
    this.playTone(740, 1120, 0.18, 0.032, 'sine', 0);
    this.playTone(1120, 880, 0.26, 0.02, 'sine', 0.11);
  }

  public playShieldLock(): void {
    this.playTone(310, 465, 0.16, 0.036, 'triangle', 0);
    this.playTone(620, 930, 0.22, 0.028, 'sine', 0.07);
  }

  public playTracer(isReject = false): void {
    if (isReject) {
      this.playTone(240, 130, 0.22, 0.04, 'sawtooth', 0);
    } else {
      this.playTone(520, 780, 0.14, 0.028, 'sine', 0);
    }
  }
}

export const soundFx = new TacticalSoundEngine();
