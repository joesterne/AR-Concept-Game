import { ENEMY_ARCHETYPES } from './rules';
import type { DefenseType, Domain, EnemyArchetype, EnemyType } from './types';

export interface BestiaryEntry {
  type: EnemyType;
  name: string;
  domain: Domain;
  classification: string;
  unlockWave: number;
  threatTier: 'Standard' | 'Skirmisher' | 'Heavy Siege' | 'Apex';
  behaviorSummary: string;
  vulnerabilities: string[];
  recommendedDefenses: DefenseType[];
  tacticalTips: string[];
  archetype: EnemyArchetype;
}

const BESTIARY_DATA: readonly Omit<BestiaryEntry, 'name' | 'domain' | 'archetype'>[] = [
  {
    type: 'scuttler',
    classification: 'Fast Swarm Raider',
    unlockWave: 1,
    threatTier: 'Standard',
    behaviorSummary:
      'Advances straight down island causeways in tight packs to overwhelm outer perimeters.',
    vulnerabilities: [
      'Low hull integrity breaks rapidly under sustained Pulse Cannon fire.',
      'Vulnerable to Aegis Pylon slow fields and direct hand-pinch kinetic zaps.',
    ],
    recommendedDefenses: ['pulse', 'aegis'],
    tacticalTips: [
      'Position Pulse Cannons near causeway entrances to thin packs before they reach the Citadel.',
      'Pair an Aegis Pylon near chokepoints to double the time turrets have to pick off stragglers.',
    ],
  },
  {
    type: 'walker',
    classification: 'Armored Siege Mech',
    unlockWave: 4,
    threatTier: 'Heavy Siege',
    behaviorSummary:
      'Marches slowly along land lanes and halts at medium range to bombard the Citadel with heavy shells.',
    vulnerabilities: [
      'Heavy armor takes massive burst damage from Harpoon Mortar shells.',
      'Slow movement speed exposes it to overlapping crossfire and Orbital Pulse.',
    ],
    recommendedDefenses: ['mortar', 'pulse', 'aegis'],
    tacticalTips: [
      'Prioritize Harpoon Mortars along inner rings so siege shells hit walkers before they wind up.',
      'Watch for its red ground telegraph ring and fire an Orbital Pulse or pinch-zap to interrupt.',
    ],
  },
  {
    type: 'viper',
    classification: 'Agile Flank Rotorcraft',
    unlockWave: 3,
    threatTier: 'Skirmisher',
    behaviorSummary:
      'Flies above turret elevation in weaving spiral paths, bypassing ground-only coastal defenses.',
    vulnerabilities: [
      'Fragile airframe is shredded quickly by Sky-Lance AA tracking bolts.',
      'Slowed across all altitudes by Aegis Pylon stasis pulses and Orbital Pulse.',
    ],
    recommendedDefenses: ['skylance', 'aegis'],
    tacticalTips: [
      'Place at least one Sky-Lance AA before Wave 3; Pulse Cannons and Mortars cannot target air units.',
      'Center Sky-Lance AA near the Citadel ring so its 1.15m tracking radius covers spiral approaches.',
    ],
  },
  {
    type: 'bomber',
    classification: 'High-Altitude Heavy Airship',
    unlockWave: 5,
    threatTier: 'Heavy Siege',
    behaviorSummary:
      'Cruises high above the sea ring and drops heavy payloads onto the Citadel once inside siege range.',
    vulnerabilities: [
      'Large hitbox and slow cruise speed allow continuous Sky-Lance AA lock-on.',
      'Aegis Pylon ticks ignore altitude and strip its speed for extended AA focus fire.',
    ],
    recommendedDefenses: ['skylance', 'aegis'],
    tacticalTips: [
      'Stack two Sky-Lance AA batteries on opposite flanks so bombers stay under fire from entry to core.',
      'Save Orbital Pulse for Wave 5+ air-heavy formations to slow bombers and clear escort drones.',
    ],
  },
  {
    type: 'skiff',
    classification: 'Coastal Raider Hydrofoil',
    unlockWave: 2,
    threatTier: 'Skirmisher',
    behaviorSummary:
      'Weaves laterally through the outer sea arena before closing toward the island beachhead.',
    vulnerabilities: [
      'Light hull cracks fast under Pulse Cannon fire once entering coastal range.',
      'Tight weaving packs take full splash damage from Harpoon Mortar salvos.',
    ],
    recommendedDefenses: ['pulse', 'mortar', 'aegis'],
    tacticalTips: [
      'Place turrets close to the coastal rim rather than the center so skiffs enter firing arcs early.',
      'Sky-Lance AA cannot engage sea vessels—use Pulse Cannons or Mortars on shoreline lanes.',
    ],
  },
  {
    type: 'ironclad',
    classification: 'Armored Dreadnought',
    unlockWave: 6,
    threatTier: 'Apex',
    behaviorSummary:
      'Anchors in the outer sea ring and fires devastating long-range naval barrages at the Citadel.',
    vulnerabilities: [
      'Long-range Harpoon Mortar artillery reaches deep into the sea ring to crack its armor.',
      'Slow turn and drift rate make it an easy anchor target for clustered shore batteries.',
    ],
    recommendedDefenses: ['mortar', 'pulse', 'aegis'],
    tacticalTips: [
      'Ironclads stop well offshore at 1.04m—only Harpoon Mortars and rim-mounted Pulse Cannons reach them.',
      'Combine rim Harpoon Mortars with an Orbital Pulse detonation when multiple Ironclads anchor together.',
    ],
  },
];

export const BESTIARY_ENTRIES: readonly BestiaryEntry[] = BESTIARY_DATA.map((entry) => {
  const archetype = ENEMY_ARCHETYPES[entry.type];
  return {
    ...entry,
    name: archetype.name,
    domain: archetype.domain,
    archetype,
  };
});

export function filterBestiaryByDomain(domain: 'all' | Domain): BestiaryEntry[] {
  if (domain === 'all') return [...BESTIARY_ENTRIES];
  return BESTIARY_ENTRIES.filter((entry) => entry.domain === domain);
}

export function getBestiaryEntry(type: EnemyType): BestiaryEntry {
  const found = BESTIARY_ENTRIES.find((entry) => entry.type === type);
  if (!found) {
    throw new Error(`Unknown enemy bestiary entry: ${type}`);
  }
  return found;
}
