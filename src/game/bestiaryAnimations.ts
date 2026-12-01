import type { EnemyType } from './types';

export type BestiaryAnimMode = 'idle' | 'attack';

export interface BestiaryAnimationProfile {
  type: EnemyType;
  idleLabel: string;
  attackLabel: string;
  cycleDurationSec: number;
  windupStart: number;
  strikeStart: number;
  recoverStart: number;
}

export interface BestiaryPoseSample {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  glowIntensity: number;
  recoilImpulse: number;
  telegraphAlpha: number;
  telegraphScale: number;
  propSpinSpeed: number;
}

export const BESTIARY_ANIMATION_PROFILES: Record<EnemyType, BestiaryAnimationProfile> = {
  scuttler: {
    type: 'scuttler',
    idleLabel: 'Perimeter Scuttle',
    attackLabel: 'Carapace Lunge',
    cycleDurationSec: 1.8,
    windupStart: 0.15,
    strikeStart: 0.42,
    recoverStart: 0.65,
  },
  walker: {
    type: 'walker',
    idleLabel: 'Hydraulic Stance',
    attackLabel: 'Siege Cannon Salvo',
    cycleDurationSec: 2.6,
    windupStart: 0.18,
    strikeStart: 0.54,
    recoverStart: 0.72,
  },
  viper: {
    type: 'viper',
    idleLabel: 'Spiral Hover',
    attackLabel: 'Dive Strafe Burst',
    cycleDurationSec: 2.0,
    windupStart: 0.16,
    strikeStart: 0.44,
    recoverStart: 0.68,
  },
  bomber: {
    type: 'bomber',
    idleLabel: 'Buoyant Cruise',
    attackLabel: 'Payload Drop',
    cycleDurationSec: 2.8,
    windupStart: 0.2,
    strikeStart: 0.56,
    recoverStart: 0.76,
  },
  skiff: {
    type: 'skiff',
    idleLabel: 'Wave Skim',
    attackLabel: 'Bow Repeater Burst',
    cycleDurationSec: 2.1,
    windupStart: 0.18,
    strikeStart: 0.46,
    recoverStart: 0.68,
  },
  ironclad: {
    type: 'ironclad',
    idleLabel: 'Heavy Swell',
    attackLabel: 'Broadside Barrage',
    cycleDurationSec: 3.0,
    windupStart: 0.22,
    strikeStart: 0.58,
    recoverStart: 0.76,
  },
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes deterministic, subtle idle or telegraphed attack transforms for a bestiary unit.
 * Shared by both unit tests and the 3D Mixed Reality spatial bestiary showcase.
 */
export function evaluateBestiaryPose(
  type: EnemyType,
  mode: BestiaryAnimMode,
  elapsedSec: number
): BestiaryPoseSample {
  const profile = BESTIARY_ANIMATION_PROFILES[type];
  const safeT = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;

  // Base subtle idle motion per unit archetype
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  let rotX = 0;
  let rotY = 0;
  let rotZ = 0;
  let scale = 1;
  let glowIntensity = 0.85;
  let recoilImpulse = 0;
  let telegraphAlpha = 0;
  let telegraphScale = 1;
  let propSpinSpeed = type === 'bomber' ? 12 : 0;

  if (type === 'scuttler') {
    offsetY = Math.abs(Math.sin(safeT * 5.2)) * 0.005;
    rotZ = Math.sin(safeT * 5.2) * 0.055;
    rotY = Math.sin(safeT * 1.4) * 0.12;
    glowIntensity = 0.8 + Math.sin(safeT * 4.0) * 0.15;
  } else if (type === 'walker') {
    offsetY = Math.sin(safeT * 2.1) * 0.004;
    rotX = Math.sin(safeT * 2.1) * 0.03;
    rotY = Math.sin(safeT * 0.9) * 0.14;
    glowIntensity = 0.85 + Math.sin(safeT * 2.6) * 0.12;
  } else if (type === 'viper') {
    offsetX = Math.sin(safeT * 2.2) * 0.014;
    offsetY = 0.024 + Math.sin(safeT * 3.4) * 0.01;
    rotZ = -Math.cos(safeT * 2.2) * 0.11;
    rotX = Math.sin(safeT * 2.7) * 0.05;
    glowIntensity = 0.9 + Math.sin(safeT * 4.5) * 0.18;
  } else if (type === 'bomber') {
    offsetY = 0.026 + Math.sin(safeT * 1.6) * 0.009;
    rotX = Math.sin(safeT * 1.4) * 0.035;
    rotZ = Math.cos(safeT * 1.1) * 0.04;
    propSpinSpeed = 14;
  } else if (type === 'skiff') {
    offsetY = Math.sin(safeT * 3.0) * 0.006;
    rotX = Math.sin(safeT * 2.6) * 0.05;
    rotZ = Math.cos(safeT * 2.2) * 0.065;
  } else {
    // ironclad
    offsetY = Math.sin(safeT * 1.5) * 0.005;
    rotZ = Math.sin(safeT * 1.25) * 0.04;
    rotX = Math.cos(safeT * 1.1) * 0.025;
  }

  if (mode === 'idle') {
    return {
      offsetX,
      offsetY,
      offsetZ,
      rotX,
      rotY,
      rotZ,
      scale,
      glowIntensity,
      recoilImpulse,
      telegraphAlpha,
      telegraphScale,
      propSpinSpeed,
    };
  }

  // Attack cycle phase [0, 1)
  const phase = (safeT % profile.cycleDurationSec) / profile.cycleDurationSec;
  const inWindup = phase >= profile.windupStart && phase < profile.strikeStart;
  const inStrike = phase >= profile.strikeStart && phase < profile.recoverStart;
  const inRecover = phase >= profile.recoverStart;

  if (inWindup) {
    const u = smoothstep(profile.windupStart, profile.strikeStart, phase);
    telegraphAlpha = 0.35 + u * 0.55;
    telegraphScale = 0.85 + Math.sin(u * Math.PI) * 0.32;
    glowIntensity = 0.9 + u * 0.9;
    // Slight anticipation crouch / pull-back
    offsetZ -= u * 0.016;
    rotX -= u * 0.06;
  } else if (inStrike) {
    const s = smoothstep(profile.strikeStart, profile.recoverStart, phase);
    const burst = Math.sin(s * Math.PI);
    recoilImpulse = burst;
    glowIntensity = 1.1 + burst * 1.4;
    telegraphAlpha = (1 - s) * 0.65;
    telegraphScale = 1.05 + s * 0.35;

    if (type === 'scuttler' || type === 'viper' || type === 'skiff') {
      // Forward lunge / strafe burst
      offsetZ += burst * 0.036;
      rotX += burst * 0.14;
      scale = 1 + burst * 0.06;
    } else if (type === 'bomber') {
      // Payload drop upward kick
      offsetY += burst * 0.024;
      rotX -= burst * 0.1;
      propSpinSpeed = 24;
    } else if (type === 'ironclad') {
      // Heavy broadside roll + recoil
      offsetZ -= burst * 0.022;
      rotZ += burst * 0.14;
    } else {
      // Siege walker cannon kickback
      offsetZ -= burst * 0.028;
      rotX -= burst * 0.14;
    }
  } else if (inRecover) {
    const r = smoothstep(profile.recoverStart, 1.0, phase);
    offsetZ *= 1 - r * 0.5;
    glowIntensity = 0.85 + (1 - r) * 0.25;
  }

  return {
    offsetX,
    offsetY,
    offsetZ,
    rotX,
    rotY,
    rotZ,
    scale,
    glowIntensity,
    recoilImpulse,
    telegraphAlpha,
    telegraphScale,
    propSpinSpeed,
  };
}
