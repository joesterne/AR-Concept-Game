import type {
  DefenseBlueprint,
  DefenseType,
  Domain,
  EnemyArchetype,
  EnemyType,
} from './types';

export const ISLAND_CENTER = { x: 0, y: 0.78, z: -1.35 } as const;
export const ISLAND_RADIUS = 0.92;
export const CORE_CLEARANCE_RADIUS = 0.24;
export const TURRET_CLEARANCE_RADIUS = 0.17;
export const SEA_OUTER_RADIUS = 1.95;
export const STARTING_SCRAP = 220;
export const STARTING_BASE_HP = 100;
export const PULSE_CHARGE_MAX = 100;

export const DEFENSE_BLUEPRINTS: Record<DefenseType, DefenseBlueprint> = {
  pulse: {
    type: 'pulse',
    name: 'Pulse Cannon',
    hotkey: '1',
    cost: 50,
    range: 0.78,
    fireRate: 2.3,
    damage: 18,
    splashRadius: 0,
    slowFactor: 1,
    targetDomains: ['land', 'sea'],
    role: 'Rapid Kinetic · Land & Sea',
    accentHex: '#38bdf8',
    accentColor: 0x38bdf8,
  },
  skylance: {
    type: 'skylance',
    name: 'Sky-Lance AA',
    hotkey: '2',
    cost: 75,
    range: 1.15,
    fireRate: 1.65,
    damage: 28,
    splashRadius: 0,
    slowFactor: 1,
    targetDomains: ['air', 'land'],
    role: 'Tracking Interceptor · Air & Land',
    accentHex: '#a78bfa',
    accentColor: 0xa78bfa,
  },
  mortar: {
    type: 'mortar',
    name: 'Harpoon Mortar',
    hotkey: '3',
    cost: 90,
    range: 1.35,
    fireRate: 0.72,
    damage: 56,
    splashRadius: 0.24,
    slowFactor: 1,
    targetDomains: ['sea', 'land'],
    role: 'Splash Artillery · Sea & Land',
    accentHex: '#f59e0b',
    accentColor: 0xf59e0b,
  },
  aegis: {
    type: 'aegis',
    name: 'Aegis Pylon',
    hotkey: '4',
    cost: 65,
    range: 0.56,
    fireRate: 1.1,
    damage: 10,
    splashRadius: 0.52,
    slowFactor: 0.55,
    targetDomains: ['land', 'air', 'sea'],
    role: 'Slow Field & All-Domain Pulse',
    accentHex: '#2dd4bf',
    accentColor: 0x2dd4bf,
  },
};

export const ENEMY_ARCHETYPES: Record<EnemyType, EnemyArchetype> = {
  scuttler: {
    type: 'scuttler',
    name: 'Dune Scuttler',
    domain: 'land',
    baseHp: 42,
    baseSpeed: 0.24,
    rewardScrap: 14,
    rewardScore: 100,
    baseDamage: 8,
    altitude: 0,
    hitRadius: 0.065,
    colorHex: 0xd97706,
    accentHex: 0xfef08a,
  },
  walker: {
    type: 'walker',
    name: 'Siege Walker',
    domain: 'land',
    baseHp: 135,
    baseSpeed: 0.13,
    rewardScrap: 28,
    rewardScore: 240,
    baseDamage: 16,
    altitude: 0,
    hitRadius: 0.09,
    colorHex: 0xb91c1c,
    accentHex: 0xfca5a5,
  },
  viper: {
    type: 'viper',
    name: 'Viper Drone',
    domain: 'air',
    baseHp: 52,
    baseSpeed: 0.28,
    rewardScrap: 18,
    rewardScore: 140,
    baseDamage: 10,
    altitude: 0.34,
    hitRadius: 0.075,
    colorHex: 0x7c3aed,
    accentHex: 0xddd6fe,
  },
  bomber: {
    type: 'bomber',
    name: 'Zeppelin Bomber',
    domain: 'air',
    baseHp: 175,
    baseSpeed: 0.12,
    rewardScrap: 36,
    rewardScore: 320,
    baseDamage: 20,
    altitude: 0.44,
    hitRadius: 0.11,
    colorHex: 0x4338ca,
    accentHex: 0xf472b6,
  },
  skiff: {
    type: 'skiff',
    name: 'Corsair Skiff',
    domain: 'sea',
    baseHp: 64,
    baseSpeed: 0.21,
    rewardScrap: 20,
    rewardScore: 160,
    baseDamage: 11,
    altitude: -0.02,
    hitRadius: 0.08,
    colorHex: 0x0284c7,
    accentHex: 0x7dd3fc,
  },
  ironclad: {
    type: 'ironclad',
    name: 'Leviathan Ironclad',
    domain: 'sea',
    baseHp: 220,
    baseSpeed: 0.1,
    rewardScrap: 45,
    rewardScore: 420,
    baseDamage: 24,
    altitude: -0.02,
    hitRadius: 0.12,
    colorHex: 0x1e3a8a,
    accentHex: 0x38bdf8,
  },
};

export interface WaveSpawnEntry {
  enemyType: EnemyType;
  delay: number;
  laneIndex: number;
}

export interface WavePlan {
  wave: number;
  hpMultiplier: number;
  speedMultiplier: number;
  domains: Domain[];
  spawns: WaveSpawnEntry[];
  clearBonusScrap: number;
  clearBonusScore: number;
}

export function computeWavePlan(wave: number): WavePlan {
  const safeWave = Math.max(1, Math.floor(wave));
  const hpMultiplier = 1 + (safeWave - 1) * 0.22;
  const speedMultiplier = 1 + Math.min(0.85, (safeWave - 1) * 0.065);
  const totalCount = 5 + safeWave * 3 + Math.floor(safeWave / 3) * 2;
  const baseInterval = Math.max(0.45, 1.35 - safeWave * 0.07);

  const pool: EnemyType[] = ['scuttler'];
  if (safeWave >= 2) pool.push('skiff');
  if (safeWave >= 3) pool.push('viper');
  if (safeWave >= 4) pool.push('walker');
  if (safeWave >= 5) pool.push('bomber');
  if (safeWave >= 6) pool.push('ironclad');

  const domainsSet = new Set<Domain>();
  const spawns: WaveSpawnEntry[] = [];
  let cursorTime = 0.4;

  for (let i = 0; i < totalCount; i++) {
    let enemyType: EnemyType;
    if (safeWave === 1) {
      enemyType = 'scuttler';
    } else if (safeWave === 2) {
      enemyType = i % 3 === 1 ? 'skiff' : 'scuttler';
    } else if (safeWave === 3) {
      const mod = i % 3;
      enemyType = mod === 0 ? 'scuttler' : mod === 1 ? 'skiff' : 'viper';
    } else {
      // Deterministic weighted mix that escalates heavy elites with wave
      const idx = (i * 7 + safeWave * 3) % pool.length;
      enemyType = pool[idx];
      if (safeWave >= 4 && i === totalCount - 1) {
        enemyType = safeWave % 3 === 0 ? 'ironclad' : safeWave % 2 === 0 ? 'bomber' : 'walker';
      }
    }

    domainsSet.add(ENEMY_ARCHETYPES[enemyType].domain);
    spawns.push({
      enemyType,
      delay: cursorTime,
      laneIndex: (i + safeWave) % 6,
    });
    cursorTime += baseInterval * (i % 4 === 3 ? 0.6 : 1);
  }

  return {
    wave: safeWave,
    hpMultiplier,
    speedMultiplier,
    domains: Array.from(domainsSet),
    spawns,
    clearBonusScrap: 45 + safeWave * 15,
    clearBonusScore: 250 * safeWave,
  };
}

export function canAfford(scrap: number, type: DefenseType): boolean {
  return scrap >= DEFENSE_BLUEPRINTS[type].cost;
}

export function canTargetDomain(
  defenseType: DefenseType,
  enemyDomain: Domain
): boolean {
  return DEFENSE_BLUEPRINTS[defenseType].targetDomains.includes(enemyDomain);
}

export function snapToIslandPoint(
  localX: number,
  localZ: number,
  islandRadius = ISLAND_RADIUS,
  coreRadius = CORE_CLEARANCE_RADIUS
): { x: number; z: number } {
  const dist = Math.hypot(localX, localZ);
  const maxR = islandRadius - 0.1;
  const minR = coreRadius + 0.04;
  if (dist < 1e-4) {
    return { x: minR, z: 0 };
  }
  const clamped = Math.max(minR, Math.min(maxR, dist));
  const scale = clamped / dist;
  return {
    x: Number((localX * scale).toFixed(4)),
    z: Number((localZ * scale).toFixed(4)),
  };
}

export function isValidPlacement(
  localX: number,
  localZ: number,
  existingTurrets: ReadonlyArray<{ id?: string; x: number; z: number }>,
  ignoreId?: string,
  islandRadius = ISLAND_RADIUS,
  coreRadius = CORE_CLEARANCE_RADIUS,
  turretClearance = TURRET_CLEARANCE_RADIUS
): { valid: boolean; reason?: string } {
  const distFromCenter = Math.hypot(localX, localZ);
  if (distFromCenter < coreRadius) {
    return { valid: false, reason: 'Too close to Citadel Core' };
  }
  if (distFromCenter > islandRadius - 0.07) {
    return { valid: false, reason: 'Outside Bastion perimeter' };
  }
  for (const t of existingTurrets) {
    if (ignoreId && t.id === ignoreId) continue;
    if (Math.hypot(localX - t.x, localZ - t.z) < turretClearance) {
      return { valid: false, reason: 'Too close to another defense' };
    }
  }
  return { valid: true };
}

export function calculateKillReward(
  enemyType: EnemyType,
  wave: number
): { scrap: number; score: number } {
  const arch = ENEMY_ARCHETYPES[enemyType];
  const waveBonus = 1 + (Math.max(1, wave) - 1) * 0.12;
  return {
    scrap: Math.round(arch.rewardScrap * (1 + (Math.max(1, wave) - 1) * 0.04)),
    score: Math.round(arch.rewardScore * waveBonus),
  };
}

export function calculateTurretRefund(type: DefenseType): number {
  return Math.round(DEFENSE_BLUEPRINTS[type].cost * 0.7);
}

export function sanitizePlayerName(raw: string): string {
  const trimmed = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 18);
  return trimmed.length > 0 ? trimmed : 'Commander';
}

export const DEFENSE_ORDER: readonly DefenseType[] = [
  'pulse',
  'skylance',
  'mortar',
  'aegis',
];

export function cycleDefenseType(
  current: DefenseType,
  delta: 1 | -1 = 1
): DefenseType {
  const idx = DEFENSE_ORDER.indexOf(current);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx =
    (safeIdx + delta + DEFENSE_ORDER.length) % DEFENSE_ORDER.length;
  return DEFENSE_ORDER[nextIdx];
}

export function clampArenaScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.max(0.55, Math.min(1.65, Number(scale.toFixed(3))));
}

export function computeArenaPlacementFromHead(
  headPos: { x: number; y: number; z: number },
  headYawRadians: number,
  distance = 1.15,
  heightOffset = -0.46
): { x: number; y: number; z: number; rotationY: number } {
  // Forward vector in XZ plane for Three.js camera facing -Z when yaw = 0
  const forwardX = -Math.sin(headYawRadians);
  const forwardZ = -Math.cos(headYawRadians);
  const x = Number((headPos.x + forwardX * distance).toFixed(4));
  const z = Number((headPos.z + forwardZ * distance).toFixed(4));
  const y = Number(Math.max(0.32, Math.min(1.45, headPos.y + heightOffset)).toFixed(4));
  return {
    x,
    y,
    z,
    rotationY: Number(headYawRadians.toFixed(4)),
  };
}

export type XRDeviceProfile = 'quest' | 'android-xr' | 'desktop';

export function detectXRDeviceProfile(userAgent: string): XRDeviceProfile {
  if (/OculusBrowser|Quest\s*3|Quest\s*2|Quest\s*Pro|Meta Quest/i.test(userAgent)) {
    return 'quest';
  }
  if (/Android\s*XR|Galaxy\s*XR|XREAL/i.test(userAgent)) {
    return 'android-xr';
  }
  return 'desktop';
}

