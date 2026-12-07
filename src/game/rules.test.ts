import test from 'node:test';
import assert from 'node:assert/strict';
import { SoundManager } from './audio';
import {
  BESTIARY_ENTRIES,
  filterBestiaryByDomain,
  getBestiaryEntry,
} from './bestiary';
import {
  BESTIARY_ANIMATION_PROFILES,
  evaluateBestiaryPose,
} from './bestiaryAnimations';
import {
  calculateKillReward,
  calculateTurretRefund,
  canAfford,
  canTargetDomain,
  clampArenaScale,
  computeArenaPlacementFromHead,
  computeWavePlan,
  cycleDefenseType,
  DEFENSE_ORDER,
  detectXRDeviceProfile,
  ENEMY_ARCHETYPES,
  isValidPlacement,
  sanitizePlayerName,
  snapToIslandPoint,
} from './rules';
import {
  COMBAT_LOG_BLIP_PROFILE,
  computeSpatialCueParams,
  DEFAULT_LISTENER_POSE,
  getCombatLogBlipFreqs,
  SoundCooldownTracker,
  TURRET_FIRE_CUE_PROFILES,
  UNIT_ENTRY_CUE_PROFILES,
} from './soundCues';
import {
  calculateUpgradeCost,
  canAffordUpgrade,
  computeEffectiveTurretStats,
  createInitialUpgrades,
  MAX_UPGRADE_TIER,
} from './upgrades';
import {
  appendCombatEvent,
  formatCitadelHitMessage,
  formatMissionClock,
  formatOrbitalPulseMessage,
  formatUpgradeEventMessage,
  formatWaveClearedMessage,
  MAX_COMBAT_LOG_ENTRIES,
  type CombatLogEntry,
} from './combatLog';
import {
  buildSimulatorEnvironments,
  buildSimulatorManifestDataUrl,
  buildSimulatorManifestObject,
  cycleAREnvironment,
  DEFAULT_AR_ENVIRONMENT_ID,
  DEFAULT_AR_ENVIRONMENTS,
  getAREnvironmentIndex,
  resolveAREnvironment,
} from './arEnvironments';
import type { EnemyType } from './types';

test('wave plan scales enemy count, hp, speed, and unlocks land/sea/air domains', () => {
  const w1 = computeWavePlan(1);
  const w2 = computeWavePlan(2);
  const w3 = computeWavePlan(3);
  const w6 = computeWavePlan(6);

  assert.deepEqual(w1.domains, ['land']);
  assert.ok(w2.domains.includes('sea'));
  assert.ok(w3.domains.includes('air'));
  assert.equal(w6.domains.length, 3);

  assert.ok(w2.spawns.length > w1.spawns.length);
  assert.ok(w6.spawns.length > w3.spawns.length);
  assert.ok(w6.hpMultiplier > w3.hpMultiplier);
  assert.ok(w6.speedMultiplier > w3.speedMultiplier);
});

test('defense domain targeting enforces tactical specialization', () => {
  assert.equal(canTargetDomain('pulse', 'land'), true);
  assert.equal(canTargetDomain('pulse', 'air'), false);
  assert.equal(canTargetDomain('skylance', 'air'), true);
  assert.equal(canTargetDomain('skylance', 'sea'), false);
  assert.equal(canTargetDomain('mortar', 'sea'), true);
  assert.equal(canTargetDomain('mortar', 'air'), false);
  assert.equal(canTargetDomain('aegis', 'land'), true);
  assert.equal(canTargetDomain('aegis', 'air'), true);
  assert.equal(canTargetDomain('aegis', 'sea'), true);
});

test('turret placement validates core clearance, island edge, and turret spacing', () => {
  assert.equal(isValidPlacement(0, 0, []).valid, false);
  assert.equal(isValidPlacement(1.5, 0, []).valid, false);
  assert.equal(isValidPlacement(0.45, 0, []).valid, true);

  const existing = [{ id: 't1', x: 0.45, z: 0 }];
  assert.equal(isValidPlacement(0.5, 0.02, existing).valid, false);
  assert.equal(isValidPlacement(0.5, 0.02, existing, 't1').valid, true);
  assert.equal(isValidPlacement(-0.45, 0, existing).valid, true);
});

test('snapToIslandPoint clamps coordinates inside playable ring', () => {
  const inner = snapToIslandPoint(0.01, 0);
  assert.ok(Math.hypot(inner.x, inner.z) >= 0.27);
  const outer = snapToIslandPoint(5, 0);
  assert.ok(Math.hypot(outer.x, outer.z) <= 0.85);
});

test('economy, refunds, kill rewards, and name sanitization behave deterministically', () => {
  assert.equal(canAfford(50, 'pulse'), true);
  assert.equal(canAfford(49, 'pulse'), false);
  assert.equal(calculateTurretRefund('mortar'), 63);

  const r1 = calculateKillReward('scuttler', 1);
  const r5 = calculateKillReward('scuttler', 5);
  assert.ok(r5.score > r1.score);
  assert.equal(sanitizePlayerName('  <AcePilot_99>!  '), 'AcePilot_99');
  assert.equal(sanitizePlayerName('***'), 'Commander');
});

test('Quest 3 XR helpers cycle defenses, clamp scale, place arena in front of head, and detect profiles', () => {
  assert.equal(cycleDefenseType('pulse', 1), 'skylance');
  assert.equal(cycleDefenseType('aegis', 1), 'pulse');
  assert.equal(cycleDefenseType('pulse', -1), 'aegis');

  assert.equal(clampArenaScale(0.2), 0.55);
  assert.equal(clampArenaScale(3.0), 1.65);
  assert.equal(clampArenaScale(1.1), 1.1);

  const placed = computeArenaPlacementFromHead({ x: 0, y: 1.5, z: 0 }, 0, 1.2, -0.5);
  assert.equal(placed.x, 0);
  assert.equal(placed.z, -1.2);
  assert.equal(placed.y, 1.0);

  const lowPlaced = computeArenaPlacementFromHead({ x: 1, y: 0.4, z: 2 }, Math.PI / 2, 1.0, -0.5);
  assert.equal(lowPlaced.y, 0.32);
  assert.ok(lowPlaced.x < 0.1);

  assert.equal(
    detectXRDeviceProfile('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 OculusBrowser/34.0 Quest 3'),
    'quest'
  );
  assert.equal(detectXRDeviceProfile('Android XR Chrome/134'), 'android-xr');
  assert.equal(detectXRDeviceProfile('Mozilla/5.0 (Macintosh; Intel Mac OS X)'), 'desktop');
});

test('Enemy Bestiary covers every unit across land, air, and sea with valid counter defenses and tactics', () => {
  const allEnemyTypes = Object.keys(ENEMY_ARCHETYPES) as EnemyType[];
  assert.equal(BESTIARY_ENTRIES.length, allEnemyTypes.length);

  for (const type of allEnemyTypes) {
    const entry = getBestiaryEntry(type);
    assert.equal(entry.domain, ENEMY_ARCHETYPES[type].domain);
    assert.ok(entry.vulnerabilities.length >= 2);
    assert.ok(entry.tacticalTips.length >= 2);
    assert.ok(entry.recommendedDefenses.length >= 2);
    for (const defense of entry.recommendedDefenses) {
      assert.equal(
        canTargetDomain(defense, entry.domain),
        true,
        `${defense} recommended for ${type} must target ${entry.domain}`
      );
    }
  }

  assert.equal(filterBestiaryByDomain('all').length, 6);
  assert.equal(filterBestiaryByDomain('land').length, 2);
  assert.equal(filterBestiaryByDomain('air').length, 2);
  assert.equal(filterBestiaryByDomain('sea').length, 2);
});

test('Bestiary animation library produces subtle idle curves and telegraphed attack strikes', () => {
  const allEnemyTypes = Object.keys(ENEMY_ARCHETYPES) as EnemyType[];
  for (const type of allEnemyTypes) {
    const profile = BESTIARY_ANIMATION_PROFILES[type];
    assert.ok(profile.idleLabel.length > 0);
    assert.ok(profile.attackLabel.length > 0);
    assert.ok(profile.windupStart < profile.strikeStart);
    assert.ok(profile.strikeStart < profile.recoverStart);

    const idlePose = evaluateBestiaryPose(type, 'idle', 0.8);
    assert.equal(idlePose.telegraphAlpha, 0);
    assert.equal(idlePose.recoilImpulse, 0);
    assert.ok(Math.abs(idlePose.offsetY) < 0.05);

    const windupTime = profile.cycleDurationSec * ((profile.windupStart + profile.strikeStart) / 2);
    const windupPose = evaluateBestiaryPose(type, 'attack', windupTime);
    assert.ok(windupPose.telegraphAlpha > 0.3, `${type} attack windup must show telegraph`);

    const strikeTime = profile.cycleDurationSec * ((profile.strikeStart + profile.recoverStart) / 2);
    const strikePose = evaluateBestiaryPose(type, 'attack', strikeTime);
    assert.ok(strikePose.recoilImpulse > 0.5, `${type} attack strike must fire recoil impulse`);
    assert.ok(strikePose.glowIntensity > 1.2, `${type} attack strike must pulse emissive glow`);
  }
});

test('SoundManager cues cover all land/air/sea unit entries, turret fire profiles, spatial panning, and cooldown throttling', () => {
  const allEnemyTypes = Object.keys(ENEMY_ARCHETYPES) as EnemyType[];
  for (const type of allEnemyTypes) {
    const profile = UNIT_ENTRY_CUE_PROFILES[type];
    assert.equal(profile.domain, ENEMY_ARCHETYPES[type].domain);
    assert.ok(profile.durationSec > 0);
    assert.ok(profile.cooldownMs >= 200);
  }

  for (const defense of DEFENSE_ORDER) {
    const fire = TURRET_FIRE_CUE_PROFILES[defense];
    assert.ok(fire.label.length > 0);
    assert.ok(fire.durationSec > 0);
    assert.ok(fire.cooldownMs > 0);
  }

  // Left vs Right spatial panning and distance attenuation
  const left = computeSpatialCueParams({ x: -1.1, y: 1.4, z: -1.2 }, DEFAULT_LISTENER_POSE);
  const right = computeSpatialCueParams({ x: 1.1, y: 1.4, z: -1.2 }, DEFAULT_LISTENER_POSE);
  const far = computeSpatialCueParams({ x: 0, y: 1.4, z: -4.2 }, DEFAULT_LISTENER_POSE);
  const near = computeSpatialCueParams({ x: 0, y: 1.4, z: -0.7 }, DEFAULT_LISTENER_POSE);
  const behind = computeSpatialCueParams({ x: 0, y: 1.4, z: 1.5 }, DEFAULT_LISTENER_POSE);

  assert.ok(left.pan < -0.5, 'left unit must pan negative');
  assert.ok(right.pan > 0.5, 'right unit must pan positive');
  assert.ok(far.gainScale < near.gainScale, 'distant cue must attenuate relative to near cue');
  assert.ok(behind.filterBiasHz < near.filterBiasHz, 'rear cue must roll off high frequencies');

  // Cooldown tracker rate limits rapid bursts
  const tracker = new SoundCooldownTracker();
  assert.equal(tracker.tryAcquire('entry:scuttler', 1000, 260), true);
  assert.equal(tracker.tryAcquire('entry:scuttler', 1100, 260), false);
  assert.equal(tracker.tryAcquire('entry:scuttler', 1300, 260), true);

  // SoundManager records spatial unit entries and turret fire cues cleanly and respects mute
  const sm = new SoundManager();
  assert.equal(sm.playUnitEntry('viper', { x: -0.9, y: 1.9, z: -1.3 }, 1000), true);
  assert.equal(sm.playUnitEntry('viper', { x: -0.9, y: 1.9, z: -1.3 }, 1050), false);
  assert.equal(sm.playTurretFire('skylance', { x: 0.85, y: 1.2, z: -1.3 }, 1200), true);
  assert.equal(sm.getStats().entryCuesPlayed, 1);
  assert.equal(sm.getStats().turretFireCuesPlayed, 1);
  assert.ok(sm.getStats().lastPan > 0.4);

  sm.setMuted(true);
  assert.equal(sm.playUnitEntry('ironclad', { x: 0, y: 1.0, z: -1.5 }, 2000), false);
  assert.equal(sm.playTurretFire('mortar', { x: 0, y: 1.0, z: -1.5 }, 2000), false);
});

test('Turret progression scales damage, fire rate, and range per unit type up to max tier', () => {
  const upgrades = createInitialUpgrades();
  const basePulse = computeEffectiveTurretStats('pulse', upgrades);
  const baseSky = computeEffectiveTurretStats('skylance', upgrades);
  assert.equal(basePulse.totalTier, 0);
  assert.equal(basePulse.damage, 18);
  assert.equal(basePulse.rangeScale, 1);

  const dmgCost0 = calculateUpgradeCost('pulse', 'damage', 0);
  const dmgCost1 = calculateUpgradeCost('pulse', 'damage', 1);
  const dmgCost2 = calculateUpgradeCost('pulse', 'damage', 2);
  const dmgCostMax = calculateUpgradeCost('pulse', 'damage', MAX_UPGRADE_TIER);
  assert.ok(dmgCost0 !== null && dmgCost1 !== null && dmgCost2 !== null);
  assert.ok(dmgCost1 > dmgCost0 && dmgCost2 > dmgCost1);
  assert.equal(dmgCostMax, null);

  assert.equal(canAffordUpgrade(dmgCost0, 'pulse', 'damage', 0), true);
  assert.equal(canAffordUpgrade(dmgCost0 - 1, 'pulse', 'damage', 0), false);
  assert.equal(canAffordUpgrade(999, 'pulse', 'damage', MAX_UPGRADE_TIER), false);

  upgrades.pulse.damage = 2;
  upgrades.pulse.fireRate = 1;
  upgrades.pulse.range = 3;
  const upgradedPulse = computeEffectiveTurretStats('pulse', upgrades);
  assert.ok(upgradedPulse.damage > basePulse.damage);
  assert.ok(upgradedPulse.fireRate > basePulse.fireRate);
  assert.ok(upgradedPulse.range > basePulse.range);
  assert.equal(upgradedPulse.totalTier, 6);

  // Upgrading pulse must leave other unit types untouched
  const untouchedSky = computeEffectiveTurretStats('skylance', upgrades);
  assert.deepEqual(untouchedSky, baseSky);

  // Mortar splash radius scales modestly with range upgrades
  const baseMortar = computeEffectiveTurretStats('mortar', upgrades);
  upgrades.mortar.range = 2;
  const rangedMortar = computeEffectiveTurretStats('mortar', upgrades);
  assert.ok(rangedMortar.splashRadius > baseMortar.splashRadius);
});

test('Combat Event Log retains only the latest 15 critical actions newest-first and formats threats & max tiers', () => {
  let log: CombatLogEntry[] = [];
  for (let i = 1; i <= 18; i++) {
    log = appendCombatEvent(log, {
      id: `ev-${i}`,
      message: `Event ${i}`,
      category: 'wave',
      severity: 'info',
      wave: i,
      timestampLabel: formatMissionClock(i * 15),
    });
  }

  assert.equal(MAX_COMBAT_LOG_ENTRIES, 15);
  assert.equal(log.length, MAX_COMBAT_LOG_ENTRIES);
  assert.deepEqual(
    log.map((e) => e.id),
    Array.from({ length: 15 }, (_, idx) => `ev-${18 - idx}`)
  );
  assert.equal(log[0].timestampLabel, '04:30');

  assert.equal(
    formatWaveClearedMessage(12, ['air']),
    'Wave 12: Air Raid Defeated'
  );
  assert.equal(
    formatWaveClearedMessage(2, ['land', 'sea']),
    'Wave 2: Amphibious Assault Defeated'
  );

  const upgrades = createInitialUpgrades();
  upgrades.pulse.damage = MAX_UPGRADE_TIER;
  assert.equal(
    formatUpgradeEventMessage('pulse', 'damage', MAX_UPGRADE_TIER, upgrades),
    'Pulse Cannon Damage reached Max Tier'
  );

  upgrades.pulse.fireRate = MAX_UPGRADE_TIER;
  upgrades.pulse.range = MAX_UPGRADE_TIER;
  assert.equal(
    formatUpgradeEventMessage('pulse', 'range', MAX_UPGRADE_TIER, upgrades),
    'Pulse Cannon reached Max Tier'
  );

  assert.equal(
    formatOrbitalPulseMessage(4),
    'Orbital Pulse discharged (4 hostiles struck)'
  );
  assert.equal(formatCitadelHitMessage(0, 100), 'Citadel Core breached!');
});

test('Combat Event Log blip triggers a subtle low-frequency cue with cooldown and mute gating', () => {
  assert.equal(COMBAT_LOG_BLIP_PROFILE.waveform, 'sine');
  assert.ok(COMBAT_LOG_BLIP_PROFILE.startFreqHz <= 180);
  assert.ok(COMBAT_LOG_BLIP_PROFILE.endFreqHz >= 70);
  assert.ok(COMBAT_LOG_BLIP_PROFILE.gain <= 0.06);

  for (const severity of ['info', 'good', 'warn', 'critical'] as const) {
    const freqs = getCombatLogBlipFreqs(severity);
    assert.ok(freqs.startFreqHz >= 100 && freqs.startFreqHz <= 180);
    assert.ok(freqs.endFreqHz >= 70 && freqs.endFreqHz < freqs.startFreqHz);
  }

  const sm = new SoundManager();
  assert.equal(sm.playCombatLogBlip('info', 1000), true);
  assert.equal(sm.playCombatLogBlip('warn', 1040), false);
  assert.equal(sm.playCombatLogBlip('good', 1120), true);
  assert.equal(sm.getStats().logBlipCuesPlayed, 2);
  assert.equal(sm.getStats().lastCueKey, 'ui:combat-log-blip');

  sm.setMuted(true);
  assert.equal(sm.playCombatLogBlip('critical', 1500), false);
  assert.equal(sm.getStats().logBlipCuesPlayed, 2);
});

test('Default AR environments provide multiple distinct rooms, valid XR Blocks manifests, and deterministic cycling', () => {
  assert.ok(DEFAULT_AR_ENVIRONMENTS.length >= 6);
  const ids = new Set(DEFAULT_AR_ENVIRONMENTS.map((env) => env.id));
  assert.equal(ids.size, DEFAULT_AR_ENVIRONMENTS.length);

  assert.equal(resolveAREnvironment(undefined).id, DEFAULT_AR_ENVIRONMENT_ID);
  assert.equal(resolveAREnvironment('unknown-env').id, DEFAULT_AR_ENVIRONMENT_ID);
  assert.equal(resolveAREnvironment('OFFICE').id, 'office');
  assert.equal(getAREnvironmentIndex('living-room'), 1);

  const allowedManifestKeys = new Set([
    'name',
    'scenePath',
    'videoPath',
    'scenePlanesPath',
    'navMeshPath',
    'position',
    'quaternion',
    'scale',
    'locations',
    'objects',
    'lighting',
  ]);

  const simEnvs = buildSimulatorEnvironments('https://example.com/assets/');
  assert.equal(simEnvs.length, DEFAULT_AR_ENVIRONMENTS.length);

  for (let i = 0; i < DEFAULT_AR_ENVIRONMENTS.length; i++) {
    const preset = DEFAULT_AR_ENVIRONMENTS[i];
    const manifest = buildSimulatorManifestObject(
      preset,
      'https://example.com/assets/'
    );
    for (const key of Object.keys(manifest)) {
      assert.ok(
        allowedManifestKeys.has(key),
        `Unexpected XR Blocks manifest key: ${key}`
      );
    }

    const dataUrl = buildSimulatorManifestDataUrl(
      preset,
      'https://example.com/assets/'
    );
    assert.ok(dataUrl.startsWith('data:application/json,'));
    const decoded = JSON.parse(
      decodeURIComponent(dataUrl.slice('data:application/json,'.length))
    );
    assert.equal(decoded.name, preset.name);
    assert.equal(simEnvs[i].name, preset.name);
    assert.equal(simEnvs[i].manifestPath, dataUrl);
  }

  const next = cycleAREnvironment('holo-deck', 1);
  assert.equal(next.id, 'living-room');
  const wrappedBack = cycleAREnvironment('holo-deck', -1);
  assert.equal(
    wrappedBack.id,
    DEFAULT_AR_ENVIRONMENTS[DEFAULT_AR_ENVIRONMENTS.length - 1].id
  );
});






