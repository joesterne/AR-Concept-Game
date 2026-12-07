import type { CombatEventSeverity } from './combatLog';
import {
  COMBAT_LOG_BLIP_PROFILE,
  computeSpatialCueParams,
  DEFAULT_LISTENER_POSE,
  getCombatLogBlipFreqs,
  SoundCooldownTracker,
  TURRET_FIRE_CUE_PROFILES,
  UNIT_ENTRY_CUE_PROFILES,
  type ListenerPose,
  type SpatialPosition,
} from './soundCues';
import type { DefenseType, EnemyType } from './types';

export interface SoundManagerStats {
  muted: boolean;
  entryCuesPlayed: number;
  turretFireCuesPlayed: number;
  logBlipCuesPlayed: number;
  lastCueKey: string | null;
  lastPan: number;
}

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private listenerPose: ListenerPose = {
    position: { ...DEFAULT_LISTENER_POSE.position },
    right: { ...DEFAULT_LISTENER_POSE.right },
    forward: { ...DEFAULT_LISTENER_POSE.forward },
    up: { ...DEFAULT_LISTENER_POSE.up },
  };
  private cooldowns = new SoundCooldownTracker();
  private entryCuesPlayed = 0;
  private turretFireCuesPlayed = 0;
  private logBlipCuesPlayed = 0;
  private lastCueKey: string | null = null;
  private lastPan = 0;

  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const nav = window.navigator as Navigator & {
        userActivation?: { hasBeenActive: boolean };
      };
      if (nav.userActivation && !nav.userActivation.hasBeenActive) {
        return null;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.92, this.ctx.currentTime);
      compressor.connect(master);
      master.connect(this.ctx.destination);
      this.masterGain = master;

      // Pre-generate 0.6s noise buffer for air whooshes, sea surf, and mortar bursts
      const sampleCount = Math.floor(this.ctx.sampleRate * 0.6);
      const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 0.92, this.ctx.currentTime);
    }
  }

  public updateListener(pose: ListenerPose): void {
    this.listenerPose = pose;
    if (!this.ctx || this.muted) return;
    const l = this.ctx.listener;
    const now = this.ctx.currentTime;
    if (typeof l.positionX !== 'undefined') {
      l.positionX.setValueAtTime(pose.position.x, now);
      l.positionY.setValueAtTime(pose.position.y, now);
      l.positionZ.setValueAtTime(pose.position.z, now);
      l.forwardX.setValueAtTime(pose.forward.x, now);
      l.forwardY.setValueAtTime(pose.forward.y, now);
      l.forwardZ.setValueAtTime(pose.forward.z, now);
      l.upX.setValueAtTime(pose.up.x, now);
      l.upY.setValueAtTime(pose.up.y, now);
      l.upZ.setValueAtTime(pose.up.z, now);
    }
  }

  public getStats(): SoundManagerStats {
    return {
      muted: this.muted,
      entryCuesPlayed: this.entryCuesPlayed,
      turretFireCuesPlayed: this.turretFireCuesPlayed,
      logBlipCuesPlayed: this.logBlipCuesPlayed,
      lastCueKey: this.lastCueKey,
      lastPan: this.lastPan,
    };
  }

  private createSpatialDestination(
    ctx: AudioContext,
    worldPos?: SpatialPosition,
    baseCutoffHz = 4200
  ): { target: AudioNode; gainScale: number; pan: number } {
    const rootOut = this.masterGain ?? ctx.destination;
    if (!worldPos) {
      return { target: rootOut, gainScale: 1, pan: 0 };
    }

    const spatial = computeSpatialCueParams(worldPos, this.listenerPose);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(
      Math.max(700, Math.min(9500, baseCutoffHz + spatial.filterBiasHz)),
      ctx.currentTime
    );

    if (typeof ctx.createPanner === 'function') {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 0.75;
      panner.maxDistance = 8;
      panner.rolloffFactor = 1.15;
      if (typeof panner.positionX !== 'undefined') {
        panner.positionX.setValueAtTime(worldPos.x, ctx.currentTime);
        panner.positionY.setValueAtTime(worldPos.y, ctx.currentTime);
        panner.positionZ.setValueAtTime(worldPos.z, ctx.currentTime);
      } else {
        panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
      }
      filter.connect(panner);
      panner.connect(rootOut);
      return { target: filter, gainScale: spatial.gainScale, pan: spatial.pan };
    }

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(spatial.pan, ctx.currentTime);
      filter.connect(panner);
      panner.connect(rootOut);
      return { target: filter, gainScale: spatial.gainScale, pan: spatial.pan };
    }

    filter.connect(rootOut);
    return { target: filter, gainScale: spatial.gainScale, pan: spatial.pan };
  }

  private triggerNoiseBurst(
    ctx: AudioContext,
    target: AudioNode,
    now: number,
    durationSec: number,
    gainPeak: number,
    filterType: BiquadFilterType,
    freqStartHz: number,
    freqEndHz: number
  ): void {
    if (!this.noiseBuffer || gainPeak <= 0.002) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = filterType;
    bp.Q.setValueAtTime(1.6, now);
    bp.frequency.setValueAtTime(freqStartHz, now);
    bp.frequency.exponentialRampToValueAtTime(
      Math.max(80, freqEndHz),
      now + durationSec
    );

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.03, durationSec * 0.25));
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(bp);
    bp.connect(g);
    g.connect(target);
    src.start(now);
    src.stop(now + durationSec + 0.02);
  }

  /**
   * Triggers a domain- and unit-specific spatial cue when a unit enters the play zone.
   */
  public playUnitEntry(
    type: EnemyType,
    worldPos?: SpatialPosition,
    nowMs = performance.now()
  ): boolean {
    if (this.muted) return false;
    const profile = UNIT_ENTRY_CUE_PROFILES[type];
    if (!this.cooldowns.tryAcquire(`entry:${type}`, nowMs, profile.cooldownMs)) {
      return false;
    }

    const spatialPreview = worldPos
      ? computeSpatialCueParams(worldPos, this.listenerPose)
      : { pan: 0, gainScale: 1, filterBiasHz: 0, distance: 0 };
    this.entryCuesPlayed += 1;
    this.lastCueKey = `entry:${type}`;
    this.lastPan = spatialPreview.pan;

    const ctx = this.ensureContext();
    if (!ctx) return true;

    const now = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;
    const { target, gainScale } = this.createSpatialDestination(
      ctx,
      worldPos,
      profile.domain === 'air' ? 5600 : profile.domain === 'sea' ? 4200 : 3200
    );
    const peakGain = profile.gain * gainScale;

    const primary = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const env = ctx.createGain();

    primary.type = profile.waveform;
    harmonic.type = profile.domain === 'sea' ? 'triangle' : 'sine';

    primary.frequency.setValueAtTime(profile.startFreqHz * jitter, now);
    primary.frequency.exponentialRampToValueAtTime(
      Math.max(32, profile.endFreqHz * jitter),
      now + profile.durationSec
    );

    harmonic.frequency.setValueAtTime(
      profile.startFreqHz * profile.harmonicRatio * jitter,
      now
    );
    harmonic.frequency.exponentialRampToValueAtTime(
      Math.max(40, profile.endFreqHz * profile.harmonicRatio * jitter),
      now + profile.durationSec
    );

    if (type === 'scuttler') {
      // Double percussive chitin tap
      env.gain.setValueAtTime(peakGain, now);
      env.gain.exponentialRampToValueAtTime(peakGain * 0.25, now + 0.055);
      env.gain.setValueAtTime(peakGain * 0.85, now + 0.07);
      env.gain.exponentialRampToValueAtTime(0.001, now + profile.durationSec);
    } else if (type === 'bomber') {
      // Soft propeller swell
      env.gain.setValueAtTime(0.002, now);
      env.gain.linearRampToValueAtTime(peakGain, now + 0.14);
      env.gain.exponentialRampToValueAtTime(0.001, now + profile.durationSec);
    } else {
      env.gain.setValueAtTime(0.002, now);
      env.gain.linearRampToValueAtTime(peakGain, now + 0.025);
      env.gain.exponentialRampToValueAtTime(0.001, now + profile.durationSec);
    }

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.45, now);

    primary.connect(env);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(env);
    env.connect(target);

    primary.start(now);
    harmonic.start(now);
    primary.stop(now + profile.durationSec + 0.02);
    harmonic.stop(now + profile.durationSec + 0.02);

    // Domain atmospheric texture (air wind rush / sea wave splash / land rumble)
    const noiseFilter: BiquadFilterType =
      profile.domain === 'air'
        ? 'bandpass'
        : profile.domain === 'sea'
          ? 'highpass'
          : 'lowpass';
    const noiseStart =
      profile.domain === 'air' ? 950 : profile.domain === 'sea' ? 1400 : 320;
    const noiseEnd =
      profile.domain === 'air' ? 2400 : profile.domain === 'sea' ? 680 : 120;
    this.triggerNoiseBurst(
      ctx,
      target,
      now,
      profile.durationSec,
      peakGain * profile.noiseMix,
      noiseFilter,
      noiseStart,
      noiseEnd
    );

    return true;
  }

  /**
   * Triggers a turret-specific spatialized firing cue with rate-limiting.
   */
  public playTurretFire(
    type: DefenseType,
    worldPos?: SpatialPosition,
    nowMs = performance.now()
  ): boolean {
    if (this.muted) return false;
    const profile = TURRET_FIRE_CUE_PROFILES[type];
    if (!this.cooldowns.tryAcquire(`fire:${type}`, nowMs, profile.cooldownMs)) {
      return false;
    }

    const spatialPreview = worldPos
      ? computeSpatialCueParams(worldPos, this.listenerPose)
      : { pan: 0, gainScale: 1, filterBiasHz: 0, distance: 0 };
    this.turretFireCuesPlayed += 1;
    this.lastCueKey = `fire:${type}`;
    this.lastPan = spatialPreview.pan;

    const ctx = this.ensureContext();
    if (!ctx) return true;

    const now = ctx.currentTime;
    const jitter = 0.93 + Math.random() * 0.14;
    const { target, gainScale } = this.createSpatialDestination(
      ctx,
      worldPos,
      type === 'skylance' ? 6800 : type === 'mortar' ? 2400 : 4800
    );
    const peakGain = profile.gain * gainScale;

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = profile.waveform;
    sub.type = type === 'aegis' ? 'sine' : 'triangle';

    osc.frequency.setValueAtTime(profile.startFreqHz * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(32, profile.endFreqHz * jitter),
      now + profile.durationSec
    );

    sub.frequency.setValueAtTime(
      profile.startFreqHz * profile.harmonicRatio * jitter,
      now
    );
    sub.frequency.exponentialRampToValueAtTime(
      Math.max(40, profile.endFreqHz * profile.harmonicRatio * jitter),
      now + profile.durationSec
    );

    subGain.gain.setValueAtTime(type === 'aegis' ? 0.55 : 0.28, now);
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + profile.durationSec);

    osc.connect(gain);
    sub.connect(subGain);
    subGain.connect(gain);
    gain.connect(target);

    osc.start(now);
    sub.start(now);
    osc.stop(now + profile.durationSec + 0.015);
    sub.stop(now + profile.durationSec + 0.015);

    if (profile.noiseMix > 0.05) {
      this.triggerNoiseBurst(
        ctx,
        target,
        now,
        profile.durationSec * 0.85,
        peakGain * profile.noiseMix,
        type === 'mortar' ? 'lowpass' : 'bandpass',
        type === 'mortar' ? 480 : 1900,
        type === 'mortar' ? 110 : 850
      );
    }

    return true;
  }

  public playPlace(type: DefenseType, worldPos?: SpatialPosition): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const { target, gainScale } = this.createSpatialDestination(ctx, worldPos, 4600);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const baseFreq =
      type === 'pulse' ? 240 : type === 'skylance' ? 320 : type === 'mortar' ? 160 : 420;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.6, now + 0.11);
    gain.gain.setValueAtTime(0.14 * gainScale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(target);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playUpgrade(
    type: DefenseType,
    tier: number,
    worldPos?: SpatialPosition
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const { target, gainScale } = this.createSpatialDestination(ctx, worldPos, 5400);
    const rootFreq =
      (type === 'pulse' ? 380 : type === 'skylance' ? 480 : type === 'mortar' ? 280 : 540) *
      (1 + Math.max(0, tier - 1) * 0.12);

    [1, 1.25, 1.5].forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = now + idx * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(rootFreq * ratio, startAt);
      gain.gain.setValueAtTime(0.095 * gainScale, startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.16);
      osc.connect(gain).connect(target);
      osc.start(startAt);
      osc.stop(startAt + 0.17);
    });
  }

  public playShot(type: DefenseType, worldPos?: SpatialPosition): void {
    this.playTurretFire(type, worldPos);
  }

  public playExplosion(heavy = false, worldPos?: SpatialPosition): void {
    if (this.muted) return;
    if (!this.cooldowns.tryAcquire(heavy ? 'exp:heavy' : 'exp:light', performance.now(), 65)) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const { target, gainScale } = this.createSpatialDestination(ctx, worldPos, 2800);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 110 : 180, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.26 : 0.14));
    gain.gain.setValueAtTime((heavy ? 0.16 : 0.08) * gainScale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.28 : 0.15));
    osc.connect(gain).connect(target);
    osc.start(now);
    osc.stop(now + (heavy ? 0.29 : 0.16));
  }

  public playWaveStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const target = this.masterGain ?? ctx.destination;
    [330, 440, 554].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.09, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.22);
      osc.connect(gain).connect(target);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.23);
    });
  }

  public playOrbitalPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const target = this.masterGain ?? ctx.destination;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.45);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(gain).connect(target);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playBaseAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const target = this.masterGain ?? ctx.destination;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.setValueAtTime(160, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(target);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /**
   * Plays a subtle, low-frequency telemetry blip when a new Combat Event Log
   * entry slides into the overlay.
   */
  public playCombatLogBlip(
    severity: CombatEventSeverity = 'info',
    nowMs = performance.now()
  ): boolean {
    if (this.muted) return false;
    if (
      !this.cooldowns.tryAcquire(
        'ui:combat-log-blip',
        nowMs,
        COMBAT_LOG_BLIP_PROFILE.cooldownMs
      )
    ) {
      return false;
    }

    this.logBlipCuesPlayed += 1;
    this.lastCueKey = 'ui:combat-log-blip';
    this.lastPan = 0;

    const ctx = this.ensureContext();
    if (!ctx) return true;

    const now = ctx.currentTime;
    const target = this.masterGain ?? ctx.destination;
    const { startFreqHz, endFreqHz } = getCombatLogBlipFreqs(severity);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = COMBAT_LOG_BLIP_PROFILE.waveform;
    osc.frequency.setValueAtTime(startFreqHz, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFreqHz),
      now + COMBAT_LOG_BLIP_PROFILE.durationSec
    );

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(COMBAT_LOG_BLIP_PROFILE.lowpassHz, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(COMBAT_LOG_BLIP_PROFILE.gain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + COMBAT_LOG_BLIP_PROFILE.durationSec
    );

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(target);

    osc.start(now);
    osc.stop(now + COMBAT_LOG_BLIP_PROFILE.durationSec + 0.015);
    return true;
  }
}

export { SoundManager as GameAudio };
