import * as THREE from 'three';
import {
  CORE_CLEARANCE_RADIUS,
  DEFENSE_BLUEPRINTS,
  ENEMY_ARCHETYPES,
  ISLAND_RADIUS,
  SEA_OUTER_RADIUS,
} from './rules';
import type { ProceduralTextures } from './textures';
import type { DefenseType, EnemyType } from './types';

export interface IslandRig {
  root: THREE.Group;
  oceanMesh: THREE.Mesh;
  coreCrystal: THREE.Mesh;
  radarDish: THREE.Group;
  shieldRing: THREE.Mesh;
  buoys: THREE.Group[];
  islandSurface: THREE.Mesh;
}

export function createBastionIsland(
  textures: ProceduralTextures,
  enableShadows: boolean
): IslandRig {
  const root = new THREE.Group();
  root.name = 'BastionIsland';

  // 1. Tactical Sea Ring (surrounding water arena for Sea domain)
  const oceanGeo = new THREE.RingGeometry(
    ISLAND_RADIUS - 0.04,
    SEA_OUTER_RADIUS,
    64,
    2
  );
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.oceanGridMap,
    roughness: 0.22,
    metalness: 0.35,
    transparent: true,
    opacity: 0.9,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = -0.045;
  oceanMesh.receiveShadow = enableShadows;
  oceanMesh.name = 'OceanArena';
  root.add(oceanMesh);

  // Outer holographic sea boundary ring
  const seaRimGeo = new THREE.TorusGeometry(SEA_OUTER_RADIUS, 0.016, 10, 72);
  seaRimGeo.rotateX(Math.PI / 2);
  const seaRimMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0369a1,
    emissiveIntensity: 0.65,
    roughness: 0.3,
    metalness: 0.7,
  });
  const seaRim = new THREE.Mesh(seaRimGeo, seaRimMat);
  seaRim.position.y = -0.04;
  root.add(seaRim);

  // 2. Tapered Underside Rock/Cliff Basin (no floating flat plate!)
  const cliffProfile = [
    new THREE.Vector2(0.01, -0.42),
    new THREE.Vector2(0.32, -0.32),
    new THREE.Vector2(0.68, -0.18),
    new THREE.Vector2(ISLAND_RADIUS + 0.05, -0.05),
    new THREE.Vector2(ISLAND_RADIUS + 0.03, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const cliffGeo = new THREE.LatheGeometry(cliffProfile, 32);
  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.88,
    metalness: 0.12,
    flatShading: true,
  });
  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
  cliffMesh.castShadow = enableShadows;
  cliffMesh.receiveShadow = enableShadows;
  root.add(cliffMesh);

  // 3. Coastal Armored Seawall Collar
  const wallGeo = new THREE.CylinderGeometry(
    ISLAND_RADIUS + 0.01,
    ISLAND_RADIUS + 0.05,
    0.045,
    36,
    1,
    true
  );
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.y = -0.012;
  root.add(wallMesh);

  // 4. Playable Tactical Deck Surface (offset >= 0.02 above base)
  const deckGeo = new THREE.CylinderGeometry(
    ISLAND_RADIUS,
    ISLAND_RADIUS + 0.01,
    0.024,
    48
  );
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.islandDeckMap,
    bumpMap: textures.islandDeckBump,
    bumpScale: 0.008,
    roughness: 0.62,
    metalness: 0.25,
  });
  const islandSurface = new THREE.Mesh(deckGeo, deckMat);
  islandSurface.position.y = 0.0;
  islandSurface.receiveShadow = enableShadows;
  islandSurface.name = 'IslandPlayfield';
  root.add(islandSurface);

  // 5. Harbor Piers (6 radial docking spurs bridging Land and Sea)
  const pierGeo = new THREE.BoxGeometry(0.11, 0.025, 0.18);
  const pierMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.55,
    metalness: 0.45,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });
  const beaconGeo = new THREE.SphereGeometry(0.016, 10, 10);
  const buoys: THREE.Group[] = [];

  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const pier = new THREE.Mesh(pierGeo, pierMat);
    const pr = ISLAND_RADIUS + 0.05;
    pier.position.set(Math.sin(angle) * pr, -0.01, Math.cos(angle) * pr);
    pier.rotation.y = angle;
    pier.castShadow = enableShadows;
    root.add(pier);

    // Floating Sea Buoy marking naval lanes
    const buoy = new THREE.Group();
    const bFloat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.028, 0.03, 12),
      pierMat
    );
    const bLight = new THREE.Mesh(beaconGeo, beaconMat);
    bLight.position.y = 0.028;
    buoy.add(bFloat, bLight);
    const br = SEA_OUTER_RADIUS - 0.16;
    const bAngle = angle + Math.PI / 6;
    buoy.position.set(Math.sin(bAngle) * br, -0.035, Math.cos(bAngle) * br);
    buoy.userData.phase = i * 1.1;
    root.add(buoy);
    buoys.push(buoy);
  }

  // 6. Central Armored Citadel Core (7-part hero structure)
  const citadel = new THREE.Group();
  citadel.position.y = 0.015;

  const basePlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(
      CORE_CLEARANCE_RADIUS * 0.88,
      CORE_CLEARANCE_RADIUS,
      0.045,
      8
    ),
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.4,
      metalness: 0.72,
    })
  );
  basePlinth.position.y = 0.022;
  basePlinth.castShadow = enableShadows;
  basePlinth.receiveShadow = enableShadows;
  citadel.add(basePlinth);

  const midTower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.155, 0.12, 8),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.78,
    })
  );
  midTower.position.y = 0.105;
  midTower.castShadow = enableShadows;
  citadel.add(midTower);

  // 4 Armored Buttress Fins
  const finGeo = new THREE.BoxGeometry(0.032, 0.11, 0.09);
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.42,
    metalness: 0.7,
  });
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, finMat);
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    fin.position.set(Math.cos(a) * 0.145, 0.08, Math.sin(a) * 0.145);
    fin.rotation.y = -a + Math.PI / 2;
    fin.castShadow = enableShadows;
    citadel.add(fin);
  }

  // Hovering Aegis Crystal Core
  const coreCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.068, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      roughness: 0.12,
      metalness: 0.2,
    })
  );
  coreCrystal.position.y = 0.25;
  citadel.add(coreCrystal);

  // Rotating Holographic Radar Collar
  const radarDish = new THREE.Group();
  radarDish.position.y = 0.18;
  const ringMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.12, 0.008, 8, 24),
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.8,
    })
  );
  ringMesh.rotation.x = Math.PI / 2;
  const dishArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.012, 0.016),
    finMat
  );
  radarDish.add(ringMesh, dishArm);
  citadel.add(radarDish);

  // Citadel Shield Ring (floor decal)
  const shieldRingGeo = new THREE.RingGeometry(
    CORE_CLEARANCE_RADIUS - 0.015,
    CORE_CLEARANCE_RADIUS,
    40
  );
  shieldRingGeo.rotateX(-Math.PI / 2);
  const shieldRing = new THREE.Mesh(
    shieldRingGeo,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  shieldRing.position.y = 0.02;
  citadel.add(shieldRing);

  root.add(citadel);

  return {
    root,
    oceanMesh,
    coreCrystal,
    radarDish,
    shieldRing,
    buoys,
    islandSurface,
  };
}

export interface TurretVisuals {
  group: THREE.Group;
  head: THREE.Group;
  barrels: THREE.Group;
  rangeRing: THREE.Mesh;
  auraDome?: THREE.Mesh;
  ownerRing: THREE.Mesh;
  accentMat: THREE.MeshStandardMaterial;
}

export function createTurretModel(
  type: DefenseType,
  ownerColorHex: string,
  enableShadows: boolean
): TurretVisuals {
  const bp = DEFENSE_BLUEPRINTS[type];
  const group = new THREE.Group();
  group.name = `Turret_${type}`;

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.78,
  });
  const bodyArmor = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.52,
    metalness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: bp.accentColor,
    emissive: bp.accentColor,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.45,
  });
  const ownerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(ownerColorHex),
    transparent: true,
    opacity: 0.85,
  });

  // Base Pedestal (bottom-center pivot y = 0)
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.072, 0.032, 8),
    darkMetal
  );
  pedestal.position.y = 0.016;
  pedestal.castShadow = enableShadows;
  pedestal.receiveShadow = enableShadows;
  group.add(pedestal);

  // Team Color Collar Ring
  const ownerRingGeo = new THREE.TorusGeometry(0.064, 0.005, 8, 24);
  ownerRingGeo.rotateX(Math.PI / 2);
  const ownerRing = new THREE.Mesh(ownerRingGeo, ownerMat);
  ownerRing.position.y = 0.02;
  group.add(ownerRing);

  // Range Indicator Ring (visible when hovering/manipulating)
  const rangeGeo = new THREE.RingGeometry(bp.range - 0.012, bp.range, 48);
  rangeGeo.rotateX(-Math.PI / 2);
  const rangeRing = new THREE.Mesh(
    rangeGeo,
    new THREE.MeshBasicMaterial({
      color: bp.accentColor,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  rangeRing.position.y = 0.018;
  rangeRing.visible = false;
  rangeRing.xb = { pointerEvents: 'none' };
  group.add(rangeRing);

  const head = new THREE.Group();
  head.position.y = 0.035;
  const barrels = new THREE.Group();
  let auraDome: THREE.Mesh | undefined;

  if (type === 'pulse') {
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.072, 0.044, 0.076),
      bodyArmor
    );
    housing.position.y = 0.025;
    housing.castShadow = enableShadows;
    head.add(housing);

    const ammoDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.045, 12),
      accentMat
    );
    ammoDrum.rotation.z = Math.PI / 2;
    ammoDrum.position.set(0, 0.045, -0.022);
    head.add(ammoDrum);

    barrels.position.set(0, 0.028, 0.036);
    const bGeo = new THREE.CylinderGeometry(0.008, 0.01, 0.078, 10);
    bGeo.rotateX(Math.PI / 2);
    const leftB = new THREE.Mesh(bGeo, darkMetal);
    leftB.position.set(-0.017, 0, 0.032);
    const rightB = new THREE.Mesh(bGeo, darkMetal);
    rightB.position.set(0.017, 0, 0.032);
    const tipGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.014, 10);
    tipGeo.rotateX(Math.PI / 2);
    const leftTip = new THREE.Mesh(tipGeo, accentMat);
    leftTip.position.set(-0.017, 0, 0.068);
    const rightTip = new THREE.Mesh(tipGeo, accentMat);
    rightTip.position.set(0.017, 0, 0.068);
    barrels.add(leftB, rightB, leftTip, rightTip);
    head.add(barrels);
  } else if (type === 'skylance') {
    const yoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.044, 0.045, 6),
      darkMetal
    );
    yoke.position.y = 0.024;
    head.add(yoke);

    barrels.position.set(0, 0.056, 0);
    barrels.rotation.x = -0.45;
    const pod = new THREE.Mesh(
      new THREE.BoxGeometry(0.078, 0.046, 0.066),
      bodyArmor
    );
    pod.castShadow = enableShadows;
    barrels.add(pod);

    const tubeGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.074, 10);
    tubeGeo.rotateX(Math.PI / 2);
    [
      [-0.02, 0.01],
      [0.02, 0.01],
      [-0.02, -0.01],
      [0.02, -0.01],
    ].forEach(([ox, oy]) => {
      const tube = new THREE.Mesh(tubeGeo, accentMat);
      tube.position.set(ox, oy, 0.01);
      barrels.add(tube);
    });

    const radarPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.008, 12),
      accentMat
    );
    radarPlate.rotation.x = Math.PI / 2.4;
    radarPlate.position.set(0, 0.04, -0.02);
    barrels.add(radarPlate);
    head.add(barrels);
  } else if (type === 'mortar') {
    const cradle = new THREE.Mesh(
      new THREE.BoxGeometry(0.086, 0.036, 0.086),
      darkMetal
    );
    cradle.position.y = 0.02;
    cradle.castShadow = enableShadows;
    head.add(cradle);

    barrels.position.set(0, 0.042, 0);
    barrels.rotation.x = -0.68;
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.034, 0.095, 16),
      bodyArmor
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.z = 0.032;
    tube.castShadow = enableShadows;
    const muzzleRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.026, 0.006, 8, 18),
      accentMat
    );
    muzzleRing.position.z = 0.079;
    const breech = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 12, 10),
      darkMetal
    );
    breech.position.z = -0.014;
    barrels.add(tube, muzzleRing, breech);
    head.add(barrels);
  } else {
    // Aegis Pylon
    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.042, 0.13, 6),
      bodyArmor
    );
    spire.position.y = 0.065;
    spire.castShadow = enableShadows;
    head.add(spire);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.032, 0),
      accentMat
    );
    crystal.position.y = 0.155;
    barrels.add(crystal);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.048, 0.005, 8, 24),
      accentMat
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.115;
    barrels.add(halo);
    head.add(barrels);

    auraDome = new THREE.Mesh(
      new THREE.SphereGeometry(bp.range * 0.48, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: bp.accentColor,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    auraDome.renderOrder = 5;
    auraDome.xb = { pointerEvents: 'none' };
    group.add(auraDome);
  }

  group.add(head);

  return {
    group,
    head,
    barrels,
    rangeRing,
    auraDome,
    ownerRing,
    accentMat,
  };
}

export interface EnemyVisuals {
  group: THREE.Group;
  bodyMaterials: THREE.MeshStandardMaterial[];
  hpBarFill: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  rotorOrProp?: THREE.Object3D;
}

export function createEnemyModel(
  type: EnemyType,
  enableShadows: boolean
): EnemyVisuals {
  const arch = ENEMY_ARCHETYPES[type];
  const group = new THREE.Group();
  group.name = `Enemy_${type}`;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: arch.colorHex,
    roughness: 0.58,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.32,
    metalness: 0.78,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: arch.accentHex,
    emissive: arch.accentHex,
    emissiveIntensity: 0.85,
    roughness: 0.18,
  });
  const bodyMaterials = [primaryMat, trimMat, glowMat];

  let rotorOrProp: THREE.Object3D | undefined;

  if (type === 'scuttler') {
    const carapace = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 12, 10),
      primaryMat
    );
    carapace.scale.set(1.0, 0.65, 1.35);
    carapace.position.y = 0.03;
    carapace.castShadow = enableShadows;
    group.add(carapace);

    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 8, 8),
      glowMat
    );
    eye.position.set(0, 0.036, 0.042);
    group.add(eye);

    const legGeo = new THREE.BoxGeometry(0.045, 0.008, 0.008);
    for (let s = -1; s <= 1; s += 2) {
      [-0.02, 0.0, 0.02].forEach((lz) => {
        const leg = new THREE.Mesh(legGeo, trimMat);
        leg.position.set(s * 0.038, 0.015, lz);
        leg.rotation.z = s * -0.45;
        group.add(leg);
      });
    }
  } else if (type === 'walker') {
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.074, 0.056, 0.084),
      primaryMat
    );
    torso.position.y = 0.072;
    torso.castShadow = enableShadows;
    group.add(torso);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.014, 0.014),
      glowMat
    );
    visor.position.set(0, 0.082, 0.042);
    group.add(visor);

    const cannon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.013, 0.06, 8),
      trimMat
    );
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0.028, 0.072, 0.055);
    group.add(cannon);

    const legGeo = new THREE.BoxGeometry(0.02, 0.052, 0.024);
    [-0.028, 0.028].forEach((lx) => {
      const leg = new THREE.Mesh(legGeo, trimMat);
      leg.position.set(lx, 0.026, 0);
      leg.castShadow = enableShadows;
      group.add(leg);
    });
  } else if (type === 'viper') {
    const fuselage = new THREE.Mesh(
      new THREE.ConeGeometry(0.026, 0.095, 6),
      primaryMat
    );
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = enableShadows;
    group.add(fuselage);

    const wings = new THREE.Mesh(
      new THREE.BoxGeometry(0.135, 0.008, 0.042),
      trimMat
    );
    wings.position.z = -0.01;
    group.add(wings);

    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.016, 10, 8),
      glowMat
    );
    canopy.position.set(0, 0.016, 0.01);
    group.add(canopy);
  } else if (type === 'bomber') {
    const envelope = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 16, 12),
      primaryMat
    );
    envelope.scale.set(0.85, 0.8, 1.75);
    envelope.position.y = 0.04;
    envelope.castShadow = enableShadows;
    group.add(envelope);

    const gondola = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.025, 0.085),
      trimMat
    );
    gondola.position.y = -0.02;
    group.add(gondola);

    const propGroup = new THREE.Group();
    propGroup.position.set(0, 0.04, -0.115);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.01, 0.006),
      glowMat
    );
    propGroup.add(blade);
    group.add(propGroup);
    rotorOrProp = propGroup;
  } else if (type === 'skiff') {
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.026, 0.12),
      primaryMat
    );
    hull.position.y = 0.016;
    hull.castShadow = enableShadows;
    group.add(hull);

    const prow = new THREE.Mesh(
      new THREE.ConeGeometry(0.026, 0.048, 4),
      trimMat
    );
    prow.rotation.x = Math.PI / 2;
    prow.rotation.y = Math.PI / 4;
    prow.position.set(0, 0.016, 0.075);
    group.add(prow);

    const deckGun = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 8, 8),
      glowMat
    );
    deckGun.position.set(0, 0.036, 0.015);
    group.add(deckGun);
  } else {
    // Leviathan Ironclad
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(0.092, 0.042, 0.21),
      primaryMat
    );
    hull.position.y = 0.022;
    hull.castShadow = enableShadows;
    group.add(hull);

    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.056, 0.046, 0.054),
      trimMat
    );
    bridge.position.set(0, 0.062, -0.02);
    group.add(bridge);

    const turret1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.02, 10),
      glowMat
    );
    turret1.position.set(0, 0.05, 0.055);
    group.add(turret1);
  }

  // Health Bar (floating directly above enemy)
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.095, 0.012),
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      side: THREE.DoubleSide,
    })
  );
  hpBg.position.y = arch.domain === 'air' ? 0.11 : 0.13;
  hpBg.xb = { pointerEvents: 'none' };
  group.add(hpBg);

  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.091, 0.008),
    new THREE.MeshBasicMaterial({
      color: arch.domain === 'air' ? 0xa78bfa : arch.domain === 'sea' ? 0x38bdf8 : 0xf59e0b,
      side: THREE.DoubleSide,
    })
  );
  hpBarFill.position.set(0, hpBg.position.y, 0.002);
  hpBarFill.xb = { pointerEvents: 'none' };
  group.add(hpBarFill);

  // Windup Telegraph Ring (pulses bright red/orange before attack)
  const telegraphGeo = new THREE.RingGeometry(0.055, 0.075, 24);
  telegraphGeo.rotateX(-Math.PI / 2);
  const telegraphRing = new THREE.Mesh(
    telegraphGeo,
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    })
  );
  telegraphRing.position.y = 0.015;
  telegraphRing.visible = false;
  telegraphRing.xb = { pointerEvents: 'none' };
  group.add(telegraphRing);

  return {
    group,
    bodyMaterials,
    hpBarFill,
    telegraphRing,
    rotorOrProp,
  };
}

export function createAllyBeaconGroup(colorHex: string): THREE.Group {
  const group = new THREE.Group();
  const color = new THREE.Color(colorHex);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
  });

  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), mat);
  diamond.position.y = 0.04;
  const ringGeo = new THREE.RingGeometry(0.032, 0.044, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  group.add(diamond, ring);
  group.xb = { pointerEvents: 'none' };
  return group;
}
