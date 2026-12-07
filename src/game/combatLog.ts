import { DEFENSE_BLUEPRINTS } from './rules';
import type {
  DefenseType,
  Domain,
  TurretUpgradeState,
  UpgradeStat,
} from './types';
import { MAX_UPGRADE_TIER, UPGRADE_STAT_META, UPGRADE_STATS } from './upgrades';

export const MAX_COMBAT_LOG_ENTRIES = 15;

export type CombatEventSeverity = 'info' | 'good' | 'warn' | 'critical';

export type CombatEventCategory =
  | 'wave'
  | 'upgrade'
  | 'turret'
  | 'pulse'
  | 'citadel'
  | 'squad';

export interface CombatLogEntry {
  id: string;
  message: string;
  category: CombatEventCategory;
  severity: CombatEventSeverity;
  wave: number;
  timestampLabel: string;
}

export interface AppendCombatEventInput {
  id?: string;
  message: string;
  category: CombatEventCategory;
  severity: CombatEventSeverity;
  wave: number;
  timestampLabel: string;
}

export function formatMissionClock(elapsedSeconds: number): string {
  const clamped = Math.max(0, Math.floor(elapsedSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function appendCombatEvent(
  existing: readonly CombatLogEntry[],
  input: AppendCombatEventInput
): CombatLogEntry[] {
  const entry: CombatLogEntry = {
    id:
      input.id ??
      `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    message: input.message,
    category: input.category,
    severity: input.severity,
    wave: input.wave,
    timestampLabel: input.timestampLabel,
  };
  return [entry, ...existing].slice(0, MAX_COMBAT_LOG_ENTRIES);
}

export function describeWaveThreat(domains: readonly Domain[]): string {
  const hasAir = domains.includes('air');
  const hasSea = domains.includes('sea');
  const hasLand = domains.includes('land');

  if (hasAir && hasSea && hasLand) return 'Multi-Domain Assault';
  if (hasAir) return 'Air Raid';
  if (hasSea && hasLand) return 'Amphibious Assault';
  if (hasSea) return 'Naval Strike';
  return 'Land Assault';
}

export function formatWaveInboundMessage(
  wave: number,
  domains: readonly Domain[]
): string {
  return `Wave ${wave}: ${describeWaveThreat(domains)} Inbound`;
}

export function formatWaveClearedMessage(
  wave: number,
  domains: readonly Domain[]
): string {
  return `Wave ${wave}: ${describeWaveThreat(domains)} Defeated`;
}

export function isDefenseMaxedAllStats(
  type: DefenseType,
  upgrades: TurretUpgradeState
): boolean {
  const levels = upgrades[type];
  if (!levels) return false;
  return UPGRADE_STATS.every((stat) => levels[stat] >= MAX_UPGRADE_TIER);
}

export function formatUpgradeEventMessage(
  type: DefenseType,
  stat: UpgradeStat,
  tier: number,
  upgrades?: TurretUpgradeState
): string {
  const name = DEFENSE_BLUEPRINTS[type].name;
  const statLabel = UPGRADE_STAT_META[stat].label;
  if (upgrades && isDefenseMaxedAllStats(type, upgrades)) {
    return `${name} reached Max Tier`;
  }
  if (tier >= MAX_UPGRADE_TIER) {
    return `${name} ${statLabel} reached Max Tier`;
  }
  return `${name} ${statLabel} upgraded to Mk.${tier}`;
}

export function formatTurretPlacedMessage(type: DefenseType): string {
  return `${DEFENSE_BLUEPRINTS[type].name} deployed`;
}

export function formatTurretSoldMessage(
  type: DefenseType,
  refund: number
): string {
  return `${DEFENSE_BLUEPRINTS[type].name} salvaged (+${refund} Scrap)`;
}

export function formatOrbitalPulseMessage(targetsHit: number): string {
  return targetsHit > 0
    ? `Orbital Pulse discharged (${targetsHit} hostiles struck)`
    : 'Orbital Pulse discharged';
}

export function formatCitadelHitMessage(baseHp: number, maxHp: number): string {
  const pct = Math.max(0, Math.round((baseHp / Math.max(1, maxHp)) * 100));
  if (pct <= 0) return 'Citadel Core breached!';
  if (pct <= 30) return `Critical Alert: Citadel at ${pct}%`;
  return `Citadel Shield impacted (${pct}% remaining)`;
}
