import type { AREnvironmentId } from './arEnvironments';
import type { CombatLogEntry } from './combatLog';

export type Domain = 'land' | 'air' | 'sea';

export type DefenseType = 'pulse' | 'skylance' | 'mortar' | 'aegis';

export type EnemyType =
  | 'scuttler'
  | 'walker'
  | 'viper'
  | 'bomber'
  | 'skiff'
  | 'ironclad';

export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export interface DefenseBlueprint {
  type: DefenseType;
  name: string;
  hotkey: string;
  cost: number;
  range: number;
  fireRate: number;
  damage: number;
  splashRadius: number;
  slowFactor: number;
  targetDomains: readonly Domain[];
  role: string;
  accentHex: string;
  accentColor: number;
}

export interface EnemyArchetype {
  type: EnemyType;
  name: string;
  domain: Domain;
  baseHp: number;
  baseSpeed: number;
  rewardScrap: number;
  rewardScore: number;
  baseDamage: number;
  altitude: number;
  hitRadius: number;
  colorHex: number;
  accentHex: number;
}

export interface TurretData {
  id: string;
  type: DefenseType;
  x: number;
  z: number;
  rotationY: number;
  ownerId: string;
  ownerName: string;
  ownerColor: string;
  cooldown: number;
  level: number;
}

export interface EnemyData {
  id: string;
  type: EnemyType;
  domain: Domain;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  speed: number;
  laneAngle: number;
  orbitPhase: number;
  slowTimer: number;
  hitFlashTimer: number;
  telegraphTimer: number;
  attackTimer: number;
  dead: boolean;
  koTimer: number;
  rewardScrap: number;
  rewardScore: number;
  baseDamage: number;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  wave: number;
  kills: number;
  mode: 'solo' | 'coop';
  squadNames?: string[];
  createdAt: string;
}

export interface CoopPlayerInfo {
  id: string;
  name: string;
  color: string;
  cursorX: number;
  cursorY: number;
  cursorZ: number;
  pinching: boolean;
  isHost: boolean;
}

export interface CoopRoomSummary {
  roomCode: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  wave: number;
  status: 'lobby' | 'playing';
}

export type UpgradeStat = 'damage' | 'fireRate' | 'range';

export type TurretUpgradeLevels = Record<UpgradeStat, number>;

export type TurretUpgradeState = Record<DefenseType, TurretUpgradeLevels>;

export interface GameSnapshot {
  state: GameState;
  wave: number;
  waveActive: boolean;
  enemiesRemaining: number;
  scrap: number;
  score: number;
  kills: number;
  killsByDomain: Record<Domain, number>;
  baseHp: number;
  maxBaseHp: number;
  pulseCharge: number;
  selectedDefense: DefenseType;
  turretUpgrades: TurretUpgradeState;
  muted: boolean;
  xrActive: boolean;
  simulatorActive: boolean;
  coopRoomCode: string | null;
  coopPlayers: CoopPlayerInfo[];
  isCoopHost: boolean;
  turretCount: number;
  activeDomains: Domain[];
  combatLog: CombatLogEntry[];
  activeEnvironmentId: AREnvironmentId;
}
