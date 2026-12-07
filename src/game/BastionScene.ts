import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import { SoundManager } from './audio';
import { BESTIARY_ENTRIES } from './bestiary';
import type { SpatialPosition } from './soundCues';
import {
  BESTIARY_ANIMATION_PROFILES,
  evaluateBestiaryPose,
  type BestiaryAnimMode,
} from './bestiaryAnimations';
import {
  createAllyBeaconGroup,
  createBastionIsland,
  createEnemyModel,
  createTurretModel,
  type EnemyVisuals,
  type IslandRig,
  type TurretVisuals,
} from './models';
import { NetworkClient, type CoopEvent } from './NetworkClient';
import {
  calculateKillReward,
  calculateTurretRefund,
  canAfford,
  canTargetDomain,
  clampArenaScale,
  computeArenaPlacementFromHead,
  computeWavePlan,
  cycleDefenseType,
  DEFENSE_BLUEPRINTS,
  DEFENSE_ORDER,
  ENEMY_ARCHETYPES,
  ISLAND_CENTER,
  ISLAND_RADIUS,
  isValidPlacement,
  PULSE_CHARGE_MAX,
  SEA_OUTER_RADIUS,
  snapToIslandPoint,
  STARTING_BASE_HP,
  STARTING_SCRAP,
  type WavePlan,
} from './rules';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import type {
  CoopPlayerInfo,
  DefenseType,
  Domain,
  EnemyData,
  EnemyType,
  GameSnapshot,
  GameState,
  TurretData,
  TurretUpgradeState,
  UpgradeStat,
} from './types';
import {
  calculateUpgradeCost,
  cloneUpgrades,
  computeEffectiveTurretStats,
  createInitialUpgrades,
  MAX_UPGRADE_TIER,
  UPGRADE_STAT_META,
  UPGRADE_STATS,
} from './upgrades';
import {
  appendCombatEvent,
  formatCitadelHitMessage,
  formatMissionClock,
  formatOrbitalPulseMessage,
  formatTurretPlacedMessage,
  formatTurretSoldMessage,
  formatUpgradeEventMessage,
  formatWaveClearedMessage,
  formatWaveInboundMessage,
  type CombatEventCategory,
  type CombatEventSeverity,
  type CombatLogEntry,
} from './combatLog';
import {
  buildSimulatorManifestDataUrl,
  cycleAREnvironment as cycleAREnvironmentPreset,
  DEFAULT_AR_ENVIRONMENT_ID,
  DEFAULT_AR_ENVIRONMENTS,
  getAREnvironmentIndex,
  resolveAREnvironment,
  type AREnvironmentId,
  type AREnvironmentPreset,
} from './arEnvironments';

// Pre-allocated zero-GC scratch math objects
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scaleVec = new THREE.Vector3();
const _color = new THREE.Color();
const _pointerNdc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _audioPos = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _camRight = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _islandPlane = new THREE.Plane(
  new THREE.Vector3(0, 1, 0),
  -(ISLAND_CENTER.y + 0.012)
);

const MAX_PROJECTILES = 64;
const MAX_PARTICLES = 140;

interface PooledProjectile {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  damage: number;
  splashRadius: number;
  color: number;
  fromEnemy: boolean;
  targetEnemyId: string | null;
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}

class TurretActor extends xb.Script {
  public data: TurretData;
  public visuals: TurretVisuals;
  private onMoved: (actor: TurretActor) => void;
  private onSelectTurret: (actor: TurretActor) => void;

  constructor(
    data: TurretData,
    visuals: TurretVisuals,
    onMoved: (actor: TurretActor) => void,
    onSelectTurret: (actor: TurretActor) => void
  ) {
    super();
    this.data = data;
    this.visuals = visuals;
    this.onMoved = onMoved;
    this.onSelectTurret = onSelectTurret;
    this.add(visuals.group);
    this.position.set(data.x, 0.012, data.z);
    this.rotation.y = data.rotationY;
    this.xb = {
      manipulation: {
        actions: {
          translate: true,
          rotate: { axis: 'y', space: 'world' },
          scale: false,
        },
      },
    };
  }

  public onObjectSelectStart(event: xb.SelectEvent): void {
    event.stopPropagation();
    this.visuals.rangeRing.visible = true;
    this.onSelectTurret(this);
  }

  public onObjectSelectEnd(event: xb.SelectEndEvent): void {
    event.stopPropagation();
    this.visuals.rangeRing.visible = false;
  }

  public onObjectManipulate(event: xb.ManipulationEvent): void {
    event.stopPropagation();
    if (event.phase === 'start') {
      this.visuals.rangeRing.visible = true;
      return;
    }
    if (event.phase === 'update') {
      if (event.action === xb.ManipulationAction.Translate) {
        const snapped = snapToIslandPoint(event.position.x, event.position.z);
        event.preventDefault();
        this.position.set(snapped.x, 0.012, snapped.z);
        this.data.x = snapped.x;
        this.data.z = snapped.z;
      } else if (event.action === xb.ManipulationAction.Rotate) {
        this.data.rotationY = this.rotation.y;
      }
      return;
    }
    if (event.phase === 'end' || event.phase === 'cancel') {
      this.visuals.rangeRing.visible = false;
      const snapped = snapToIslandPoint(this.position.x, this.position.z);
      this.position.set(snapped.x, 0.012, snapped.z);
      this.data.x = snapped.x;
      this.data.z = snapped.z;
      this.data.rotationY = this.rotation.y;
      this.onMoved(this);
    }
  }
}

export class BastionScene extends xb.Script {
  public readonly audio = new SoundManager();
  public readonly network = new NetworkClient();
  public isSoftwareGl = false;

  private textures: ProceduralTextures | null = null;
  private islandRig: IslandRig | null = null;
  private arenaRoot = new THREE.Group();
  private turretsGroup = new THREE.Group();
  private enemiesGroup = new THREE.Group();
  private allyBeaconsGroup = new THREE.Group();

  private placementGhost: THREE.Group | null = null;
  private placementGhostRing: THREE.Mesh | null = null;
  private pulseWaveMesh: THREE.Mesh | null = null;
  private pulseWaveTimer = 0;

  private turretActors = new Map<string, TurretActor>();
  private enemyVisuals = new Map<string, { data: EnemyData; visuals: EnemyVisuals }>();
  private allyBeacons = new Map<string, THREE.Group>();

  private projectileMesh: THREE.InstancedMesh | null = null;
  private particleMesh: THREE.InstancedMesh | null = null;
  private projectiles: PooledProjectile[] = [];
  private particles: PooledParticle[] = [];
  private nextProjectileIdx = 0;
  private nextParticleIdx = 0;

  // Game State
  public state: GameState = 'title';
  private wave = 0;
  private waveActive = false;
  private wavePlan: WavePlan | null = null;
  private waveElapsed = 0;
  private nextSpawnIdx = 0;
  private scrap = STARTING_SCRAP;
  private score = 0;
  private kills = 0;
  private killsByDomain: Record<Domain, number> = { land: 0, air: 0, sea: 0 };
  private baseHp = STARTING_BASE_HP;
  private maxBaseHp = STARTING_BASE_HP;
  private pulseCharge = 45;
  private selectedDefense: DefenseType = 'pulse';
  private selectedTurretId: string | null = null;
  private turretUpgrades: TurretUpgradeState = createInitialUpgrades();
  private combatLog: CombatLogEntry[] = [];
  private missionElapsedSec = 0;
  private lastCitadelLogAt = -10;
  private activeEnvironmentId: AREnvironmentId = DEFAULT_AR_ENVIRONMENT_ID;

  // Co-op State
  private coopPlayers: CoopPlayerInfo[] = [];
  private isCoopHost = false;
  private localPlayerColor = '#38bdf8';
  private coopSyncAccum = 0;
  private cursorSyncAccum = 0;

  // Timing, Juice & Camera
  private clockPrev = performance.now();
  private hitstopTimer = 0;
  private trauma = 0;
  private cameraOrbitAngle = 0.4;
  private keysHeld = new Set<string>();
  private draggingTurretId: string | null = null;
  private isPointerDown = false;
  private hoverIslandLocal: { x: number; z: number } | null = null;
  private lastHudNotify = 0;

  // Lighting & Environment Stage
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private stageHorizonRing: THREE.Mesh | null = null;
  private stageGridHelper: THREE.PolarGridHelper | null = null;
  private simulatorEnvListener: ((ev: Event) => void) | null = null;

  // Spatial XR UI Card & Quest 3 Controller State
  private spatialCard: xb.UICard | null = null;
  private spatialWaveText: xb.UIText | null = null;
  private spatialStatusText: xb.UIText | null = null;
  private spatialWaveBtn: xb.UIButton | null = null;
  private spatialDefenseBtns = new Map<DefenseType, xb.UIButton>();
  private spatialUpgradeText: xb.UIText | null = null;
  private spatialUpgradeBtns = new Map<UpgradeStat, xb.UIButton>();
  private spatialSellBtn: xb.UIButton | null = null;
  private spatialEnvBtn: xb.UIButton | null = null;
  private spatialBestiaryToggleBtn: xb.UIButton | null = null;
  private spatialBestiaryCard: xb.UICard | null = null;
  private spatialBestiaryVisible = false;
  private spatialBestiaryIndex = 0;
  private spatialBestiaryAnimMode: BestiaryAnimMode = 'idle';
  private spatialBestiaryAnimClock = 0;
  private spatialBestiaryRig = new THREE.Group();
  private spatialBestiaryStage = new THREE.Group();
  private spatialBestiaryVisuals: EnemyVisuals | null = null;
  private spatialBestiaryBaseScale = 1.65;
  private spatialBestiaryTitle: xb.UIText | null = null;
  private spatialBestiaryMeta: xb.UIText | null = null;
  private spatialBestiaryDetails: xb.UIText | null = null;
  private spatialBestiaryAnimBtn: xb.UIButton | null = null;
  private spatialHudVisible = false;
  private xrButtonPrev = new Map<string, boolean[]>();
  private arenaDragController: xb.Controller | null = null;
  private arenaDragStartCtrl = new THREE.Vector3();
  private arenaDragStartPos = new THREE.Vector3();

  private onSnapshotChange: (snapshot: GameSnapshot) => void;
  private onBannerMessage: (msg: string, tone?: 'info' | 'warn' | 'good') => void;
  private onGameOverCallback: (snapshot: GameSnapshot) => void;

  // Pacing for software WebGL
  private softwareLoopTimer: number | null = null;

  constructor(callbacks: {
    initialEnvironmentId?: AREnvironmentId;
    onSnapshot: (snapshot: GameSnapshot) => void;
    onBanner: (msg: string, tone?: 'info' | 'warn' | 'good') => void;
    onGameOver: (snapshot: GameSnapshot) => void;
  }) {
    super();
    this.activeEnvironmentId = callbacks.initialEnvironmentId
      ? resolveAREnvironment(callbacks.initialEnvironmentId).id
      : DEFAULT_AR_ENVIRONMENT_ID;
    this.onSnapshotChange = callbacks.onSnapshot;
    this.onBannerMessage = callbacks.onBanner;
    this.onGameOverCallback = callbacks.onGameOver;
  }

  public init(): void {
    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    this.detectSoftwareGl(renderer);

    // Renderer tuning
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Studio RoomEnvironment reflection map
    const pmrem = new THREE.PMREMGenerator(renderer);
    xb.core.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Horizon atmosphere (only when not in passthrough AR)
    xb.core.scene.background = new THREE.Color(0x06111e);
    xb.core.scene.fog = new THREE.FogExp2(0x06111e, 0.085);

    this.setupLighting();

    const maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 4;
    this.textures = createProceduralTextures(maxAniso);

    // Arena Anchor in front of the user at comfortable tabletop height
    this.arenaRoot.position.set(
      ISLAND_CENTER.x,
      ISLAND_CENTER.y,
      ISLAND_CENTER.z
    );
    this.add(this.arenaRoot);

    this.islandRig = createBastionIsland(this.textures, !this.isSoftwareGl);
    this.arenaRoot.add(this.islandRig.root);
    this.arenaRoot.add(this.turretsGroup);
    this.arenaRoot.add(this.enemiesGroup);
    this.arenaRoot.add(this.allyBeaconsGroup);

    this.setupEnvironmentStage();
    this.setupPlacementGhost();
    this.setupPools();
    this.setupPulseWave();
    this.setupSpatialCard();
    this.bindDesktopInputs();
    this.bindNetworkEvents();
    this.bindSimulatorEnvironmentEvents();

    // Apply initial default AR environment lighting & backdrop
    this.applyAREnvironmentVisuals(this.activeEnvironmentId);

    // Place 1 starter Pulse Cannon so the opening vista immediately shows a live turret
    this.placeStarterBastionTurret();

    // Frame initial desktop/simulator view cleanly over Bastion Island
    this.frameOverviewCamera(true);

    // Software WebGL loop pacing outside XR
    if (this.isSoftwareGl) {
      this.startSoftwarePacedLoop();
    }

    this.emitSnapshot(true);
  }

  private frameOverviewCamera(titleOffset = false): void {
    if (xb.core.renderer?.xr?.isPresenting) return;
    const cam = xb.core.camera;
    cam.position.set(titleOffset ? 0.32 : 0.0, 1.94, 0.68);
    cam.lookAt(
      ISLAND_CENTER.x - (titleOffset ? 0.22 : 0.0),
      ISLAND_CENTER.y + 0.05,
      ISLAND_CENTER.z
    );
  }

  private detectSoftwareGl(renderer: THREE.WebGLRenderer): void {
    try {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
        gpu
      );
    } catch {
      this.isSoftwareGl = false;
    }
  }

  private startSoftwarePacedLoop(): void {
    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    renderer.setAnimationLoop(null);
    xb.core.pause();

    let last = performance.now();
    const tick = () => {
      if (xb.core.renderer.xr.isPresenting) {
        return;
      }
      const now = performance.now();
      const dtMs = Math.min(50, Math.max(16, now - last));
      last = now;
      xb.core.stepFrame(dtMs);

      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.softwareLoopTimer = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.softwareLoopTimer = window.setTimeout(tick, 80);
        }
      };
      this.softwareLoopTimer = window.setTimeout(poll, 5);
    };
    this.softwareLoopTimer = window.setTimeout(tick, 50);
  }

  private updateSpatialCardVisibility(): void {
    const inXr = Boolean(xb.core.renderer?.xr?.isPresenting);
    const hudActive = this.state === 'playing' && (inXr || this.spatialHudVisible);
    if (this.spatialCard) {
      this.spatialCard.visible = hudActive;
    }
    if (this.spatialBestiaryCard) {
      this.spatialBestiaryCard.visible = hudActive && this.spatialBestiaryVisible;
      this.syncSpatialBestiaryRigTransform();
    }
  }

  public toggleSpatialHud(): boolean {
    this.spatialHudVisible = !this.spatialHudVisible;
    this.updateSpatialCardVisibility();
    this.emitSnapshot(true);
    return this.spatialHudVisible;
  }

  public toggleSpatialBestiary(force?: boolean): boolean {
    this.spatialBestiaryVisible =
      typeof force === 'boolean' ? force : !this.spatialBestiaryVisible;
    if (this.spatialBestiaryVisible) {
      this.spatialBestiaryAnimClock = 0;
      this.refreshSpatialBestiaryUnit();
    }
    if (this.spatialBestiaryToggleBtn) {
      this.spatialBestiaryToggleBtn.style.backgroundColor = this.spatialBestiaryVisible
        ? '#164e63'
        : '#102238';
    }
    this.updateSpatialCardVisibility();
    return this.spatialBestiaryVisible;
  }

  public enterBattlefieldFromCoop(): void {
    this.state = 'playing';
    document.body.dataset.state = 'playing';
    if (this.turretActors.size === 0) {
      this.placeStarterBastionTurret();
    }
    this.updateSpatialCardVisibility();
    this.emitSnapshot(true);
  }

  public onXRSessionStarted(): void {
    this.applyAREnvironmentVisuals(this.activeEnvironmentId);

    if (this.state === 'title') {
      this.startNewGame(Boolean(this.network.roomCode));
    }

    // Center tabletop in front of Quest 3 headset if floor-calibrated head pose is active
    if (xb.core.camera && xb.core.camera.position.y > 0.35) {
      this.recenterArenaToHead(false);
    }

    this.spatialHudVisible = true;
    this.updateSpatialCardVisibility();
    xb.core.resume();
    this.emitSnapshot(true);
  }

  public onXRSessionEnded(): void {
    this.applyAREnvironmentVisuals(this.activeEnvironmentId);
    this.arenaDragController = null;
    this.xrButtonPrev.clear();
    this.spatialHudVisible = false;
    this.updateSpatialCardVisibility();
    this.emitSnapshot(true);
  }

  public onSimulatorStarted(): void {
    this.frameOverviewCamera(this.state === 'title');
    this.applyAREnvironmentVisuals(this.activeEnvironmentId);
    this.updateSpatialCardVisibility();
    xb.core.resume();
    this.emitSnapshot(true);
  }

  public getActiveEnvironment(): AREnvironmentPreset {
    return resolveAREnvironment(this.activeEnvironmentId);
  }

  public async setAREnvironment(
    envId: AREnvironmentId,
    announce = true
  ): Promise<AREnvironmentPreset> {
    const preset = resolveAREnvironment(envId);
    const changed = preset.id !== this.activeEnvironmentId;
    this.activeEnvironmentId = preset.id;

    try {
      localStorage.setItem('aegis_ar_env', preset.id);
    } catch {
      // Ignore storage errors in restricted contexts
    }

    if (xb.core.options?.simulator) {
      xb.core.options.simulator.activeEnvironmentIndex = getAREnvironmentIndex(
        preset.id
      );
    }

    this.applyAREnvironmentVisuals(preset.id);

    if (xb.core.simulatorRunning && xb.core.simulator) {
      try {
        await xb.core.simulator.setEnvironment(
          preset.name,
          buildSimulatorManifestDataUrl(preset, xb.XR_BLOCKS_ASSETS_PATH)
        );
      } catch (err) {
        console.warn('AR simulator room asset load note:', err);
      }
    }

    if (changed && this.state === 'playing') {
      this.pushCombatEvent('turret', 'info', `AR Environment: ${preset.name}`);
    }
    if (announce) {
      this.onBannerMessage(`AR Environment · ${preset.name}`, 'info');
    }
    this.emitSnapshot(true);
    return preset;
  }

  public async cycleAREnvironment(delta = 1): Promise<AREnvironmentPreset> {
    const next = cycleAREnvironmentPreset(this.activeEnvironmentId, delta);
    return this.setAREnvironment(next.id, true);
  }

  private bindSimulatorEnvironmentEvents(): void {
    this.simulatorEnvListener = (ev: Event) => {
      const idx = (ev as CustomEvent & { environmentIndex?: number })
        .environmentIndex;
      if (typeof idx !== 'number') return;
      const preset = DEFAULT_AR_ENVIRONMENTS[idx];
      if (!preset || preset.id === this.activeEnvironmentId) return;
      this.activeEnvironmentId = preset.id;
      try {
        localStorage.setItem('aegis_ar_env', preset.id);
      } catch {
        // Ignore storage errors
      }
      this.applyAREnvironmentVisuals(preset.id);
      this.emitSnapshot(true);
    };
    window.addEventListener(
      'setSimulatorEnvironment',
      this.simulatorEnvListener
    );
  }

  private setupEnvironmentStage(): void {
    const stageRingGeo = new THREE.RingGeometry(
      SEA_OUTER_RADIUS + 0.06,
      SEA_OUTER_RADIUS + 0.11,
      64
    );
    stageRingGeo.rotateX(-Math.PI / 2);
    const stageRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(stageRingGeo, stageRingMat);
    ring.position.y = -0.05;
    ring.xb = { pointerEvents: 'none' };
    this.stageHorizonRing = ring;

    const polarGrid = new THREE.PolarGridHelper(
      SEA_OUTER_RADIUS + 0.72,
      12,
      5,
      64,
      0x38bdf8,
      0x0f2942
    );
    polarGrid.position.y = -0.056;
    const gridMat = polarGrid.material;
    if (Array.isArray(gridMat)) {
      gridMat.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.24;
      });
    } else if (gridMat) {
      gridMat.transparent = true;
      gridMat.opacity = 0.24;
    }
    polarGrid.xb = { pointerEvents: 'none' };
    this.stageGridHelper = polarGrid;

    this.arenaRoot.add(ring, polarGrid);
  }

  private applyAREnvironmentVisuals(envId: AREnvironmentId): void {
    const preset = resolveAREnvironment(envId);
    const inXr = Boolean(xb.core.renderer?.xr?.isPresenting);
    const passthrough = inXr && xb.core.environmentBlendMode !== 'opaque';
    const simRoomActive =
      Boolean(xb.core.simulatorRunning) && !inXr && preset.hasPhysicalRoom;

    if (this.hemiLight) {
      this.hemiLight.color.setHex(preset.lighting.hemiSkyHex);
      this.hemiLight.groundColor.setHex(preset.lighting.hemiGroundHex);
      this.hemiLight.intensity = preset.lighting.hemiIntensity;
    }
    if (this.keyLight) {
      this.keyLight.color.setHex(preset.lighting.keyColorHex);
      this.keyLight.intensity = preset.lighting.keyIntensity;
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(preset.lighting.rimColorHex);
      this.rimLight.intensity = preset.lighting.rimIntensity;
    }

    const renderer = xb.core.renderer as THREE.WebGLRenderer | undefined;
    if (renderer) {
      renderer.toneMappingExposure = preset.atmosphere.exposure;
    }

    if (this.islandRig) {
      const oceanMat = this.islandRig.oceanMesh
        .material as THREE.MeshStandardMaterial;
      oceanMat.color.setHex(preset.atmosphere.oceanTintHex);
      oceanMat.emissive.setHex(preset.atmosphere.oceanEmissiveHex);
      oceanMat.emissiveIntensity = preset.atmosphere.oceanEmissiveIntensity;
      oceanMat.opacity = passthrough || simRoomActive ? 0.72 : 0.9;
    }

    if (this.stageHorizonRing) {
      this.stageHorizonRing.visible = !passthrough;
      const mat = this.stageHorizonRing.material as THREE.MeshBasicMaterial;
      mat.color.setHex(preset.atmosphere.stageRingHex);
      mat.opacity = simRoomActive ? 0.28 : 0.44;
    }

    if (this.stageGridHelper) {
      this.stageGridHelper.visible =
        !passthrough && !simRoomActive && preset.atmosphere.stageGridVisible;
    }

    if (xb.core.scene) {
      if (passthrough || simRoomActive) {
        xb.core.scene.background = null;
        xb.core.scene.fog = null;
      } else {
        xb.core.scene.background = new THREE.Color(
          preset.atmosphere.backgroundHex
        );
        xb.core.scene.fog = new THREE.FogExp2(
          preset.atmosphere.fogHex,
          preset.atmosphere.fogDensity
        );
      }
    }
  }

  public recenterArenaToHead(announce = true): void {
    const cam = xb.core.camera;
    if (!cam) return;
    cam.getWorldPosition(_vecA);
    cam.getWorldQuaternion(_quat);
    _euler.setFromQuaternion(_quat, 'YXZ');
    const placed = computeArenaPlacementFromHead(
      { x: _vecA.x, y: _vecA.y, z: _vecA.z },
      _euler.y,
      1.15,
      -0.46
    );
    this.arenaRoot.position.set(placed.x, placed.y, placed.z);
    this.arenaRoot.rotation.y = placed.rotationY;
    this.positionSpatialCardNearArena();
    if (announce) {
      this.onBannerMessage('Bastion Tabletop Recentered', 'info');
    }
  }

  public snapArenaToDetectedPlane(): boolean {
    const planes = xb.world?.planes?.get?.() ?? [];
    const cam = xb.core.camera;
    if (cam) cam.getWorldPosition(_vecA);
    else _vecA.set(0, 1.5, 0);

    let bestPlane: xb.DetectedPlane | null = null;
    let bestScore = Infinity;

    for (const plane of planes) {
      const orientation = plane.orientation ? String(plane.orientation).toLowerCase() : 'horizontal';
      if (orientation !== 'horizontal') continue;
      plane.getWorldPosition(_vecB);
      if (_vecB.y < 0.25 || _vecB.y > 1.35) continue;
      const distToUser = Math.hypot(_vecB.x - _vecA.x, _vecB.z - _vecA.z);
      if (distToUser > 2.4) continue;
      const label = (plane.label || '').toLowerCase();
      const labelBonus = label.includes('table') || label.includes('desk') ? -0.45 : 0;
      const score = Math.abs(_vecB.y - (_vecA.y - 0.55)) + distToUser * 0.35 + labelBonus;
      if (score < bestScore) {
        bestScore = score;
        bestPlane = plane;
      }
    }

    if (!bestPlane) {
      this.recenterArenaToHead(false);
      this.onBannerMessage('No Quest table plane detected yet · Recentered to view', 'info');
      return false;
    }

    bestPlane.getWorldPosition(_vecB);
    this.arenaRoot.position.set(this.arenaRoot.position.x, _vecB.y + 0.04, this.arenaRoot.position.z);
    this.positionSpatialCardNearArena();
    this.pulseHaptics(0.45, 50);
    this.onBannerMessage('Bastion Anchored to Real-World Surface', 'good');
    return true;
  }

  public adjustArenaScale(delta: number): void {
    const next = clampArenaScale(this.arenaRoot.scale.x + delta);
    this.arenaRoot.scale.setScalar(next);
    this.positionSpatialCardNearArena();
  }

  public sellSelectedTurret(): boolean {
    if (this.selectedTurretId && this.turretActors.has(this.selectedTurretId)) {
      this.sellTurret(this.selectedTurretId);
      this.pulseHaptics(0.35, 35);
      return true;
    }
    this.onBannerMessage('Select a turret first to sell it', 'info');
    return false;
  }

  private positionSpatialCardNearArena(): void {
    const yaw = this.arenaRoot.rotation.y;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    if (this.spatialCard) {
      const offsetX = 0.78;
      const offsetZ = 0.08;
      const wx = this.arenaRoot.position.x + offsetX * cos + offsetZ * sin;
      const wz = this.arenaRoot.position.z - offsetX * sin + offsetZ * cos;
      this.spatialCard.position.set(wx, this.arenaRoot.position.y + 0.28, wz);
      this.spatialCard.rotation.y = yaw - 0.38;
    }
    if (this.spatialBestiaryCard) {
      const offsetX = -0.78;
      const offsetZ = 0.08;
      const wx = this.arenaRoot.position.x + offsetX * cos + offsetZ * sin;
      const wz = this.arenaRoot.position.z - offsetX * sin + offsetZ * cos;
      this.spatialBestiaryCard.position.set(wx, this.arenaRoot.position.y + 0.26, wz);
      this.spatialBestiaryCard.rotation.y = yaw + 0.38;
      this.syncSpatialBestiaryRigTransform();
    }
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 1.35);
    hemi.position.set(0, 6, 0);
    this.hemiLight = hemi;
    this.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(2.4, 4.2, 2.0);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 12;
      key.shadow.camera.left = -2.2;
      key.shadow.camera.right = 2.2;
      key.shadow.camera.top = 2.2;
      key.shadow.camera.bottom = -2.2;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.keyLight = key;
    this.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rim.position.set(-2.5, 2.2, -3.4);
    this.rimLight = rim;
    this.add(rim);
  }

  private setupPlacementGhost(): void {
    const ghost = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.06, 0.085, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    const rangeGeo = new THREE.RingGeometry(0.76, 0.78, 48);
    rangeGeo.rotateX(-Math.PI / 2);
    const rangeRing = new THREE.Mesh(
      rangeGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ghost.add(ring, rangeRing);
    ghost.position.y = 0.016;
    ghost.visible = false;
    ghost.xb = { pointerEvents: 'none' };
    this.arenaRoot.add(ghost);
    this.placementGhost = ghost;
    this.placementGhostRing = ring;
  }

  private setupPools(): void {
    const projGeo = new THREE.SphereGeometry(0.018, 8, 8);
    const projMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.projectileMesh = new THREE.InstancedMesh(
      projGeo,
      projMat,
      MAX_PROJECTILES
    );
    this.projectileMesh.frustumCulled = false;
    this.projectileMesh.xb = { pointerEvents: 'none' };

    const partGeo = new THREE.OctahedronGeometry(0.016, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(
      partGeo,
      partMat,
      MAX_PARTICLES
    );
    this.particleMesh.frustumCulled = false;
    this.particleMesh.xb = { pointerEvents: 'none' };

    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        life: 0,
        damage: 0,
        splashRadius: 0,
        color: 0x38bdf8,
        fromEnemy: false,
        targetEnemyId: null,
      });
      this.projectileMesh.setMatrixAt(i, _mat4);
      this.projectileMesh.setColorAt(i, _color.setHex(0xffffff));
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        size: 1,
        color: 0xf59e0b,
      });
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }

    this.projectileMesh.instanceMatrix.needsUpdate = true;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.arenaRoot.add(this.projectileMesh, this.particleMesh);
  }

  private setupPulseWave(): void {
    const geo = new THREE.RingGeometry(0.18, 0.25, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.03;
    mesh.visible = false;
    mesh.xb = { pointerEvents: 'none' };
    this.arenaRoot.add(mesh);
    this.pulseWaveMesh = mesh;
  }

  private setupSpatialCard(): void {
    const inactiveBtnStyle = {
      backgroundColor: '#102238',
      borderColor: '#334155',
      borderWidth: 1,
      color: '#f8fafc',
    };
    const activeBtnStyle = {
      backgroundColor: '#164e63',
      borderColor: '#38bdf8',
      borderWidth: 1.5,
      color: '#f8fafc',
    };
    const utilityBtnStyle = {
      backgroundColor: '#102238',
      borderColor: '#38bdf8',
      borderWidth: 1,
      color: '#f8fafc',
    };

    this.spatialWaveText = new xb.UIText({
      text: 'WAVE 0 · READY',
      style: { fontSize: 20, fontWeight: 'bold', textAlign: 'center', color: '#f8fafc' },
    });
    this.spatialStatusText = new xb.UIText({
      text: 'Scrap: 220 · Base: 100%',
      style: { fontSize: 16, textAlign: 'center', color: '#cbd5e1' },
    });
    this.spatialWaveBtn = new xb.UIButton({
      label: 'Launch Wave',
      icon: 'play_arrow',
      style: { width: '100%', ...utilityBtnStyle },
      onClick: () => this.startNextWave(),
    });

    const pulseBtn = new xb.UIButton({
      label: `Pulse ${DEFENSE_BLUEPRINTS.pulse.cost}`,
      style: { flexGrow: 1, ...activeBtnStyle },
      onClick: () => this.selectDefense('pulse'),
    });
    const skyBtn = new xb.UIButton({
      label: `Sky AA ${DEFENSE_BLUEPRINTS.skylance.cost}`,
      style: { flexGrow: 1, ...inactiveBtnStyle },
      onClick: () => this.selectDefense('skylance'),
    });
    const mortarBtn = new xb.UIButton({
      label: `Mortar ${DEFENSE_BLUEPRINTS.mortar.cost}`,
      style: { flexGrow: 1, ...inactiveBtnStyle },
      onClick: () => this.selectDefense('mortar'),
    });
    const aegisBtn = new xb.UIButton({
      label: `Aegis ${DEFENSE_BLUEPRINTS.aegis.cost}`,
      style: { flexGrow: 1, ...inactiveBtnStyle },
      onClick: () => this.selectDefense('aegis'),
    });
    this.spatialDefenseBtns.set('pulse', pulseBtn);
    this.spatialDefenseBtns.set('skylance', skyBtn);
    this.spatialDefenseBtns.set('mortar', mortarBtn);
    this.spatialDefenseBtns.set('aegis', aegisBtn);

    this.spatialUpgradeText = new xb.UIText({
      text: 'PULSE UPGRADES · MK 0',
      style: { fontSize: 14, textAlign: 'center', color: '#fbbf24' },
    });
    const upgradeRowChildren = UPGRADE_STATS.map((stat) => {
      const btn = new xb.UIButton({
        label: `+${UPGRADE_STAT_META[stat].shortLabel}`,
        style: { flexGrow: 1, ...inactiveBtnStyle },
        onClick: () => void this.upgradeTurretStat(this.selectedDefense, stat),
      });
      this.spatialUpgradeBtns.set(stat, btn);
      return btn;
    });

    this.spatialSellBtn = new xb.UIButton({
      label: 'Sell',
      icon: 'sell',
      style: { flexGrow: 1, ...inactiveBtnStyle },
      onClick: () => void this.sellSelectedTurret(),
    });

    const card = new xb.UICard({
      size: { width: 0.56, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 14,
        backgroundColor: '#091322',
        borderColor: '#38bdf8',
        borderWidth: 1.5,
      },
      children: [
        new xb.UIText({
          text: 'AEGIS COMMAND',
          style: { fontSize: 22, fontWeight: 'bold', textAlign: 'center', color: '#38bdf8' },
        }),
        this.spatialWaveText,
        this.spatialStatusText,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [pulseBtn, skyBtn],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [mortarBtn, aegisBtn],
        }),
        this.spatialUpgradeText,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: upgradeRowChildren,
        }),
        this.spatialWaveBtn,
        new xb.UIButton({
          label: 'Orbital Pulse',
          icon: 'bolt',
          style: { width: '100%', ...utilityBtnStyle },
          onClick: () => this.triggerOrbitalPulse(),
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Recenter',
              icon: 'center_focus_strong',
              style: { flexGrow: 1, ...inactiveBtnStyle },
              onClick: () => this.recenterArenaToHead(),
            }),
            new xb.UIButton({
              label: 'Snap Table',
              icon: 'layers',
              style: { flexGrow: 1, ...inactiveBtnStyle },
              onClick: () => void this.snapArenaToDetectedPlane(),
            }),
            this.spatialSellBtn,
          ],
        }),
        (this.spatialBestiaryToggleBtn = new xb.UIButton({
          label: 'Enemy Bestiary',
          icon: 'menu_book',
          style: { width: '100%', ...utilityBtnStyle },
          onClick: () => void this.toggleSpatialBestiary(),
        })),
        (this.spatialEnvBtn = new xb.UIButton({
          label: `AR Env: ${this.getActiveEnvironment().shortLabel}`,
          icon: 'public',
          style: { width: '100%', ...inactiveBtnStyle },
          onClick: () => void this.cycleAREnvironment(1),
        })),
        new xb.UIExitButton(),
      ],
    });
    card.position.set(0.78, 1.14, -1.04);
    card.rotation.y = -0.38;
    card.scale.setScalar(0.95);
    card.visible = false;
    this.spatialCard = card;
    this.add(card);

    this.setupSpatialBestiaryCard(inactiveBtnStyle, utilityBtnStyle);
  }

  private setupSpatialBestiaryCard(
    inactiveBtnStyle: Record<string, string | number>,
    utilityBtnStyle: Record<string, string | number>
  ): void {
    this.spatialBestiaryTitle = new xb.UIText({
      text: 'SCUTTLER',
      style: { fontSize: 20, fontWeight: 'bold', textAlign: 'center', color: '#f8fafc' },
    });
    this.spatialBestiaryMeta = new xb.UIText({
      text: 'LAND · WAVE 1 · 36 HP',
      style: { fontSize: 14, textAlign: 'center', color: '#38bdf8' },
    });
    this.spatialBestiaryDetails = new xb.UIText({
      text: '',
      style: {
        fontSize: 14,
        lineHeight: 1.35,
        textAlign: 'left',
        color: '#cbd5e1',
        whiteSpace: 'pre-line',
      },
    });
    this.spatialBestiaryAnimBtn = new xb.UIButton({
      label: 'Attack Preview',
      icon: 'bolt',
      style: { flexGrow: 1.4, ...utilityBtnStyle },
      onClick: () => this.toggleSpatialBestiaryAnimMode(),
    });

    const bestiaryCard = new xb.UICard({
      size: { width: 0.56, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 9,
        padding: 14,
        backgroundColor: '#091322',
        borderColor: '#38bdf8',
        borderWidth: 1.5,
      },
      children: [
        new xb.UIText({
          text: 'ENEMY BESTIARY · MR PREVIEW',
          style: { fontSize: 15, fontWeight: 'bold', textAlign: 'center', color: '#94a3b8' },
        }),
        this.spatialBestiaryTitle,
        this.spatialBestiaryMeta,
        this.spatialBestiaryDetails,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Prev',
              icon: 'chevron_left',
              style: { flexGrow: 1, ...inactiveBtnStyle },
              onClick: () => this.cycleSpatialBestiary(-1),
            }),
            this.spatialBestiaryAnimBtn,
            new xb.UIButton({
              label: 'Next',
              icon: 'chevron_right',
              style: { flexGrow: 1, ...inactiveBtnStyle },
              onClick: () => this.cycleSpatialBestiary(1),
            }),
          ],
        }),
        new xb.UIButton({
          label: 'Close Bestiary',
          icon: 'close',
          style: { width: '100%', ...inactiveBtnStyle },
          onClick: () => void this.toggleSpatialBestiary(false),
        }),
      ],
    });

    // Floating holographic pedestal mounted on a sibling rig synced to the spatial bestiary card
    const pedestalGeo = new THREE.RingGeometry(0.11, 0.14, 32);
    pedestalGeo.rotateX(-Math.PI / 2);
    const pedestalMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pedestalRing = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestalRing.position.set(0, 0.31, 0.05);
    pedestalRing.xb = { pointerEvents: 'none' };

    this.spatialBestiaryStage.position.set(0, 0.32, 0.05);
    this.spatialBestiaryStage.xb = { pointerEvents: 'none' };
    this.spatialBestiaryRig.xb = { pointerEvents: 'none' };
    this.spatialBestiaryRig.add(pedestalRing, this.spatialBestiaryStage);
    this.spatialBestiaryRig.visible = false;
    this.add(this.spatialBestiaryRig);

    bestiaryCard.position.set(-0.78, 1.12, -1.04);
    bestiaryCard.rotation.y = 0.38;
    bestiaryCard.scale.setScalar(0.95);
    bestiaryCard.visible = false;
    this.spatialBestiaryCard = bestiaryCard;
    this.add(bestiaryCard);
    this.syncSpatialBestiaryRigTransform();
    this.refreshSpatialBestiaryUnit();
  }

  private syncSpatialBestiaryRigTransform(): void {
    if (!this.spatialBestiaryCard) return;
    this.spatialBestiaryRig.position.copy(this.spatialBestiaryCard.position);
    this.spatialBestiaryRig.quaternion.copy(this.spatialBestiaryCard.quaternion);
    this.spatialBestiaryRig.scale.copy(this.spatialBestiaryCard.scale);
    this.spatialBestiaryRig.visible = this.spatialBestiaryCard.visible;
  }

  private cycleSpatialBestiary(delta: number): void {
    const count = BESTIARY_ENTRIES.length;
    this.spatialBestiaryIndex = (this.spatialBestiaryIndex + delta + count) % count;
    this.spatialBestiaryAnimClock = 0;
    this.refreshSpatialBestiaryUnit();
  }

  private toggleSpatialBestiaryAnimMode(): void {
    this.spatialBestiaryAnimMode =
      this.spatialBestiaryAnimMode === 'idle' ? 'attack' : 'idle';
    this.spatialBestiaryAnimClock = 0;
    this.refreshSpatialBestiaryButton();
  }

  private refreshSpatialBestiaryButton(): void {
    if (!this.spatialBestiaryAnimBtn) return;
    const entry = BESTIARY_ENTRIES[this.spatialBestiaryIndex];
    const profile = BESTIARY_ANIMATION_PROFILES[entry.type];
    const isAttack = this.spatialBestiaryAnimMode === 'attack';
    this.spatialBestiaryAnimBtn.label = isAttack ? 'Stop Attack' : 'Attack Preview';
    this.spatialBestiaryAnimBtn.icon = isAttack ? 'stop' : 'bolt';
    this.spatialBestiaryAnimBtn.style.backgroundColor = isAttack ? '#7c2d12' : '#102238';
    this.spatialBestiaryAnimBtn.style.borderColor = isAttack ? '#f97316' : '#38bdf8';
    if (this.spatialBestiaryMeta) {
      const animLabel = isAttack ? profile.attackLabel : profile.idleLabel;
      this.spatialBestiaryMeta.text =
        `${entry.domain.toUpperCase()} · WAVE ${entry.unlockWave}+ · ${entry.archetype.baseHp} HP · ${animLabel.toUpperCase()}`;
    }
  }

  private disposeSpatialBestiaryModel(): void {
    while (this.spatialBestiaryStage.children.length > 0) {
      const child = this.spatialBestiaryStage.children[0];
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      this.spatialBestiaryStage.remove(child);
    }
    this.spatialBestiaryVisuals = null;
  }

  private refreshSpatialBestiaryUnit(): void {
    const entry = BESTIARY_ENTRIES[this.spatialBestiaryIndex];
    if (!entry) return;

    this.disposeSpatialBestiaryModel();
    const visuals = createEnemyModel(entry.type, false);
    visuals.group.traverse((obj) => {
      obj.xb = { pointerEvents: 'none' };
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.PlaneGeometry) {
        obj.visible = false;
      }
    });
    this.spatialBestiaryBaseScale = entry.type === 'ironclad' ? 1.25 : entry.type === 'bomber' ? 1.4 : 1.75;
    visuals.group.scale.setScalar(this.spatialBestiaryBaseScale);
    this.spatialBestiaryStage.add(visuals.group);
    this.spatialBestiaryVisuals = visuals;

    if (this.spatialBestiaryTitle) {
      this.spatialBestiaryTitle.text = `${entry.name.toUpperCase()} (${entry.classification})`;
    }
    if (this.spatialBestiaryDetails) {
      const vuln = entry.vulnerabilities[0] ?? '';
      const tip = entry.tacticalTips[0] ?? '';
      this.spatialBestiaryDetails.text = `Weakness: ${vuln}\nTactic: ${tip}`;
    }
    this.refreshSpatialBestiaryButton();
  }

  private updateSpatialBestiaryAnimation(dt: number): void {
    if (!this.spatialBestiaryCard?.visible || !this.spatialBestiaryVisuals) return;
    this.syncSpatialBestiaryRigTransform();
    const entry = BESTIARY_ENTRIES[this.spatialBestiaryIndex];
    if (!entry) return;

    this.spatialBestiaryAnimClock += dt;
    const pose = evaluateBestiaryPose(
      entry.type,
      this.spatialBestiaryAnimMode,
      this.spatialBestiaryAnimClock
    );
    const { group, bodyMaterials, telegraphRing, rotorOrProp } = this.spatialBestiaryVisuals;
    group.position.set(pose.offsetX * 1.4, pose.offsetY * 1.4, pose.offsetZ * 1.4);
    group.rotation.set(pose.rotX, this.spatialBestiaryAnimClock * 0.45 + pose.rotY, pose.rotZ);
    group.scale.setScalar(this.spatialBestiaryBaseScale * pose.scale);

    const glowMat = bodyMaterials[2];
    if (glowMat) {
      glowMat.emissiveIntensity = pose.glowIntensity;
    }
    if (rotorOrProp) {
      rotorOrProp.rotation.z += dt * pose.propSpinSpeed;
    }
    if (pose.telegraphAlpha > 0.02) {
      telegraphRing.visible = true;
      telegraphRing.scale.setScalar(pose.telegraphScale);
      const ringMat = telegraphRing.material as THREE.MeshBasicMaterial;
      ringMat.opacity = pose.telegraphAlpha;
    } else {
      telegraphRing.visible = false;
    }
  }

  private bindDesktopInputs(): void {
    const dom = xb.core.renderer.domElement;
    if (!dom) return;

    const getLocalIslandHit = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, xb.core.camera);
      _islandPlane.set(
        new THREE.Vector3(0, 1, 0),
        -(this.arenaRoot.position.y + 0.012 * this.arenaRoot.scale.y)
      );
      if (!_raycaster.ray.intersectPlane(_islandPlane, _vecA)) return null;
      const worldHit = _vecA.clone();
      this.arenaRoot.worldToLocal(_vecA);
      return { localX: _vecA.x, localZ: _vecA.z, world: worldHit };
    };

    dom.addEventListener('pointermove', (e) => {
      if (this.state !== 'playing') return;
      if (xb.core.renderer.xr.isPresenting) return;
      const hit = getLocalIslandHit(e.clientX, e.clientY);
      if (!hit) {
        this.hoverIslandLocal = null;
        if (this.placementGhost) this.placementGhost.visible = false;
        return;
      }

      if (this.draggingTurretId && this.isPointerDown) {
        const actor = this.turretActors.get(this.draggingTurretId);
        if (actor) {
          const snapped = snapToIslandPoint(hit.localX, hit.localZ);
          actor.position.set(snapped.x, 0.012, snapped.z);
          actor.data.x = snapped.x;
          actor.data.z = snapped.z;
          actor.visuals.rangeRing.visible = true;
        }
      } else {
        const dist = Math.hypot(hit.localX, hit.localZ);
        if (dist <= ISLAND_RADIUS) {
          this.hoverIslandLocal = { x: hit.localX, z: hit.localZ };
        } else {
          this.hoverIslandLocal = null;
        }
      }

      // Sync co-op cursor presence at throttled rate
      if (this.network.roomCode && performance.now() - this.cursorSyncAccum > 70) {
        this.cursorSyncAccum = performance.now();
        this.network.send({
          type: 'cursor_update',
          x: hit.localX,
          y: 0.05,
          z: hit.localZ,
          pinching: this.isPointerDown,
        });
      }
    });

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (this.state !== 'playing') return;
      if (xb.core.renderer.xr.isPresenting || xb.core.simulatorRunning) return;
      this.isPointerDown = true;

      const rect = dom.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, xb.core.camera);

      // 1. Check direct hand-pinch / click on an active Enemy (Kinetic Zap!)
      const enemyHits = _raycaster.intersectObjects(this.enemiesGroup.children, true);
      if (enemyHits.length > 0) {
        const hitObj = enemyHits[0].object;
        for (const [eid, entry] of this.enemyVisuals.entries()) {
          if (!entry.data.dead && xb.objectIsDescendantOf(hitObj, entry.visuals.group)) {
            this.damageEnemy(eid, 16, true);
            this.spawnParticles(entry.data.x, entry.data.y + 0.05, entry.data.z, 6, 0x38bdf8);
            this.audio.playTurretFire(
              'pulse',
              this.arenaLocalToWorld(entry.data.x, entry.data.y + 0.05, entry.data.z)
            );
            return;
          }
        }
      }

      // 2. Check grab on an existing Turret for repositioning
      const turretHits = _raycaster.intersectObjects(this.turretsGroup.children, true);
      if (turretHits.length > 0) {
        const hitObj = turretHits[0].object;
        for (const [tid, actor] of this.turretActors.entries()) {
          if (xb.objectIsDescendantOf(hitObj, actor)) {
            this.draggingTurretId = tid;
            this.selectedTurretId = tid;
            actor.visuals.rangeRing.visible = true;
            this.selectDefense(actor.data.type);
            return;
          }
        }
      }

      // 3. Otherwise place selected defense on Bastion Island
      const hit = getLocalIslandHit(e.clientX, e.clientY);
      if (hit && Math.hypot(hit.localX, hit.localZ) <= ISLAND_RADIUS) {
        this.tryPlaceTurret(this.selectedDefense, hit.localX, hit.localZ);
      }
    });

    window.addEventListener('pointerup', () => {
      this.isPointerDown = false;
      if (this.draggingTurretId) {
        const actor = this.turretActors.get(this.draggingTurretId);
        if (actor) {
          actor.visuals.rangeRing.visible = false;
          this.handleTurretMoved(actor);
        }
        this.draggingTurretId = null;
      }
    });

    window.addEventListener('keydown', (e) => {
      this.keysHeld.add(e.code);
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (this.state === 'playing') {
        if (e.code === 'Digit1') this.selectDefense('pulse');
        else if (e.code === 'Digit2') this.selectDefense('skylance');
        else if (e.code === 'Digit3') this.selectDefense('mortar');
        else if (e.code === 'Digit4') this.selectDefense('aegis');
        else if (e.code === 'Space') {
          e.preventDefault();
          if (!this.waveActive) this.startNextWave();
          else this.triggerOrbitalPulse();
        } else if (e.code === 'KeyE') {
          this.triggerOrbitalPulse();
        } else if (e.code === 'Backspace' || e.code === 'Delete') {
          if (this.selectedTurretId) this.sellTurret(this.selectedTurretId);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysHeld.clear();
      this.isPointerDown = false;
      this.draggingTurretId = null;
    });
  }

  private bindNetworkEvents(): void {
    this.network.onEvent = (ev: CoopEvent) => {
      if (ev.type === 'room_joined') {
        this.coopPlayers = ev.players;
        this.isCoopHost = ev.isHost;
        const me = ev.players.find((p) => p.id === ev.playerId);
        this.localPlayerColor = me?.color ?? '#38bdf8';
        this.resetBattlefieldState();
        this.scrap = ev.scrap;
        this.score = ev.score;
        this.baseHp = ev.baseHp;
        this.wave = ev.wave;
        if (ev.upgrades) {
          this.turretUpgrades = cloneUpgrades(ev.upgrades);
        }
        for (const t of ev.turrets) {
          this.spawnTurretActor({
            id: t.id,
            type: t.type,
            x: t.x,
            z: t.z,
            rotationY: t.rotationY,
            ownerId: t.ownerId,
            ownerName: t.ownerName,
            ownerColor: t.ownerColor,
            cooldown: 0,
            level: 1,
          });
        }
        this.syncAllyBeacons();
        this.pushCombatEvent(
          'squad',
          'good',
          `Squad Room ${ev.roomCode} linked (${ev.players.length}/4)`
        );
        this.onBannerMessage(
          `Squad Room ${ev.roomCode} active (${ev.players.length}/4)`,
          'good'
        );
        this.emitSnapshot(true);
      } else if (ev.type === 'room_players') {
        this.coopPlayers = ev.players;
        this.isCoopHost = ev.hostId === this.network.playerId;
        this.syncAllyBeacons();
        this.emitSnapshot(true);
      } else if (ev.type === 'turret_placed') {
        if (!this.turretActors.has(ev.turret.id)) {
          this.spawnTurretActor({
            id: ev.turret.id,
            type: ev.turret.type,
            x: ev.turret.x,
            z: ev.turret.z,
            rotationY: ev.turret.rotationY,
            ownerId: ev.turret.ownerId,
            ownerName: ev.turret.ownerName,
            ownerColor: ev.turret.ownerColor,
            cooldown: 0,
            level: 1,
          });
          this.audio.playPlace(
            ev.turret.type,
            this.arenaLocalToWorld(ev.turret.x, 0.04, ev.turret.z)
          );
          this.pushCombatEvent(
            'turret',
            'info',
            `${ev.turret.ownerName}: ${formatTurretPlacedMessage(ev.turret.type)}`
          );
        }
        if (typeof ev.scrap === 'number') this.scrap = ev.scrap;
        this.emitSnapshot(true);
      } else if (ev.type === 'turret_moved') {
        const actor = this.turretActors.get(ev.id);
        if (actor) {
          actor.position.set(ev.x, 0.012, ev.z);
          actor.rotation.y = ev.rotationY;
          actor.data.x = ev.x;
          actor.data.z = ev.z;
          actor.data.rotationY = ev.rotationY;
        }
      } else if (ev.type === 'turret_removed') {
        this.removeTurretActor(ev.id);
        if (typeof ev.scrap === 'number') this.scrap = ev.scrap;
        this.emitSnapshot(true);
      } else if (ev.type === 'turret_upgraded') {
        this.turretUpgrades[ev.defenseType][ev.stat] = ev.tier;
        this.applyVisualUpgradesForType(ev.defenseType);
        if (typeof ev.scrap === 'number') this.scrap = ev.scrap;
        this.audio.playUpgrade(ev.defenseType, ev.tier);
        this.pushCombatEvent(
          'upgrade',
          ev.tier >= MAX_UPGRADE_TIER ? 'good' : 'info',
          formatUpgradeEventMessage(
            ev.defenseType,
            ev.stat,
            ev.tier,
            this.turretUpgrades
          )
        );
        this.onBannerMessage(
          `Squad Upgraded ${DEFENSE_BLUEPRINTS[ev.defenseType].name} ${UPGRADE_STAT_META[ev.stat].label} Mk.${ev.tier}`,
          'good'
        );
        this.emitSnapshot(true);
      } else if (ev.type === 'wave_started') {
        if (!this.waveActive || this.wave < ev.wave) {
          this.beginWaveInternal(ev.wave, false);
        }
      } else if (ev.type === 'cursor_update') {
        const p = this.coopPlayers.find((pl) => pl.id === ev.playerId);
        if (p) {
          p.cursorX = ev.x;
          p.cursorY = ev.y;
          p.cursorZ = ev.z;
          p.pinching = ev.pinching;
        }
      } else if (ev.type === 'pulse_triggered') {
        this.executeOrbitalPulseVisualsAndDamage(false);
      } else if (ev.type === 'state_sync' && !this.isCoopHost) {
        this.wave = ev.wave;
        this.scrap = ev.scrap;
        this.score = ev.score;
        this.baseHp = ev.baseHp;
        this.kills = ev.kills;
        this.emitSnapshot();
      } else if (ev.type === 'error') {
        this.onBannerMessage(ev.message, 'warn');
      }
    };
  }

  private syncAllyBeacons(): void {
    const activeIds = new Set(
      this.coopPlayers
        .filter((p) => p.id !== this.network.playerId)
        .map((p) => p.id)
    );
    for (const [id, beacon] of this.allyBeacons.entries()) {
      if (!activeIds.has(id)) {
        beacon.removeFromParent();
        this.allyBeacons.delete(id);
      }
    }
    for (const player of this.coopPlayers) {
      if (player.id === this.network.playerId) continue;
      if (!this.allyBeacons.has(player.id)) {
        const beacon = createAllyBeaconGroup(player.color);
        this.allyBeaconsGroup.add(beacon);
        this.allyBeacons.set(player.id, beacon);
      }
    }
  }

  // XR global select handler: allows Quest 3 trigger / hand pinch on island surface to place defenses
  public onSelectStart(event: xb.SelectEvent): void {
    if (this.state !== 'playing') return;
    if (!event.intersection || !this.islandRig) return;
    const hitObj = event.intersection.object;
    if (this.spatialCard && xb.objectIsDescendantOf(hitObj, this.spatialCard)) {
      return;
    }
    if (this.spatialBestiaryCard && xb.objectIsDescendantOf(hitObj, this.spatialBestiaryCard)) {
      return;
    }
    if (!xb.objectIsDescendantOf(hitObj, this.islandRig.root)) return;
    _vecA.copy(event.intersection.point);
    this.arenaRoot.worldToLocal(_vecA);
    if (Math.hypot(_vecA.x, _vecA.z) <= ISLAND_RADIUS + 0.14) {
      this.tryPlaceTurret(this.selectedDefense, _vecA.x, _vecA.z);
    }
  }

  // Quest 3 Grip (Squeeze) grabs & moves the entire tabletop arena in passthrough MR
  public onSqueezeStart(event: xb.SelectEvent): void {
    if (this.state !== 'playing') return;
    const ctrl = event.source?.controller;
    if (!ctrl) return;
    this.arenaDragController = ctrl;
    this.arenaDragStartCtrl.copy(ctrl.position);
    this.arenaDragStartPos.copy(this.arenaRoot.position);
    this.pulseHaptics(0.25, 25);
  }

  public onSqueezing(event: xb.SelectEvent): void {
    if (this.state !== 'playing') return;
    const ctrl = event.source?.controller;
    if (!ctrl || ctrl !== this.arenaDragController) return;
    const dx = (ctrl.position.x - this.arenaDragStartCtrl.x) * 1.35;
    const dy = (ctrl.position.y - this.arenaDragStartCtrl.y) * 1.35;
    const dz = (ctrl.position.z - this.arenaDragStartCtrl.z) * 1.35;
    this.arenaRoot.position.set(
      this.arenaDragStartPos.x + dx,
      THREE.MathUtils.clamp(this.arenaDragStartPos.y + dy, 0.25, 1.55),
      this.arenaDragStartPos.z + dz
    );
  }

  public onSqueezeEnd(event: xb.SelectEvent): void {
    if (event.source?.controller !== this.arenaDragController) return;
    this.arenaDragController = null;
    this.positionSpatialCardNearArena();
  }

  public startNewGame(keepCoop = false): void {
    if (!keepCoop && this.network.roomCode) {
      this.network.leaveRoom();
      this.coopPlayers = [];
      this.isCoopHost = false;
      this.syncAllyBeacons();
    }
    this.resetBattlefieldState();
    this.placeStarterBastionTurret();
    this.state = 'playing';
    document.body.dataset.state = 'playing';
    this.pushCombatEvent('wave', 'info', 'Bastion Armed · Ready for Wave 1');
    if (xb.core.simulatorRunning) {
      this.frameOverviewCamera(false);
    }
    this.updateSpatialCardVisibility();
    this.emitSnapshot(true);
    this.onBannerMessage(
      'Bastion Armed · Place defenses or launch Wave 1 [Space]',
      'info'
    );
  }

  public setPaused(paused: boolean): void {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    this.state = paused ? 'paused' : 'playing';
    document.body.dataset.state = this.state;
    this.keysHeld.clear();
    this.isPointerDown = false;
    this.updateSpatialCardVisibility();
    this.emitSnapshot(true);
  }

  public returnToTitle(): void {
    this.state = 'title';
    document.body.dataset.state = 'title';
    this.resetBattlefieldState();
    this.placeStarterBastionTurret();
    this.updateSpatialCardVisibility();
    this.emitSnapshot(true);
  }

  private resetBattlefieldState(): void {
    for (const actor of this.turretActors.values()) {
      actor.removeFromParent();
    }
    this.turretActors.clear();

    for (const entry of this.enemyVisuals.values()) {
      entry.visuals.group.removeFromParent();
    }
    this.enemyVisuals.clear();

    for (const p of this.projectiles) p.active = false;
    for (const p of this.particles) p.active = false;

    this.wave = 0;
    this.waveActive = false;
    this.wavePlan = null;
    this.waveElapsed = 0;
    this.nextSpawnIdx = 0;
    this.scrap = this.network.roomCode ? 260 : STARTING_SCRAP;
    this.score = 0;
    this.kills = 0;
    this.killsByDomain = { land: 0, air: 0, sea: 0 };
    this.baseHp = STARTING_BASE_HP;
    this.maxBaseHp = STARTING_BASE_HP;
    this.pulseCharge = 50;
    this.selectedTurretId = null;
    this.turretUpgrades = createInitialUpgrades();
    this.combatLog = [];
    this.missionElapsedSec = 0;
    this.lastCitadelLogAt = -10;
  }

  private pushCombatEvent(
    category: CombatEventCategory,
    severity: CombatEventSeverity,
    message: string
  ): void {
    this.combatLog = appendCombatEvent(this.combatLog, {
      category,
      severity,
      message,
      wave: this.wave,
      timestampLabel: formatMissionClock(this.missionElapsedSec),
    });
  }

  private placeStarterBastionTurret(): void {
    this.spawnTurretActor({
      id: 'starter-pulse-1',
      type: 'pulse',
      x: 0.0,
      z: 0.44,
      rotationY: Math.PI,
      ownerId: this.network.playerId || 'local',
      ownerName: 'Bastion',
      ownerColor: this.localPlayerColor,
      cooldown: 0,
      level: 1,
    });
  }

  public selectDefense(type: DefenseType): void {
    this.selectedDefense = type;
    this.emitSnapshot(true);
  }

  public tryPlaceTurret(
    type: DefenseType,
    rawLocalX: number,
    rawLocalZ: number
  ): boolean {
    if (this.state !== 'playing') return false;
    const snapped = snapToIslandPoint(rawLocalX, rawLocalZ);
    const existingList = Array.from(this.turretActors.values()).map((a) => ({
      id: a.data.id,
      x: a.data.x,
      z: a.data.z,
    }));
    const check = isValidPlacement(snapped.x, snapped.z, existingList);
    if (!check.valid) {
      this.onBannerMessage(check.reason ?? 'Invalid placement', 'warn');
      return false;
    }
    if (!canAfford(this.scrap, type)) {
      this.onBannerMessage(
        `Need ${DEFENSE_BLUEPRINTS[type].cost} Scrap for ${DEFENSE_BLUEPRINTS[type].name}`,
        'warn'
      );
      return false;
    }

    this.scrap -= DEFENSE_BLUEPRINTS[type].cost;
    const turret: TurretData = {
      id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      x: snapped.x,
      z: snapped.z,
      rotationY: Math.atan2(snapped.x, snapped.z),
      ownerId: this.network.playerId || 'local',
      ownerName: 'You',
      ownerColor: this.localPlayerColor,
      cooldown: 0,
      level: 1,
    };

    this.spawnTurretActor(turret);
    this.audio.playPlace(type, this.arenaLocalToWorld(turret.x, 0.04, turret.z));
    this.pulseHaptics(0.42, 40);
    this.spawnParticles(
      turret.x,
      0.06,
      turret.z,
      10,
      DEFENSE_BLUEPRINTS[type].accentColor
    );

    if (this.network.roomCode) {
      this.network.send({
        type: 'turret_placed',
        turret: {
          id: turret.id,
          type: turret.type,
          x: turret.x,
          z: turret.z,
          rotationY: turret.rotationY,
          ownerId: turret.ownerId,
          ownerName: turret.ownerName,
          ownerColor: turret.ownerColor,
        },
        scrap: this.scrap,
      });
    }

    this.pushCombatEvent('turret', 'info', formatTurretPlacedMessage(type));
    this.emitSnapshot(true);
    return true;
  }

  private spawnTurretActor(data: TurretData): void {
    const visuals = createTurretModel(
      data.type,
      data.ownerColor,
      !this.isSoftwareGl
    );
    const actor = new TurretActor(
      data,
      visuals,
      (moved) => this.handleTurretMoved(moved),
      (sel) => {
        this.selectedTurretId = sel.data.id;
        this.selectDefense(sel.data.type);
      }
    );
    this.applyTurretVisualUpgrades(actor);
    this.turretsGroup.add(actor);
    this.turretActors.set(data.id, actor);
  }

  private handleTurretMoved(actor: TurretActor): void {
    const existingList = Array.from(this.turretActors.values()).map((a) => ({
      id: a.data.id,
      x: a.data.x,
      z: a.data.z,
    }));
    const check = isValidPlacement(
      actor.data.x,
      actor.data.z,
      existingList,
      actor.data.id
    );
    if (!check.valid) {
      // Nudge slightly outward along radial vector if overlapping
      const angle = Math.atan2(actor.data.z, actor.data.x) + 0.25;
      const r = Math.min(ISLAND_RADIUS - 0.12, Math.max(0.32, Math.hypot(actor.data.x, actor.data.z)));
      actor.data.x = Math.cos(angle) * r;
      actor.data.z = Math.sin(angle) * r;
      actor.position.set(actor.data.x, 0.012, actor.data.z);
    }
    this.audio.playPlace(
      actor.data.type,
      this.arenaLocalToWorld(actor.data.x, 0.04, actor.data.z)
    );
    if (this.network.roomCode) {
      this.network.send({
        type: 'turret_moved',
        id: actor.data.id,
        x: actor.data.x,
        z: actor.data.z,
        rotationY: actor.data.rotationY,
      });
    }
  }

  private removeTurretActor(id: string): void {
    const actor = this.turretActors.get(id);
    if (!actor) return;
    actor.removeFromParent();
    this.turretActors.delete(id);
    if (this.selectedTurretId === id) this.selectedTurretId = null;
  }

  public sellTurret(id: string): void {
    const actor = this.turretActors.get(id);
    if (!actor) return;
    const refund = calculateTurretRefund(actor.data.type);
    this.scrap += refund;
    const soldType = actor.data.type;
    this.spawnParticles(actor.data.x, 0.06, actor.data.z, 8, 0xfbbf24);
    this.removeTurretActor(id);
    this.pushCombatEvent('turret', 'warn', formatTurretSoldMessage(soldType, refund));
    if (this.network.roomCode) {
      this.network.send({
        type: 'turret_removed',
        id,
        scrap: this.scrap,
      });
    }
    this.emitSnapshot(true);
  }

  public upgradeTurretStat(type: DefenseType, stat: UpgradeStat): boolean {
    if (this.state !== 'playing') return false;
    const currentTier = this.turretUpgrades[type][stat];
    const cost = calculateUpgradeCost(type, stat, currentTier);
    const bp = DEFENSE_BLUEPRINTS[type];
    const meta = UPGRADE_STAT_META[stat];

    if (cost === null || currentTier >= MAX_UPGRADE_TIER) {
      this.onBannerMessage(`${bp.name} ${meta.label} already at MAX Tier`, 'info');
      return false;
    }
    if (this.scrap < cost) {
      this.onBannerMessage(
        `Need ${cost} Scrap to upgrade ${bp.name} ${meta.label}`,
        'warn'
      );
      return false;
    }

    this.scrap -= cost;
    const nextTier = currentTier + 1;
    this.turretUpgrades[type][stat] = nextTier;
    this.applyVisualUpgradesForType(type);

    let firstWorldPos: SpatialPosition | undefined;
    for (const actor of this.turretActors.values()) {
      if (actor.data.type !== type) continue;
      const wp = this.arenaLocalToWorld(actor.data.x, 0.08, actor.data.z);
      if (!firstWorldPos) firstWorldPos = wp;
      this.spawnParticles(actor.data.x, 0.09, actor.data.z, 10, 0xfbbf24);
    }
    this.audio.playUpgrade(type, nextTier, firstWorldPos);
    this.pulseHaptics(0.4, 35);
    const upgradeMsg = formatUpgradeEventMessage(
      type,
      stat,
      nextTier,
      this.turretUpgrades
    );
    this.pushCombatEvent(
      'upgrade',
      nextTier >= MAX_UPGRADE_TIER ? 'good' : 'info',
      upgradeMsg
    );
    this.onBannerMessage(
      `${bp.name} ${meta.label} upgraded to Mk.${nextTier}`,
      'good'
    );

    if (this.network.roomCode) {
      this.network.send({
        type: 'turret_upgraded',
        defenseType: type,
        stat,
        tier: nextTier,
        scrap: this.scrap,
      });
    }

    this.emitSnapshot(true);
    return true;
  }

  private applyVisualUpgradesForType(type: DefenseType): void {
    for (const actor of this.turretActors.values()) {
      if (actor.data.type === type) {
        this.applyTurretVisualUpgrades(actor);
      }
    }
  }

  private applyTurretVisualUpgrades(actor: TurretActor): void {
    const stats = computeEffectiveTurretStats(actor.data.type, this.turretUpgrades);
    actor.data.level = 1 + stats.totalTier;
    actor.visuals.rangeRing.scale.setScalar(stats.rangeScale);
    if (actor.visuals.auraDome) {
      actor.visuals.auraDome.scale.setScalar(stats.rangeScale);
    }
    actor.visuals.accentMat.emissiveIntensity = 0.55 + stats.totalTier * 0.14;
  }

  public startNextWave(): void {
    if (this.state !== 'playing' || this.waveActive) return;
    const nextWave = this.wave + 1;
    this.beginWaveInternal(nextWave, true);
  }

  private beginWaveInternal(waveNum: number, broadcastToSquad: boolean): void {
    this.wave = waveNum;
    this.waveActive = true;
    this.wavePlan = computeWavePlan(waveNum);
    this.waveElapsed = 0;
    this.nextSpawnIdx = 0;
    this.audio.playWaveStart();

    const domainLabel = this.wavePlan.domains
      .map((d) => d.toUpperCase())
      .join(' + ');
    this.pushCombatEvent(
      'wave',
      waveNum >= 6 && waveNum % 3 === 0
        ? 'critical'
        : waveNum >= 3
          ? 'warn'
          : 'info',
      formatWaveInboundMessage(waveNum, this.wavePlan.domains)
    );
    this.onBannerMessage(
      `WAVE ${waveNum} INBOUND · ${domainLabel}`,
      waveNum >= 3 ? 'warn' : 'info'
    );

    if (broadcastToSquad && this.network.roomCode) {
      this.network.send({ type: 'wave_started', wave: waveNum });
    }
    this.emitSnapshot(true);
  }

  public triggerOrbitalPulse(): boolean {
    if (this.state !== 'playing' || this.pulseCharge < PULSE_CHARGE_MAX) {
      return false;
    }
    this.executeOrbitalPulseVisualsAndDamage(true);
    return true;
  }

  private executeOrbitalPulseVisualsAndDamage(broadcast: boolean): void {
    this.pulseCharge = 0;
    this.pulseWaveTimer = 0.75;
    this.hitstopTimer = 0.055;
    this.trauma = Math.min(1, this.trauma + 0.55);
    this.audio.playOrbitalPulse();
    this.pulseHaptics(0.85, 95);
    if (this.pulseWaveMesh) {
      this.pulseWaveMesh.visible = true;
      this.pulseWaveMesh.scale.setScalar(1);
    }
    let targetsHit = 0;
    for (const [eid, entry] of this.enemyVisuals.entries()) {
      if (entry.data.dead) continue;
      targetsHit += 1;
      entry.data.slowTimer = 3.0;
      this.damageEnemy(eid, 65, false);
    }
    this.pushCombatEvent(
      'pulse',
      'critical',
      formatOrbitalPulseMessage(targetsHit)
    );
    if (broadcast && this.network.roomCode) {
      this.network.send({ type: 'pulse_triggered' });
    }
    this.onBannerMessage('ORBITAL AEGIS PULSE DETONATED!', 'good');
    this.emitSnapshot(true);
  }

  private pollXRControllers(dt: number): void {
    if (!xb.core.renderer?.xr?.isPresenting) return;
    const controllers = xb.core.input?.controllers;
    if (!controllers || controllers.length === 0) return;

    let arenaTransformed = false;
    for (const ctrl of controllers) {
      const gp = ctrl.gamepad;
      if (!gp) continue;
      const key = `${ctrl.inputSource?.handedness ?? 'ctrl'}-${ctrl.id}`;
      const prev = this.xrButtonPrev.get(key) ?? [];
      const curr = gp.buttons.map((b) => Boolean(b?.pressed));
      this.xrButtonPrev.set(key, curr);

      // Thumbstick: X rotates Bastion Island, Y adjusts tabletop elevation
      const stickX = gp.axes[2] ?? gp.axes[0] ?? 0;
      const stickY = gp.axes[3] ?? gp.axes[1] ?? 0;
      if (Math.abs(stickX) > 0.22) {
        this.arenaRoot.rotation.y += stickX * dt * 1.35;
        arenaTransformed = true;
      }
      if (Math.abs(stickY) > 0.25 && this.arenaDragController === null) {
        this.arenaRoot.position.y = THREE.MathUtils.clamp(
          this.arenaRoot.position.y - stickY * dt * 0.55,
          0.32,
          1.45
        );
        arenaTransformed = true;
      }

      if (this.state === 'playing') {
        // Quest 3 Touch Plus A / X button (index 4): cycle defense blueprint
        if (curr[4] && !prev[4]) {
          this.selectDefense(cycleDefenseType(this.selectedDefense, 1));
          this.pulseHaptics(0.25, 25);
        }
        // Quest 3 Touch Plus B / Y button (index 5): launch next wave or fire Orbital Pulse
        if (curr[5] && !prev[5]) {
          if (!this.waveActive) {
            this.startNextWave();
          } else {
            this.triggerOrbitalPulse();
          }
        }
      }
    }

    if (arenaTransformed) {
      this.positionSpatialCardNearArena();
    }
  }

  private pulseHaptics(intensity: number, durationMs: number): void {
    if (!xb.core.renderer?.xr?.isPresenting) return;
    const controllers = xb.core.input?.controllers ?? [];
    for (const ctrl of controllers) {
      const actuator = ctrl.gamepad?.hapticActuators?.[0];
      if (actuator?.pulse) {
        void actuator.pulse(intensity, durationMs).catch(() => {});
      }
    }
  }

  public update(): void {
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.clockPrev) / 1000);
    this.clockPrev = now;
    const dt = Math.min(rawDt, 0.05);

    this.pollXRControllers(dt);
    this.updateEnvironmentAnimations(dt);
    this.updateSpatialBestiaryAnimation(dt);
    this.updateCameraRig(dt);
    this.updateAudioListener();
    this.updatePlacementGhost();
    this.updateAllyBeacons(dt);

    if (this.state === 'playing') {
      this.missionElapsedSec += dt;
      // Visual hitstop freezes simulation step briefly while particles/shake tick
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.stepCombatSimulation(dt);
      }
      this.updateProjectiles(dt);
      this.updateParticles(dt);
      this.updatePulseWaveVisual(dt);

      if (this.network.roomCode && this.isCoopHost) {
        this.coopSyncAccum += dt;
        if (this.coopSyncAccum >= 0.45) {
          this.coopSyncAccum = 0;
          this.network.send({
            type: 'state_sync',
            wave: this.wave,
            scrap: this.scrap,
            score: this.score,
            baseHp: this.baseHp,
            kills: this.kills,
            waveActive: this.waveActive,
          });
        }
      }
    } else {
      this.updateParticles(dt);
    }

    if (now - this.lastHudNotify > 110) {
      this.emitSnapshot();
    }
  }

  private updateEnvironmentAnimations(dt: number): void {
    if (!this.islandRig) return;
    this.islandRig.coreCrystal.rotation.y += dt * 1.1;
    this.islandRig.coreCrystal.position.y =
      0.25 + Math.sin(performance.now() * 0.0025) * 0.015;
    this.islandRig.radarDish.rotation.y -= dt * 0.85;
    if (this.textures) {
      this.textures.oceanGridMap.offset.x += dt * 0.025;
      this.textures.oceanGridMap.offset.y += dt * 0.015;
    }
    const t = performance.now() * 0.002;
    for (const buoy of this.islandRig.buoys) {
      const phase = (buoy.userData.phase as number) || 0;
      buoy.position.y = -0.035 + Math.sin(t + phase) * 0.008;
      buoy.rotation.z = Math.sin(t * 0.8 + phase) * 0.08;
    }
  }

  private arenaLocalToWorld(
    localX: number,
    localY: number,
    localZ: number
  ): SpatialPosition {
    _audioPos.set(localX, localY, localZ);
    this.arenaRoot.localToWorld(_audioPos);
    return { x: _audioPos.x, y: _audioPos.y, z: _audioPos.z };
  }

  private updateAudioListener(): void {
    const cam = xb.core.camera;
    if (!cam) return;
    cam.getWorldPosition(_camPos);
    cam.getWorldQuaternion(_camQuat);
    _camRight.set(1, 0, 0).applyQuaternion(_camQuat);
    _camFwd.set(0, 0, -1).applyQuaternion(_camQuat);
    _camUp.set(0, 1, 0).applyQuaternion(_camQuat);
    this.audio.updateListener({
      position: { x: _camPos.x, y: _camPos.y, z: _camPos.z },
      right: { x: _camRight.x, y: _camRight.y, z: _camRight.z },
      forward: { x: _camFwd.x, y: _camFwd.y, z: _camFwd.z },
      up: { x: _camUp.x, y: _camUp.y, z: _camUp.z },
    });
  }

  private updateCameraRig(dt: number): void {
    if (xb.core.renderer.xr.isPresenting || xb.core.simulatorRunning) {
      return;
    }
    const cam = xb.core.camera;
    const dampAlpha = 1 - Math.exp(-5.5 * dt);

    if (this.state === 'title') {
      this.cameraOrbitAngle += dt * 0.24;
      const r = 2.45;
      const targetX = Math.sin(this.cameraOrbitAngle) * r;
      const targetZ = ISLAND_CENTER.z + Math.cos(this.cameraOrbitAngle) * r;
      _vecA.set(targetX, 2.02, targetZ);
      cam.position.lerp(_vecA, dampAlpha);
      // Look slightly left of island center so island sits cleanly right of Title lockup
      _vecB.set(ISLAND_CENTER.x - 0.35, ISLAND_CENTER.y + 0.08, ISLAND_CENTER.z);
      cam.lookAt(_vecB);
      return;
    }

    // Playing / Paused / Gameover: allow gentle A/D or ArrowLeft/ArrowRight orbit
    if (this.state === 'playing') {
      const rotInput =
        (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0) -
        (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0);
      this.cameraOrbitAngle += rotInput * dt * 1.4;
    } else {
      this.cameraOrbitAngle = THREE.MathUtils.lerp(this.cameraOrbitAngle, 0.0, dampAlpha);
    }

    const viewDist = 2.05;
    const clampedYaw =
      this.state === 'playing'
        ? THREE.MathUtils.clamp(this.cameraOrbitAngle, -1.2, 1.2)
        : 0;
    const tx = ISLAND_CENTER.x + Math.sin(clampedYaw) * viewDist;
    const tz = ISLAND_CENTER.z + Math.cos(clampedYaw) * viewDist;
    _vecA.set(tx, 2.28, tz);
    cam.position.lerp(_vecA, dampAlpha);

    // Camera trauma shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0.001) {
      const shake = this.trauma * this.trauma * 0.045;
      shakeX = (Math.random() - 0.5) * shake;
      shakeY = (Math.random() - 0.5) * shake;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }
    _vecB.set(
      ISLAND_CENTER.x + shakeX,
      ISLAND_CENTER.y + 0.06 + shakeY,
      ISLAND_CENTER.z
    );
    cam.lookAt(_vecB);
  }

  private updatePlacementGhost(): void {
    if (
      !this.placementGhost ||
      !this.placementGhostRing ||
      this.state !== 'playing' ||
      !this.hoverIslandLocal ||
      this.draggingTurretId
    ) {
      if (this.placementGhost) this.placementGhost.visible = false;
      return;
    }

    const snapped = snapToIslandPoint(
      this.hoverIslandLocal.x,
      this.hoverIslandLocal.z
    );
    const existingList = Array.from(this.turretActors.values()).map((a) => ({
      id: a.data.id,
      x: a.data.x,
      z: a.data.z,
    }));
    const valid =
      isValidPlacement(snapped.x, snapped.z, existingList).valid &&
      canAfford(this.scrap, this.selectedDefense);

    this.placementGhost.visible = true;
    this.placementGhost.position.set(snapped.x, 0.018, snapped.z);
    const effective = computeEffectiveTurretStats(
      this.selectedDefense,
      this.turretUpgrades
    );
    const ghostRangeRing = this.placementGhost.children[1];
    if (ghostRangeRing) {
      ghostRangeRing.scale.setScalar(effective.range / 0.78);
    }
    const mat = this.placementGhostRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(valid ? DEFENSE_BLUEPRINTS[this.selectedDefense].accentColor : 0xef4444);
  }

  private updateAllyBeacons(dt: number): void {
    const dampAlpha = 1 - Math.exp(-12 * dt);
    for (const player of this.coopPlayers) {
      if (player.id === this.network.playerId) continue;
      const beacon = this.allyBeacons.get(player.id);
      if (!beacon) continue;
      _vecA.set(player.cursorX, player.cursorY, player.cursorZ);
      beacon.position.lerp(_vecA, dampAlpha);
      beacon.rotation.y += dt * 2.4;
      const targetScale = player.pinching ? 1.35 : 1.0;
      beacon.scale.setScalar(
        THREE.MathUtils.lerp(beacon.scale.x, targetScale, dampAlpha)
      );
    }
  }

  private stepCombatSimulation(dt: number): void {
    // 1. Spawn scheduled wave enemies
    if (this.waveActive && this.wavePlan) {
      this.waveElapsed += dt;
      while (
        this.nextSpawnIdx < this.wavePlan.spawns.length &&
        this.waveElapsed >= this.wavePlan.spawns[this.nextSpawnIdx].delay
      ) {
        const entry = this.wavePlan.spawns[this.nextSpawnIdx];
        this.spawnEnemy(entry.enemyType, entry.laneIndex, this.wavePlan);
        this.nextSpawnIdx++;
      }

      // Check wave clear
      const allSpawned = this.nextSpawnIdx >= this.wavePlan.spawns.length;
      const aliveCount = this.enemyVisuals.size;
      if (allSpawned && aliveCount === 0) {
        this.waveActive = false;
        this.scrap += this.wavePlan.clearBonusScrap;
        this.score += this.wavePlan.clearBonusScore;
        this.pulseCharge = Math.min(PULSE_CHARGE_MAX, this.pulseCharge + 35);
        this.pushCombatEvent(
          'wave',
          'good',
          formatWaveClearedMessage(this.wave, this.wavePlan.domains)
        );
        this.onBannerMessage(
          `WAVE ${this.wave} CLEARED · +${this.wavePlan.clearBonusScrap} SCRAP`,
          'good'
        );
        this.emitSnapshot(true);
      }
    }

    // 2. Update Enemies (distinct Land / Air / Sea policies + telegraphed attacks)
    for (const [eid, entry] of this.enemyVisuals.entries()) {
      const e = entry.data;
      const vis = entry.visuals;

      if (e.dead) {
        e.koTimer -= dt;
        const frac = Math.max(0, e.koTimer / 0.35);
        vis.group.scale.setScalar(frac);
        vis.group.rotation.x += dt * 6;
        if (e.koTimer <= 0) {
          vis.group.removeFromParent();
          this.enemyVisuals.delete(eid);
        }
        continue;
      }

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        const flash = e.hitFlashTimer > 0 ? 0.9 : 0;
        vis.bodyMaterials[0].emissive.setHex(flash > 0 ? 0xffffff : 0x000000);
        vis.bodyMaterials[0].emissiveIntensity = flash;
      }

      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      const effectiveSpeed = e.speed * (e.slowTimer > 0 ? 0.55 : 1.0);

      const distToCore = Math.hypot(e.x, e.z);
      const isRangedSiege =
        e.type === 'walker' || e.type === 'ironclad' || e.type === 'bomber';
      const engageDist =
        e.domain === 'sea' ? 1.04 : isRangedSiege ? 0.56 : 0.24;

      if (distToCore > engageDist) {
        // Distinct domain movement policies:
        if (e.domain === 'air') {
          // Viper orbits/flanks inward along spiral; Bomber glides straight with prop spin
          e.orbitPhase += dt * (e.type === 'viper' ? 1.8 : 0.45);
          const radialDirX = -e.x / distToCore;
          const radialDirZ = -e.z / distToCore;
          const tangX = -radialDirZ;
          const tangZ = radialDirX;
          const strafe = e.type === 'viper' ? Math.sin(e.orbitPhase) * 0.55 : 0.12;
          e.x += (radialDirX + tangX * strafe) * effectiveSpeed * dt;
          e.z += (radialDirZ + tangZ * strafe) * effectiveSpeed * dt;
          e.y = ENEMY_ARCHETYPES[e.type].altitude + Math.sin(e.orbitPhase * 2) * 0.025;
        } else if (e.domain === 'sea') {
          // Sea ships weave along outer water ring then turn inward to beachhead
          e.orbitPhase += dt * 1.4;
          const radialDirX = -e.x / distToCore;
          const radialDirZ = -e.z / distToCore;
          const tangX = -radialDirZ;
          const tangZ = radialDirX;
          const weave = e.type === 'skiff' ? Math.cos(e.orbitPhase) * 0.7 : 0.25;
          e.x += (radialDirX * 0.75 + tangX * weave) * effectiveSpeed * dt;
          e.z += (radialDirZ * 0.75 + tangZ * weave) * effectiveSpeed * dt;
          e.y = -0.02 + Math.sin(e.orbitPhase * 2) * 0.005;
        } else {
          // Land units advance directly along causeway toward Citadel Core
          const radialDirX = -e.x / distToCore;
          const radialDirZ = -e.z / distToCore;
          e.x += radialDirX * effectiveSpeed * dt;
          e.z += radialDirZ * effectiveSpeed * dt;
          e.y = 0.014;
        }

        vis.group.position.set(e.x, e.y, e.z);
        vis.group.lookAt(
          ISLAND_CENTER.x,
          ISLAND_CENTER.y + e.y,
          ISLAND_CENTER.z
        );
      } else {
        // Enemy reached strike range -> Windup Telegraph -> Strike Citadel
        if (e.telegraphTimer <= 0 && e.attackTimer <= 0) {
          e.telegraphTimer = 0.55;
        }
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          vis.telegraphRing.visible = true;
          const pulse = 1 + Math.sin(performance.now() * 0.03) * 0.22;
          vis.telegraphRing.scale.setScalar(pulse);
          if (e.telegraphTimer <= 0) {
            vis.telegraphRing.visible = false;
            this.fireEnemyAttack(e);
            e.attackTimer = isRangedSiege ? 2.4 : 1.4;
          }
        } else {
          e.attackTimer = Math.max(0, e.attackTimer - dt);
        }
      }

      if (vis.rotorOrProp) {
        vis.rotorOrProp.rotation.z += dt * 16;
      }

      // Face HP bar toward camera
      const hpRatio = Math.max(0.02, e.hp / e.maxHp);
      vis.hpBarFill.scale.x = hpRatio;
      vis.hpBarFill.position.x = -(1 - hpRatio) * 0.045;
    }

    // 3. Update Turrets (Target selection + Domain check + Rotation + Fire)
    for (const actor of this.turretActors.values()) {
      const t = actor.data;
      const bp = DEFENSE_BLUEPRINTS[t.type];
      const stats = computeEffectiveTurretStats(t.type, this.turretUpgrades);
      t.cooldown = Math.max(0, t.cooldown - dt);

      // Aegis Pylon rotates crystal continuously and slows enemies in range
      if (t.type === 'aegis') {
        actor.visuals.barrels.rotation.y += dt * (1.8 + stats.fireRateTier * 0.4);
        if (actor.visuals.auraDome) {
          actor.visuals.auraDome.rotation.y -= dt * 0.6;
        }
        if (t.cooldown <= 0) {
          let hitAny = false;
          for (const [eid, entry] of this.enemyVisuals.entries()) {
            const e = entry.data;
            if (e.dead) continue;
            const d = Math.hypot(e.x - t.x, e.z - t.z);
            if (d <= stats.range) {
              e.slowTimer = 1.6;
              this.damageEnemy(eid, stats.damage, false);
              hitAny = true;
            }
          }
          if (hitAny) {
            t.cooldown = 1 / stats.fireRate;
            this.audio.playTurretFire(
              'aegis',
              this.arenaLocalToWorld(t.x, 0.14, t.z)
            );
            this.spawnParticles(t.x, 0.14, t.z, 5, bp.accentColor);
          }
        }
        continue;
      }

      // Find closest valid enemy in range matching turret's targetDomains
      let bestTarget: EnemyData | null = null;
      let bestDist = Infinity;
      for (const entry of this.enemyVisuals.values()) {
        const e = entry.data;
        if (e.dead) continue;
        if (!canTargetDomain(t.type, e.domain)) continue;
        const d = Math.hypot(e.x - t.x, e.z - t.z);
        if (d <= stats.range && d < bestDist) {
          bestDist = d;
          bestTarget = e;
        }
      }

      if (bestTarget) {
        const desiredYaw = Math.atan2(bestTarget.x - t.x, bestTarget.z - t.z);
        actor.visuals.head.rotation.y = desiredYaw;
        t.rotationY = desiredYaw;

        if (t.cooldown <= 0) {
          t.cooldown = 1 / stats.fireRate;
          this.fireTurretProjectile(t, bestTarget);
        }
      }
    }
  }

  private spawnEnemy(
    type: EnemyType,
    laneIndex: number,
    plan: WavePlan
  ): void {
    const arch = ENEMY_ARCHETYPES[type];
    const angle = (laneIndex * Math.PI) / 3 + (Math.random() - 0.5) * 0.25;
    const spawnR =
      arch.domain === 'sea'
        ? SEA_OUTER_RADIUS - 0.14
        : arch.domain === 'air'
          ? SEA_OUTER_RADIUS + 0.15
          : ISLAND_RADIUS + 0.02;

    const x = Math.sin(angle) * spawnR;
    const z = Math.cos(angle) * spawnR;
    const maxHp = Math.round(arch.baseHp * plan.hpMultiplier);

    const data: EnemyData = {
      id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      domain: arch.domain,
      x,
      y: arch.altitude,
      z,
      vx: 0,
      vz: 0,
      hp: maxHp,
      maxHp,
      speed: arch.baseSpeed * plan.speedMultiplier,
      laneAngle: angle,
      orbitPhase: laneIndex * 1.3,
      slowTimer: 0,
      hitFlashTimer: 0,
      telegraphTimer: 0,
      attackTimer: 0.4,
      dead: false,
      koTimer: 0.35,
      rewardScrap: arch.rewardScrap,
      rewardScore: arch.rewardScore,
      baseDamage: arch.baseDamage,
    };

    const visuals = createEnemyModel(type, !this.isSoftwareGl);
    visuals.group.position.set(x, arch.altitude, z);
    this.enemiesGroup.add(visuals.group);
    this.enemyVisuals.set(data.id, { data, visuals });
    this.audio.playUnitEntry(
      type,
      this.arenaLocalToWorld(x, arch.altitude, z)
    );
  }

  private fireTurretProjectile(turret: TurretData, target: EnemyData): void {
    const bp = DEFENSE_BLUEPRINTS[turret.type];
    const stats = computeEffectiveTurretStats(turret.type, this.turretUpgrades);
    const p = this.projectiles[this.nextProjectileIdx];
    this.nextProjectileIdx = (this.nextProjectileIdx + 1) % MAX_PROJECTILES;

    const startY = turret.type === 'mortar' ? 0.12 : 0.085;
    const dx = target.x - turret.x;
    const dy = target.y + 0.04 - startY;
    const dz = target.z - turret.z;
    const dist = Math.max(0.05, Math.hypot(dx, dy, dz));
    const speed =
      turret.type === 'mortar' ? 1.45 : turret.type === 'skylance' ? 3.2 : 2.8;
    const flightTime = dist / speed;

    p.active = true;
    p.x = turret.x;
    p.y = startY;
    p.z = turret.z;
    p.gravity = turret.type === 'mortar' ? 3.2 : 0;
    p.vx = dx / flightTime;
    p.vz = dz / flightTime;
    p.vy =
      turret.type === 'mortar'
        ? dy / flightTime + 0.5 * p.gravity * flightTime
        : dy / flightTime;
    p.life = flightTime + 0.25;
    p.damage = stats.damage;
    p.splashRadius = stats.splashRadius;
    p.color = bp.accentColor;
    p.fromEnemy = false;
    p.targetEnemyId = target.id;

    this.audio.playTurretFire(
      turret.type,
      this.arenaLocalToWorld(turret.x, startY, turret.z)
    );
  }

  private fireEnemyAttack(enemy: EnemyData): void {
    const p = this.projectiles[this.nextProjectileIdx];
    this.nextProjectileIdx = (this.nextProjectileIdx + 1) % MAX_PROJECTILES;

    const dx = -enemy.x;
    const dy = 0.18 - enemy.y;
    const dz = -enemy.z;
    const flightTime = 0.42;

    p.active = true;
    p.x = enemy.x;
    p.y = enemy.y + 0.04;
    p.z = enemy.z;
    p.gravity = 1.4;
    p.vx = dx / flightTime;
    p.vz = dz / flightTime;
    p.vy = dy / flightTime + 0.5 * p.gravity * flightTime;
    p.life = flightTime + 0.05;
    p.damage = enemy.baseDamage;
    p.splashRadius = 0;
    p.color = 0xef4444;
    p.fromEnemy = true;
    p.targetEnemyId = null;
  }

  private updateProjectiles(dt: number): void {
    if (!this.projectileMesh) return;
    let dirty = false;

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = this.projectiles[i];
      if (!p.active) {
        _mat4.makeScale(0, 0, 0);
        this.projectileMesh.setMatrixAt(i, _mat4);
        continue;
      }
      dirty = true;
      p.life -= dt;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.fromEnemy) {
        if (Math.hypot(p.x, p.z) <= 0.18 || p.life <= 0) {
          p.active = false;
          this.applyBaseDamage(p.damage);
        }
      } else {
        let hit = false;
        for (const [eid, entry] of this.enemyVisuals.entries()) {
          const e = entry.data;
          if (e.dead) continue;
          const hitR = ENEMY_ARCHETYPES[e.type].hitRadius + 0.035;
          if (Math.hypot(p.x - e.x, p.y - (e.y + 0.03), p.z - e.z) <= hitR) {
            hit = true;
            if (p.splashRadius > 0) {
              this.applySplashDamage(p.x, p.z, p.splashRadius, p.damage);
              this.audio.playExplosion(true, this.arenaLocalToWorld(p.x, p.y, p.z));
              this.trauma = Math.min(1, this.trauma + 0.22);
            } else {
              this.damageEnemy(eid, p.damage, true);
            }
            this.spawnParticles(p.x, p.y, p.z, p.splashRadius > 0 ? 14 : 5, p.color);
            break;
          }
        }
        if (hit || p.life <= 0 || p.y < -0.05) {
          if (!hit && p.splashRadius > 0 && p.y <= 0.02) {
            this.applySplashDamage(p.x, p.z, p.splashRadius, p.damage);
            this.spawnParticles(p.x, 0.02, p.z, 12, p.color);
            this.audio.playExplosion(true, this.arenaLocalToWorld(p.x, 0.02, p.z));
          }
          p.active = false;
        }
      }

      if (p.active) {
        _vecA.set(p.x, p.y, p.z);
        _quat.identity();
        const s = p.splashRadius > 0 ? 1.5 : 0.9;
        _scaleVec.set(s, s, s);
        _mat4.compose(_vecA, _quat, _scaleVec);
        this.projectileMesh.setMatrixAt(i, _mat4);
        this.projectileMesh.setColorAt(i, _color.setHex(p.color));
      } else {
        _mat4.makeScale(0, 0, 0);
        this.projectileMesh.setMatrixAt(i, _mat4);
      }
    }

    if (dirty) {
      this.projectileMesh.instanceMatrix.needsUpdate = true;
      if (this.projectileMesh.instanceColor) {
        this.projectileMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private applySplashDamage(
    cx: number,
    cz: number,
    radius: number,
    damage: number
  ): void {
    for (const [eid, entry] of this.enemyVisuals.entries()) {
      const e = entry.data;
      if (e.dead || e.domain === 'air') continue;
      if (Math.hypot(e.x - cx, e.z - cz) <= radius) {
        this.damageEnemy(eid, damage, false);
      }
    }
  }

  private damageEnemy(
    enemyId: string,
    amount: number,
    withLightFeedback: boolean
  ): void {
    const entry = this.enemyVisuals.get(enemyId);
    if (!entry || entry.data.dead) return;
    const e = entry.data;
    e.hp -= amount;
    e.hitFlashTimer = 0.06;

    if (e.hp <= 0) {
      e.hp = 0;
      e.dead = true;
      e.koTimer = 0.35;
      const reward = calculateKillReward(e.type, this.wave);
      this.scrap += reward.scrap;
      this.score += reward.score;
      this.kills += 1;
      this.killsByDomain[e.domain] += 1;
      this.pulseCharge = Math.min(PULSE_CHARGE_MAX, this.pulseCharge + 6);

      const heavy =
        e.type === 'walker' || e.type === 'bomber' || e.type === 'ironclad';
      if (heavy) {
        this.hitstopTimer = 0.04;
        this.trauma = Math.min(1, this.trauma + 0.35);
      }
      this.audio.playExplosion(
        heavy,
        this.arenaLocalToWorld(e.x, e.y + 0.04, e.z)
      );
      this.spawnParticles(
        e.x,
        e.y + 0.04,
        e.z,
        heavy ? 20 : 10,
        ENEMY_ARCHETYPES[e.type].accentHex
      );
      this.emitSnapshot();
    } else if (withLightFeedback) {
      this.spawnParticles(e.x, e.y + 0.04, e.z, 3, 0xffffff);
    }
  }

  private applyBaseDamage(amount: number): void {
    if (this.state !== 'playing') return;
    this.baseHp = Math.max(0, this.baseHp - amount);
    this.trauma = Math.min(1, this.trauma + 0.32);
    this.audio.playBaseAlert();
    this.pulseHaptics(0.65, 65);
    this.spawnParticles(0, 0.22, 0, 12, 0xef4444);

    if (this.baseHp <= 0) {
      this.pushCombatEvent(
        'citadel',
        'critical',
        formatCitadelHitMessage(0, this.maxBaseHp)
      );
      this.state = 'gameover';
      document.body.dataset.state = 'gameover';
      this.waveActive = false;
      this.updateSpatialCardVisibility();
      const snap = this.buildSnapshot();
      this.onSnapshotChange(snap);
      this.onGameOverCallback(snap);
    } else {
      const lowIntegrity = this.baseHp <= this.maxBaseHp * 0.3;
      if (this.missionElapsedSec - this.lastCitadelLogAt >= 3.0 || lowIntegrity) {
        this.lastCitadelLogAt = this.missionElapsedSec;
        this.pushCombatEvent(
          'citadel',
          lowIntegrity ? 'critical' : 'warn',
          formatCitadelHitMessage(this.baseHp, this.maxBaseHp)
        );
      }
      this.emitSnapshot();
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number
  ): void {
    for (let k = 0; k < count; k++) {
      const pt = this.particles[this.nextParticleIdx];
      this.nextParticleIdx = (this.nextParticleIdx + 1) % MAX_PARTICLES;
      pt.active = true;
      pt.x = x;
      pt.y = y;
      pt.z = z;
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.25 + Math.random() * 0.65;
      pt.vx = Math.cos(ang) * spd;
      pt.vy = 0.3 + Math.random() * 0.7;
      pt.vz = Math.sin(ang) * spd;
      pt.maxLife = 0.28 + Math.random() * 0.25;
      pt.life = pt.maxLife;
      pt.size = 0.7 + Math.random() * 0.8;
      pt.color = colorHex;
    }
  }

  private updateParticles(dt: number): void {
    if (!this.particleMesh) return;
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      dirty = true;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      pt.vy -= 2.2 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      const s = pt.size * (pt.life / pt.maxLife);
      _vecA.set(pt.x, pt.y, pt.z);
      _quat.identity();
      _scaleVec.set(s, s, s);
      _mat4.compose(_vecA, _quat, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(pt.color));
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updatePulseWaveVisual(dt: number): void {
    if (!this.pulseWaveMesh || this.pulseWaveTimer <= 0) return;
    this.pulseWaveTimer = Math.max(0, this.pulseWaveTimer - dt);
    const progress = 1 - this.pulseWaveTimer / 0.75;
    this.pulseWaveMesh.scale.setScalar(1 + progress * 7.5);
    const mat = this.pulseWaveMesh.material as THREE.MeshBasicMaterial;
    mat.opacity = (1 - progress) * 0.85;
    if (this.pulseWaveTimer <= 0) {
      this.pulseWaveMesh.visible = false;
    }
  }

  public buildSnapshot(): GameSnapshot {
    const activeDomains = this.wavePlan?.domains ?? ['land'];
    return {
      state: this.state,
      wave: this.wave,
      waveActive: this.waveActive,
      enemiesRemaining: this.enemyVisuals.size,
      scrap: Math.round(this.scrap),
      score: Math.round(this.score),
      kills: this.kills,
      killsByDomain: { ...this.killsByDomain },
      baseHp: Math.round(this.baseHp),
      maxBaseHp: this.maxBaseHp,
      pulseCharge: Math.round(this.pulseCharge),
      selectedDefense: this.selectedDefense,
      muted: this.audio.muted,
      xrActive: Boolean(xb.core.renderer?.xr?.isPresenting),
      simulatorActive: Boolean(xb.core.simulatorRunning),
      coopRoomCode: this.network.roomCode,
      coopPlayers: [...this.coopPlayers],
      isCoopHost: this.isCoopHost,
      turretCount: this.turretActors.size,
      activeDomains,
      turretUpgrades: cloneUpgrades(this.turretUpgrades),
      combatLog: [...this.combatLog],
      activeEnvironmentId: this.activeEnvironmentId,
    };
  }

  private emitSnapshot(force = false): void {
    if (force) this.lastHudNotify = performance.now();
    else this.lastHudNotify = performance.now();

    const snap = this.buildSnapshot();
    this.onSnapshotChange(snap);

    if (this.spatialWaveText && this.spatialStatusText && this.spatialWaveBtn) {
      this.spatialWaveText.text = snap.waveActive
        ? `WAVE ${snap.wave} · ${snap.enemiesRemaining} HOSTILES`
        : `WAVE ${snap.wave} · READY`;
      this.spatialStatusText.text = `Scrap: ${snap.scrap} · Base: ${snap.baseHp}% · Score: ${snap.score}`;
      this.spatialWaveBtn.disabled = snap.waveActive;
      this.spatialWaveBtn.label = snap.waveActive ? 'Wave Active' : `Launch Wave ${snap.wave + 1}`;
      for (const type of DEFENSE_ORDER) {
        const btn = this.spatialDefenseBtns.get(type);
        if (!btn) continue;
        const selected = snap.selectedDefense === type;
        btn.style.backgroundColor = selected ? '#164e63' : '#102238';
        btn.style.borderColor = selected ? '#38bdf8' : '#334155';
        btn.style.borderWidth = selected ? 1.5 : 1;
      }
      const selStats = computeEffectiveTurretStats(
        snap.selectedDefense,
        snap.turretUpgrades
      );
      if (this.spatialUpgradeText) {
        this.spatialUpgradeText.text = `${DEFENSE_BLUEPRINTS[snap.selectedDefense].name.toUpperCase()} · MK ${selStats.totalTier}`;
      }
      for (const stat of UPGRADE_STATS) {
        const uBtn = this.spatialUpgradeBtns.get(stat);
        if (!uBtn) continue;
        const tier = snap.turretUpgrades[snap.selectedDefense][stat];
        const cost = calculateUpgradeCost(snap.selectedDefense, stat, tier);
        uBtn.label =
          cost === null
            ? `${UPGRADE_STAT_META[stat].shortLabel} MAX`
            : `+${UPGRADE_STAT_META[stat].shortLabel} ${cost}`;
        uBtn.disabled = cost === null || snap.scrap < cost;
      }
      if (this.spatialSellBtn) {
        this.spatialSellBtn.disabled = !this.selectedTurretId;
      }
      if (this.spatialEnvBtn) {
        this.spatialEnvBtn.label = `AR Env: ${resolveAREnvironment(snap.activeEnvironmentId).shortLabel}`;
      }
    }
  }

  public toggleMute(): boolean {
    const next = !this.audio.muted;
    this.audio.setMuted(next);
    this.emitSnapshot(true);
    return next;
  }

  public dispose(): void {
    if (this.softwareLoopTimer !== null) {
      clearTimeout(this.softwareLoopTimer);
    }
    if (this.simulatorEnvListener) {
      window.removeEventListener(
        'setSimulatorEnvironment',
        this.simulatorEnvListener
      );
    }
    this.disposeSpatialBestiaryModel();
    this.textures?.dispose();
    this.network.leaveRoom();
  }
}
