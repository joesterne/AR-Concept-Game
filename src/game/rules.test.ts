import test from 'node:test';
import assert from 'node:assert/strict';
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
  detectXRDeviceProfile,
  ENEMY_ARCHETYPES,
  isValidPlacement,
  sanitizePlayerName,
  snapToIslandPoint,
} from './rules';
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


