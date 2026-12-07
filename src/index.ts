import * as xb from 'xrblocks';
import {
  buildSimulatorEnvironments,
  getAREnvironmentIndex,
  resolveAREnvironment,
} from './game/arEnvironments';
import { BastionScene } from './game/BastionScene';
import { GameShell } from './ui/GameShell';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function getInitialEnvironmentId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramEnv = params.get('env');
    if (paramEnv) return paramEnv;
    return localStorage.getItem('aegis_ar_env');
  } catch {
    return null;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const rootEl = document.getElementById('root')!;
  const isSoft = detectSoftwareWebGL();
  const initialEnv = resolveAREnvironment(getInitialEnvironmentId());

  const options = new xb.Options();
  options.antialias = !isSoft;
  options.referenceSpaceType = 'local-floor';
  options.xrSessionMode = 'immersive-ar';
  options.fallbackToVR = true;

  // Enable both Touch Plus controllers (with rays) and hand tracking (joints + meshes)
  options.enableControllers();
  options.controllers.visualization = true;
  options.controllers.visualizeRays = true;
  options.enableHands();
  options.hands.visualization = true;
  options.hands.visualizeJoints = true;
  options.hands.visualizeMeshes = true;
  options.enableReticles();

  // Enable optional Quest 3 plane detection for tabletop anchoring without blocking VR fallback
  options.world.enablePlaneDetection();
  options.webxrOptionalFeatures = Array.from(
    new Set([
      ...options.webxrOptionalFeatures,
      'local-floor',
      'hand-tracking',
      'plane-detection',
    ])
  );

  // Meta Quest 3 display & performance tuning on hardware GPUs
  if (!isSoft) {
    options.setFramebufferScaleFactor('native');
    options.targetFrameRate = 90;
    options.foveationLevel = 0.5;
  }

  options.xrButton.enabled = false;
  options.xrButton.showEnterSimulatorButton = true;
  options.simulator.instructions.showAutomatically = false;
  options.simulator.instructions.overlayEnabled = false;
  options.simulator.initialCameraPosition = { x: 0.2, y: 1.92, z: 0.62 };
  options.simulator.environments = buildSimulatorEnvironments(
    xb.XR_BLOCKS_ASSETS_PATH
  );
  options.simulator.activeEnvironmentIndex = getAREnvironmentIndex(initialEnv.id);
  options.setAppTitle('Aegis Bastion XR');
  options.setAppDescription(
    'Defend your coastal bastion from Land, Air, and Sea waves with Meta Quest 3 controllers or hand tracking.'
  );

  let shell: GameShell | null = null;
  const scene = new BastionScene({
    initialEnvironmentId: initialEnv.id,
    onSnapshot: (snap) => shell?.updateSnapshot(snap),
    onBanner: (msg, tone) => shell?.showBanner(msg, tone),
    onGameOver: (snap) => void shell?.handleGameOver(snap),
  });

  xb.add(scene);
  await xb.init(options);

  shell = new GameShell(rootEl, scene);

  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    shell.startSolo();
  }
});
