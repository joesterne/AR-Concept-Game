import type { CombatEventSeverity } from './combatLog';
import { ENEMY_ARCHETYPES } from './rules';
import type { DefenseType, Domain, EnemyType } from './types';

export interface SpatialPosition {
  x: number;
  y: number;
  z: number;
}

export interface ListenerPose {
  position: SpatialPosition;
  right: SpatialPosition;
  forward: SpatialPosition;
  up: SpatialPosition;
}

export interface SpatialAudioParams {
  pan: number;
  gainScale: number;
  filterBiasHz: number;
  distance: number;
}

export interface UnitEntryCueProfile {
  type: EnemyType;
  domain: Domain;
  label: string;
  waveform: OscillatorType;
  startFreqHz: number;
  endFreqHz: number;
  harmonicRatio: number;
  durationSec: number;
  gain: number;
  noiseMix: number;
  cooldownMs: number;
}

export interface TurretFireCueProfile {
  type: DefenseType;
  label: string;
  waveform: OscillatorType;
  startFreqHz: number;
  endFreqHz: number;
  harmonicRatio: number;
  durationSec: number;
  gain: number;
  noiseMix: number;
  cooldownMs: number;
}

export const DEFAULT_LISTENER_POSE: ListenerPose = {
  position: { x: 0, y: 1.6, z: 0 },
  right: { x: 1, y: 0, z: 0 },
  forward: { x: 0, y: 0, z: -1 },
  up: { x: 0, y: 1, z: 0 },
};

export const UNIT_ENTRY_CUE_PROFILES: Record<EnemyType, UnitEntryCueProfile> = {
  scuttler: {
    type: 'scuttler',
    domain: ENEMY_ARCHETYPES.scuttler.domain,
    label: 'Land Skitter Entry',
    waveform: 'triangle',
    startFreqHz: 210,
    endFreqHz: 135,
    harmonicRatio: 1.48,
    durationSec: 0.14,
    gain: 0.085,
    noiseMix: 0.12,
    cooldownMs: 260,
  },
  walker: {
    type: 'walker',
    domain: ENEMY_ARCHETYPES.walker.domain,
    label: 'Land Siege Stomp',
    waveform: 'sawtooth',
    startFreqHz: 112,
    endFreqHz: 48,
    harmonicRatio: 0.5,
    durationSec: 0.34,
    gain: 0.14,
    noiseMix: 0.18,
    cooldownMs: 420,
  },
  viper: {
    type: 'viper',
    domain: ENEMY_ARCHETYPES.viper.domain,
    label: 'Air Turbine Whoosh',
    waveform: 'sine',
    startFreqHz: 520,
    endFreqHz: 940,
    harmonicRatio: 1.5,
    durationSec: 0.24,
    gain: 0.09,
    noiseMix: 0.25,
    cooldownMs: 280,
  },
  bomber: {
    type: 'bomber',
    domain: ENEMY_ARCHETYPES.bomber.domain,
    label: 'Airship Horn & Prop Thrum',
    waveform: 'triangle',
    startFreqHz: 168,
    endFreqHz: 212,
    harmonicRatio: 1.25,
    durationSec: 0.42,
    gain: 0.135,
    noiseMix: 0.2,
    cooldownMs: 480,
  },
  skiff: {
    type: 'skiff',
    domain: ENEMY_ARCHETYPES.skiff.domain,
    label: 'Sea Sonar & Wake Splash',
    waveform: 'sine',
    startFreqHz: 690,
    endFreqHz: 460,
    harmonicRatio: 1.33,
    durationSec: 0.22,
    gain: 0.095,
    noiseMix: 0.3,
    cooldownMs: 280,
  },
  ironclad: {
    type: 'ironclad',
    domain: ENEMY_ARCHETYPES.ironclad.domain,
    label: 'Sea Dreadnought Foghorn',
    waveform: 'sawtooth',
    startFreqHz: 96,
    endFreqHz: 84,
    harmonicRatio: 1.5,
    durationSec: 0.48,
    gain: 0.145,
    noiseMix: 0.22,
    cooldownMs: 520,
  },
};

export const TURRET_FIRE_CUE_PROFILES: Record<DefenseType, TurretFireCueProfile> = {
  pulse: {
    type: 'pulse',
    label: 'Pulse Kinetic Snap',
    waveform: 'sawtooth',
    startFreqHz: 560,
    endFreqHz: 170,
    harmonicRatio: 1.5,
    durationSec: 0.075,
    gain: 0.055,
    noiseMix: 0.08,
    cooldownMs: 75,
  },
  skylance: {
    type: 'skylance',
    label: 'Sky-Lance AA Chirp',
    waveform: 'sine',
    startFreqHz: 1080,
    endFreqHz: 430,
    harmonicRatio: 2.0,
    durationSec: 0.135,
    gain: 0.068,
    noiseMix: 0.06,
    cooldownMs: 110,
  },
  mortar: {
    type: 'mortar',
    label: 'Harpoon Mortar Thump',
    waveform: 'triangle',
    startFreqHz: 156,
    endFreqHz: 44,
    harmonicRatio: 0.75,
    durationSec: 0.25,
    gain: 0.135,
    noiseMix: 0.24,
    cooldownMs: 160,
  },
  aegis: {
    type: 'aegis',
    label: 'Aegis Harmonic Pulse',
    waveform: 'sine',
    startFreqHz: 620,
    endFreqHz: 880,
    harmonicRatio: 1.5,
    durationSec: 0.16,
    gain: 0.058,
    noiseMix: 0.04,
    cooldownMs: 180,
  },
};

export interface CombatLogBlipProfile {
  label: string;
  waveform: OscillatorType;
  startFreqHz: number;
  endFreqHz: number;
  lowpassHz: number;
  durationSec: number;
  gain: number;
  cooldownMs: number;
}

export const COMBAT_LOG_BLIP_PROFILE: CombatLogBlipProfile = {
  label: 'Combat Log Telemetry Blip',
  waveform: 'sine',
  startFreqHz: 150,
  endFreqHz: 108,
  lowpassHz: 360,
  durationSec: 0.085,
  gain: 0.048,
  cooldownMs: 90,
};

export function getCombatLogBlipFreqs(severity: CombatEventSeverity): {
  startFreqHz: number;
  endFreqHz: number;
} {
  switch (severity) {
    case 'good':
      return { startFreqHz: 162, endFreqHz: 124 };
    case 'warn':
      return { startFreqHz: 136, endFreqHz: 96 };
    case 'critical':
      return { startFreqHz: 122, endFreqHz: 84 };
    case 'info':
    default:
      return {
        startFreqHz: COMBAT_LOG_BLIP_PROFILE.startFreqHz,
        endFreqHz: COMBAT_LOG_BLIP_PROFILE.endFreqHz,
      };
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function computeSpatialCueParams(
  worldPos: SpatialPosition,
  listener: ListenerPose = DEFAULT_LISTENER_POSE
): SpatialAudioParams {
  const rx = worldPos.x - listener.position.x;
  const ry = worldPos.y - listener.position.y;
  const rz = worldPos.z - listener.position.z;
  const distance = Math.hypot(rx, ry, rz);

  const rightDot =
    rx * listener.right.x + ry * listener.right.y + rz * listener.right.z;
  const forwardDot =
    rx * listener.forward.x + ry * listener.forward.y + rz * listener.forward.z;

  const pan = clamp(rightDot / 1.35, -0.92, 0.92);
  const gainScale = clamp(1 / (1 + 0.28 * Math.max(0, distance - 0.65)), 0.28, 1);

  // Front/back + elevation spectral shaping: behind = slightly warmer, elevated = airier
  const frontBackBias = forwardDot < 0 ? -450 : 120;
  const elevationBias = clamp(ry * 420, -240, 420);
  const filterBiasHz = frontBackBias + elevationBias;

  return { pan, gainScale, filterBiasHz, distance };
}

export class SoundCooldownTracker {
  private lastCueTimeMs = new Map<string, number>();

  public tryAcquire(cueKey: string, nowMs: number, cooldownMs: number): boolean {
    const prev = this.lastCueTimeMs.get(cueKey);
    if (prev !== undefined && nowMs - prev < cooldownMs) {
      return false;
    }
    this.lastCueTimeMs.set(cueKey, nowMs);
    return true;
  }

  public reset(): void {
    this.lastCueTimeMs.clear();
  }
}
