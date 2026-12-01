import { DEFENSE_BLUEPRINTS, DEFENSE_ORDER } from './rules';
import type {
  DefenseType,
  TurretUpgradeLevels,
  TurretUpgradeState,
  UpgradeStat,
} from './types';

export const MAX_UPGRADE_TIER = 3;

export const UPGRADE_STATS: readonly UpgradeStat[] = [
  'damage',
  'fireRate',
  'range',
];

export interface UpgradeStatMeta {
  stat: UpgradeStat;
  label: string;
  shortLabel: string;
  stepPercent: number;
  bonusPerTier: number;
  costMultiplier: number;
}

export const UPGRADE_STAT_META: Record<UpgradeStat, UpgradeStatMeta> = {
  damage: {
    stat: 'damage',
    label: 'Damage',
    shortLabel: 'DMG',
    stepPercent: 22,
    bonusPerTier: 0.22,
    costMultiplier: 1.0,
  },
  fireRate: {
    stat: 'fireRate',
    label: 'Fire Rate',
    shortLabel: 'RATE',
    stepPercent: 18,
    bonusPerTier: 0.18,
    costMultiplier: 0.95,
  },
  range: {
    stat: 'range',
    label: 'Target Range',
    shortLabel: 'RNG',
    stepPercent: 15,
    bonusPerTier: 0.15,
    costMultiplier: 0.85,
  },
};

export interface EffectiveTurretStats {
  type: DefenseType;
  damage: number;
  fireRate: number;
  range: number;
  splashRadius: number;
  slowFactor: number;
  damageTier: number;
  fireRateTier: number;
  rangeTier: number;
  totalTier: number;
  rangeScale: number;
}

export function createInitialUpgrades(): TurretUpgradeState {
  return {
    pulse: { damage: 0, fireRate: 0, range: 0 },
    skylance: { damage: 0, fireRate: 0, range: 0 },
    mortar: { damage: 0, fireRate: 0, range: 0 },
    aegis: { damage: 0, fireRate: 0, range: 0 },
  };
}

export function cloneUpgrades(source: TurretUpgradeState): TurretUpgradeState {
  const copy = createInitialUpgrades();
  for (const type of DEFENSE_ORDER) {
    const srcLevels: TurretUpgradeLevels | undefined = source[type];
    if (!srcLevels) continue;
    copy[type] = {
      damage: clampUpgradeTier(srcLevels.damage),
      fireRate: clampUpgradeTier(srcLevels.fireRate),
      range: clampUpgradeTier(srcLevels.range),
    };
  }
  return copy;
}

export function clampUpgradeTier(tier: number): number {
  if (!Number.isFinite(tier)) return 0;
  return Math.max(0, Math.min(MAX_UPGRADE_TIER, Math.floor(tier)));
}

export function calculateUpgradeCost(
  type: DefenseType,
  stat: UpgradeStat,
  currentTier: number
): number | null {
  const safeTier = clampUpgradeTier(currentTier);
  if (safeTier >= MAX_UPGRADE_TIER) return null;
  const bp = DEFENSE_BLUEPRINTS[type];
  const meta = UPGRADE_STAT_META[stat];
  const raw = bp.cost * (0.7 + safeTier * 0.52) * meta.costMultiplier;
  return Math.max(25, Math.round(raw / 5) * 5);
}

export function canAffordUpgrade(
  scrap: number,
  type: DefenseType,
  stat: UpgradeStat,
  currentTier: number
): boolean {
  const cost = calculateUpgradeCost(type, stat, currentTier);
  if (cost === null) return false;
  return scrap >= cost;
}

export function computeEffectiveTurretStats(
  type: DefenseType,
  upgrades: TurretUpgradeState
): EffectiveTurretStats {
  const bp = DEFENSE_BLUEPRINTS[type];
  const levels = upgrades[type] ?? { damage: 0, fireRate: 0, range: 0 };
  const damageTier = clampUpgradeTier(levels.damage);
  const fireRateTier = clampUpgradeTier(levels.fireRate);
  const rangeTier = clampUpgradeTier(levels.range);

  const damageMult = 1 + damageTier * UPGRADE_STAT_META.damage.bonusPerTier;
  const fireRateMult = 1 + fireRateTier * UPGRADE_STAT_META.fireRate.bonusPerTier;
  const rangeScale = 1 + rangeTier * UPGRADE_STAT_META.range.bonusPerTier;

  return {
    type,
    damage: Math.round(bp.damage * damageMult),
    fireRate: Number((bp.fireRate * fireRateMult).toFixed(2)),
    range: Number((bp.range * rangeScale).toFixed(3)),
    splashRadius:
      bp.splashRadius > 0
        ? Number((bp.splashRadius * (1 + rangeTier * 0.08)).toFixed(3))
        : 0,
    slowFactor: bp.slowFactor,
    damageTier,
    fireRateTier,
    rangeTier,
    totalTier: damageTier + fireRateTier + rangeTier,
    rangeScale,
  };
}
