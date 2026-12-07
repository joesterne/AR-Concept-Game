export type AREnvironmentId =
  | 'holo-deck'
  | 'living-room'
  | 'office'
  | 'daytime-loft'
  | 'evening-loft'
  | 'sunlit-archipelago';

export interface AREnvironmentLighting {
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyColorHex: number;
  keyIntensity: number;
  rimColorHex: number;
  rimIntensity: number;
}

export interface AREnvironmentAtmosphere {
  backgroundHex: number;
  fogHex: number;
  fogDensity: number;
  oceanTintHex: number;
  oceanEmissiveHex: number;
  oceanEmissiveIntensity: number;
  stageRingHex: number;
  stageGridVisible: boolean;
  exposure: number;
}

export interface AREnvironmentPreset {
  id: AREnvironmentId;
  name: string;
  shortLabel: string;
  category: 'tactical' | 'room';
  badge: string;
  description: string;
  swatchHex: string;
  hasPhysicalRoom: boolean;
  sceneGlb?: string;
  planesJson?: string;
  navMeshGlb?: string;
  nightSceneGlb?: string;
  roomPosition?: readonly [number, number, number];
  lighting: AREnvironmentLighting;
  atmosphere: AREnvironmentAtmosphere;
}

export interface SimulatorManifestEntry {
  name: string;
  manifestPath: string;
}

export const DEFAULT_XR_BLOCKS_ASSETS_BASE =
  'https://cdn.jsdelivr.net/gh/xrblocks/assets@5582bd1b2d1a4e19f7ee7093b63a5ee328e974ac/';

export const DEFAULT_AR_ENVIRONMENT_ID: AREnvironmentId = 'holo-deck';

export const DEFAULT_AR_ENVIRONMENTS: readonly AREnvironmentPreset[] = [
  {
    id: 'holo-deck',
    name: 'Holo-Deck Ops',
    shortLabel: 'HOLO-DECK',
    category: 'tactical',
    badge: 'TACTICAL',
    description: 'Deep-navy orbital command grid with crisp cyan perimeter lighting.',
    swatchHex: '#38bdf8',
    hasPhysicalRoom: false,
    lighting: {
      hemiSkyHex: 0x93c5fd,
      hemiGroundHex: 0x1e293b,
      hemiIntensity: 1.35,
      keyColorHex: 0xfff1d6,
      keyIntensity: 2.2,
      rimColorHex: 0x38bdf8,
      rimIntensity: 0.9,
    },
    atmosphere: {
      backgroundHex: 0x06111e,
      fogHex: 0x06111e,
      fogDensity: 0.085,
      oceanTintHex: 0xffffff,
      oceanEmissiveHex: 0x0369a1,
      oceanEmissiveIntensity: 0.14,
      stageRingHex: 0x38bdf8,
      stageGridVisible: true,
      exposure: 1.12,
    },
  },
  {
    id: 'living-room',
    name: 'Living Room',
    shortLabel: 'LIVING RM',
    category: 'room',
    badge: 'AR ROOM',
    description: 'Warm sunlit residential lounge anchored for coffee-table defense.',
    swatchHex: '#f59e0b',
    hasPhysicalRoom: true,
    sceneGlb: 'simulator/scenes/XREmulatorsceneV5_livingRoom.glb',
    planesJson: 'simulator/scenes/XREmulatorsceneV5_livingRoom_planes.json',
    navMeshGlb: 'simulator/scenes/XREmulatorsceneV5_livingRoom_navmesh.glb',
    roomPosition: [-1.6, 0.3, 0],
    lighting: {
      hemiSkyHex: 0xfef3c7,
      hemiGroundHex: 0x453226,
      hemiIntensity: 1.5,
      keyColorHex: 0xffedd5,
      keyIntensity: 2.35,
      rimColorHex: 0xf59e0b,
      rimIntensity: 0.72,
    },
    atmosphere: {
      backgroundHex: 0x1b1612,
      fogHex: 0x1b1612,
      fogDensity: 0.072,
      oceanTintHex: 0xdbeafe,
      oceanEmissiveHex: 0x0c4a6e,
      oceanEmissiveIntensity: 0.1,
      stageRingHex: 0xf59e0b,
      stageGridVisible: false,
      exposure: 1.16,
    },
  },
  {
    id: 'office',
    name: 'Command Office',
    shortLabel: 'OFFICE',
    category: 'room',
    badge: 'AR ROOM',
    description: 'Bright studio workspace calibrated for desk-scale tactical play.',
    swatchHex: '#60a5fa',
    hasPhysicalRoom: true,
    sceneGlb: 'simulator/scenes/XREmulatorsceneV5_office.glb',
    planesJson: 'simulator/scenes/XREmulatorsceneV5_office_planes.json',
    navMeshGlb: 'simulator/scenes/XREmulatorsceneV5_office_navmesh.glb',
    roomPosition: [3, 0.3, -2],
    lighting: {
      hemiSkyHex: 0xe2e8f0,
      hemiGroundHex: 0x334155,
      hemiIntensity: 1.55,
      keyColorHex: 0xf8fafc,
      keyIntensity: 2.25,
      rimColorHex: 0x60a5fa,
      rimIntensity: 0.85,
    },
    atmosphere: {
      backgroundHex: 0x131d29,
      fogHex: 0x131d29,
      fogDensity: 0.068,
      oceanTintHex: 0xe0f2fe,
      oceanEmissiveHex: 0x075985,
      oceanEmissiveIntensity: 0.12,
      stageRingHex: 0x60a5fa,
      stageGridVisible: false,
      exposure: 1.15,
    },
  },
  {
    id: 'daytime-loft',
    name: 'Daytime Loft',
    shortLabel: 'DAY LOFT',
    category: 'room',
    badge: 'AR ROOM',
    description: 'High-ceiling studio loft with crisp daylight & day/night crossfade.',
    swatchHex: '#34d399',
    hasPhysicalRoom: true,
    sceneGlb: 'simulator/scenes/XREmulatorsceneV5.glb',
    planesJson: 'simulator/scenes/XREmulatorsceneV5_planes.json',
    navMeshGlb: 'simulator/scenes/XREmulatorsceneV5_navmesh.glb',
    nightSceneGlb: 'simulator/scenes/XREmulatorscene_Dark.glb',
    roomPosition: [-1.6, 0.3, 0],
    lighting: {
      hemiSkyHex: 0xe0f2fe,
      hemiGroundHex: 0x3f4e5f,
      hemiIntensity: 1.65,
      keyColorHex: 0xfffbeb,
      keyIntensity: 2.45,
      rimColorHex: 0x34d399,
      rimIntensity: 0.68,
    },
    atmosphere: {
      backgroundHex: 0x182a3b,
      fogHex: 0x182a3b,
      fogDensity: 0.062,
      oceanTintHex: 0xecfeff,
      oceanEmissiveHex: 0x0284c7,
      oceanEmissiveIntensity: 0.14,
      stageRingHex: 0x34d399,
      stageGridVisible: false,
      exposure: 1.2,
    },
  },
  {
    id: 'evening-loft',
    name: 'Evening Loft',
    shortLabel: 'NIGHT LOFT',
    category: 'room',
    badge: 'AR ROOM',
    description: 'Low-light loft interior where glowing turret beams pop in twilight.',
    swatchHex: '#a78bfa',
    hasPhysicalRoom: true,
    sceneGlb: 'simulator/scenes/XREmulatorscene_Dark.glb',
    planesJson: 'simulator/scenes/XREmulatorsceneV5_planes.json',
    navMeshGlb: 'simulator/scenes/XREmulatorsceneV5_navmesh.glb',
    roomPosition: [-1.6, 0.3, 0],
    lighting: {
      hemiSkyHex: 0x818cf8,
      hemiGroundHex: 0x0f172a,
      hemiIntensity: 1.15,
      keyColorHex: 0xc7d2fe,
      keyIntensity: 1.85,
      rimColorHex: 0xa78bfa,
      rimIntensity: 1.25,
    },
    atmosphere: {
      backgroundHex: 0x090b1a,
      fogHex: 0x090b1a,
      fogDensity: 0.092,
      oceanTintHex: 0xc4b5fd,
      oceanEmissiveHex: 0x312e81,
      oceanEmissiveIntensity: 0.22,
      stageRingHex: 0xa78bfa,
      stageGridVisible: false,
      exposure: 1.08,
    },
  },
  {
    id: 'sunlit-archipelago',
    name: 'Sunlit Horizon',
    shortLabel: 'SUNLIT SEA',
    category: 'tactical',
    badge: 'TACTICAL',
    description: 'Golden-hour maritime vista with bright turquoise waves and solar rim.',
    swatchHex: '#fb923c',
    hasPhysicalRoom: false,
    lighting: {
      hemiSkyHex: 0xfde68a,
      hemiGroundHex: 0x0c4a6e,
      hemiIntensity: 1.6,
      keyColorHex: 0xfef08a,
      keyIntensity: 2.5,
      rimColorHex: 0xfb923c,
      rimIntensity: 1.05,
    },
    atmosphere: {
      backgroundHex: 0x1e4c6e,
      fogHex: 0x2a6187,
      fogDensity: 0.048,
      oceanTintHex: 0x67e8f9,
      oceanEmissiveHex: 0x0284c7,
      oceanEmissiveIntensity: 0.24,
      stageRingHex: 0xfb923c,
      stageGridVisible: true,
      exposure: 1.24,
    },
  },
];

export function resolveAREnvironment(id?: string | null): AREnvironmentPreset {
  if (id) {
    const normalized = id.trim().toLowerCase();
    const match = DEFAULT_AR_ENVIRONMENTS.find((env) => env.id === normalized);
    if (match) return match;
  }
  return DEFAULT_AR_ENVIRONMENTS[0];
}

export function getAREnvironmentIndex(id?: string | null): number {
  const resolved = resolveAREnvironment(id);
  const idx = DEFAULT_AR_ENVIRONMENTS.findIndex((env) => env.id === resolved.id);
  return idx >= 0 ? idx : 0;
}

export function cycleAREnvironment(
  currentId: AREnvironmentId,
  delta: number = 1
): AREnvironmentPreset {
  const idx = getAREnvironmentIndex(currentId);
  const count = DEFAULT_AR_ENVIRONMENTS.length;
  const nextIdx = (((idx + delta) % count) + count) % count;
  return DEFAULT_AR_ENVIRONMENTS[nextIdx];
}

export function buildSimulatorManifestObject(
  preset: AREnvironmentPreset,
  assetsBaseUrl: string = DEFAULT_XR_BLOCKS_ASSETS_BASE
): Record<string, unknown> {
  const base = assetsBaseUrl.endsWith('/') ? assetsBaseUrl : `${assetsBaseUrl}/`;
  const manifest: Record<string, unknown> = {
    name: preset.name,
    objects: [],
  };
  if (preset.sceneGlb) manifest.scenePath = `${base}${preset.sceneGlb}`;
  if (preset.planesJson) manifest.scenePlanesPath = `${base}${preset.planesJson}`;
  if (preset.navMeshGlb) manifest.navMeshPath = `${base}${preset.navMeshGlb}`;
  if (preset.roomPosition) manifest.position = [...preset.roomPosition];
  if (preset.nightSceneGlb) {
    manifest.lighting = {
      kind: 'dayNight',
      nightScenePath: `${base}${preset.nightSceneGlb}`,
      pairing: 'bake-crossfade-v1',
    };
  }
  return manifest;
}

export function buildSimulatorManifestDataUrl(
  preset: AREnvironmentPreset,
  assetsBaseUrl: string = DEFAULT_XR_BLOCKS_ASSETS_BASE
): string {
  const manifest = buildSimulatorManifestObject(preset, assetsBaseUrl);
  return `data:application/json,${encodeURIComponent(JSON.stringify(manifest))}`;
}

export function buildSimulatorEnvironments(
  assetsBaseUrl: string = DEFAULT_XR_BLOCKS_ASSETS_BASE
): SimulatorManifestEntry[] {
  return DEFAULT_AR_ENVIRONMENTS.map((preset) => ({
    name: preset.name,
    manifestPath: buildSimulatorManifestDataUrl(preset, assetsBaseUrl),
  }));
}
