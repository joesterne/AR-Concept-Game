import * as xb from 'xrblocks';
import type { BastionScene } from '../game/BastionScene';
import {
  DEFENSE_BLUEPRINTS,
  DEFENSE_ORDER,
  detectXRDeviceProfile,
  PULSE_CHARGE_MAX,
  sanitizePlayerName,
} from '../game/rules';
import {
  calculateUpgradeCost,
  computeEffectiveTurretStats,
  MAX_UPGRADE_TIER,
  UPGRADE_STAT_META,
  UPGRADE_STATS,
} from '../game/upgrades';
import {
  DEFAULT_AR_ENVIRONMENTS,
  resolveAREnvironment,
  type AREnvironmentId,
} from '../game/arEnvironments';
import type { CombatLogEntry } from '../game/combatLog';
import type {
  DefenseType,
  GameSnapshot,
  LeaderboardEntry,
  UpgradeStat,
} from '../game/types';

import { BestiaryModal } from './BestiaryModal';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export class GameShell {
  private root: HTMLElement;
  private scene: BastionScene;
  private snapshot: GameSnapshot;
  private deviceProfile = detectXRDeviceProfile(navigator.userAgent);
  private playerName = 'Commander';
  private activeModal: 'none' | 'coop' | 'leaderboard' | 'bestiary' | 'env' = 'none';
  private leaderboardFilter: 'all' | 'solo' | 'coop' = 'all';
  private leaderboardEntries: LeaderboardEntry[] = [];
  private submittedRank: number | null = null;
  private lastSubmittedWave = -1;
  private bannerTimeout: number | null = null;
  private ghostHp = 100;

  // DOM References (kept stable for fast updates without rebuilding interactive inputs)
  private titleOverlay!: HTMLElement;
  private hudOverlay!: HTMLElement;
  private pauseModal!: HTMLElement;
  private gameOverModal!: HTMLElement;
  private coopModal!: HTMLElement;
  private leaderboardModal!: HTMLElement;
  private envModal!: HTMLElement;
  private bestiaryModal!: BestiaryModal;
  private bannerEl!: HTMLElement;

  private nameInput!: HTMLInputElement;
  private roomCodeInput!: HTMLInputElement;
  private coopStatusEl!: HTMLElement;
  private coopPlayersListEl!: HTMLElement;
  private openRoomsListEl!: HTMLElement;
  private leaderboardListEl!: HTMLElement;
  private gameOverStatsEl!: HTMLElement;
  private gameOverRankEl!: HTMLElement;

  // HUD live elements
  private hpFillEl!: HTMLElement;
  private hpGhostEl!: HTMLElement;
  private hpValEl!: HTMLElement;
  private waveValEl!: HTMLElement;
  private scrapValEl!: HTMLElement;
  private scoreValEl!: HTMLElement;
  private squadBadgeEl!: HTMLElement;
  private domainsRowEl!: HTMLElement;
  private waveBtnEl!: HTMLButtonElement;
  private pulseBtnEl!: HTMLButtonElement;
  private pulseFillEl!: HTMLElement;
  private muteBtnEl!: HTMLButtonElement;
  private xrBtnEl!: HTMLButtonElement;
  private envBtnEl!: HTMLButtonElement;
  private titleEnvGridEl!: HTMLElement;
  private titleEnvBadgeEl!: HTMLElement;
  private envModalGridEl!: HTMLElement;
  private turretBtns = new Map<DefenseType, HTMLButtonElement>();
  private turretTierEls = new Map<DefenseType, HTMLElement>();
  private upgradeUnitTitleEl!: HTMLElement;
  private upgradeUnitStatsEl!: HTMLElement;
  private upgradeBtns = new Map<
    UpgradeStat,
    { btn: HTMLButtonElement; costEl: HTMLElement; pips: HTMLElement[] }
  >();
  private combatLogOverlayEl!: HTMLElement;
  private combatLogListEl!: HTMLElement;
  private combatLogToggleBtn!: HTMLButtonElement;
  private combatLogCollapsed = false;
  private lastCombatLogSignature = '';

  constructor(root: HTMLElement, scene: BastionScene) {
    this.root = root;
    this.scene = scene;
    this.snapshot = scene.buildSnapshot();
    const savedName = localStorage.getItem('aegis_callsign');
    if (savedName) this.playerName = sanitizePlayerName(savedName);

    document.body.dataset.state = 'title';
    this.renderShell();
    this.bindKeyboardShortcuts();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="game-shell">
        <div class="banner-toast" id="game-banner" aria-live="polite"></div>

        <!-- TITLE SCREEN -->
        <section class="title-screen" id="title-screen" aria-label="Aegis Bastion XR Title">
          <div class="title-panel">
            <div class="title-lockup">
              <svg class="title-emblem" viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">
                <polygon points="32,4 58,18 58,46 32,60 6,46 6,18" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
                <polygon points="32,12 50,22 50,42 32,52 14,42 14,22" fill="none" stroke="#f59e0b" stroke-width="1.8"/>
                <path d="M32 18 L42 36 L32 45 L22 36 Z" fill="#38bdf8"/>
                <circle cx="32" cy="31" r="4" fill="#fef08a"/>
              </svg>
              <div>
                <h1 class="title-heading">AEGIS BASTION</h1>
                <div class="title-sub">MIXED REALITY COMMAND</div>
              </div>
            </div>

            <div class="callsign-row">
              <label for="callsign-input" class="field-label">CALLSIGN</label>
              <input id="callsign-input" type="text" maxlength="18" value="${this.playerName}" placeholder="Commander" class="tactical-input" />
            </div>

            <div class="env-selector-block" aria-label="Default AR Environment">
              <div class="env-selector-head">
                <span class="field-label">DEFAULT AR ENVIRONMENT</span>
                <span class="env-active-badge" id="title-env-badge">TACTICAL</span>
              </div>
              <div class="env-chip-grid" id="title-env-grid"></div>
            </div>

            <div class="title-actions">
              <button type="button" class="btn-primary" id="btn-deploy" data-start="true">
                DEPLOY COMMAND
              </button>
              <div class="title-secondary-row">
                <button type="button" class="btn-secondary" id="btn-open-coop">CO-OP SQUAD</button>
                <button type="button" class="btn-secondary" id="btn-open-ranks">LEADERBOARD</button>
                <button type="button" class="btn-secondary" id="btn-open-bestiary">BESTIARY</button>
                <button type="button" class="btn-secondary" id="btn-title-xr">${this.deviceProfile === 'quest' ? 'ENTER QUEST XR' : 'ENTER XR'}</button>
              </div>
            </div>
          </div>

          <p class="control-hint">${
            this.deviceProfile === 'quest'
              ? 'Quest 3 Trigger or Pinch Place · Grip Move Tabletop · Stick Rotate · A/X Cycle Turret · B/Y Wave'
              : 'Click Island Place · Drag or Pinch Turrets Move · 1-4 Blueprint · Space Launch Wave · V Environment · B Bestiary · P Pause'
          }</p>
        </section>

        <!-- PLAYING HUD -->
        <section class="hud-layer" id="hud-layer" aria-label="Tactical HUD">
          <div class="hud-top">
            <div class="hud-cluster hud-vitals">
              <div class="vital-block">
                <div class="vital-header">
                  <span class="kicker">CITADEL</span>
                  <span class="hero-num tabular" id="hud-hp-val">100</span>
                </div>
                <div class="hp-track">
                  <div class="hp-ghost" id="hud-hp-ghost"></div>
                  <div class="hp-fill" id="hud-hp-fill"></div>
                </div>
              </div>

              <div class="stat-pill">
                <span class="kicker">WAVE</span>
                <span class="hero-num tabular" id="hud-wave-val">0</span>
              </div>
              <div class="stat-pill">
                <span class="kicker">SCRAP</span>
                <span class="hero-num tabular amber" id="hud-scrap-val">220</span>
              </div>
              <div class="stat-pill">
                <span class="kicker">SCORE</span>
                <span class="hero-num tabular cyan" id="hud-score-val">0</span>
              </div>
              <div class="domains-row" id="hud-domains"></div>
            </div>

            <div class="hud-cluster hud-utils">
              <button type="button" class="squad-badge" id="hud-squad-badge" title="Co-op Squad">SOLO</button>
              <button type="button" class="icon-btn env-hud-btn" id="btn-env" aria-label="Select AR Environment" tabindex="-1">ENV</button>
              <button type="button" class="icon-btn" id="btn-bestiary" aria-label="Open Enemy Bestiary" tabindex="-1">BESTIARY</button>
              <button type="button" class="icon-btn" id="btn-xr" aria-label="Enter XR or Simulator" tabindex="-1">XR</button>
              <button type="button" class="icon-btn" id="btn-mute" aria-label="Toggle Sound" tabindex="-1">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z"/>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                </svg>
              </button>
              <button type="button" class="icon-btn" id="btn-pause" aria-label="Pause Game" tabindex="-1">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <rect x="6" y="5" width="4" height="14" rx="1"/>
                  <rect x="14" y="5" width="4" height="14" rx="1"/>
                </svg>
              </button>
            </div>
          </div>

          <aside class="combat-log-overlay" id="combat-log-overlay" aria-label="Combat Event Log">
            <div class="combat-log-head">
              <span class="combat-log-title">COMBAT EVENT LOG</span>
              <button
                type="button"
                class="combat-log-toggle"
                id="btn-toggle-combat-log"
                aria-expanded="true"
                aria-label="Toggle Combat Event Log"
                tabindex="-1"
              >−</button>
            </div>
            <ol class="combat-log-list" id="combat-log-list"></ol>
          </aside>

          <div class="hud-bottom-dock" id="hud-dock">
            <div class="upgrade-strip" id="upgrade-strip" aria-label="Unit Progression Upgrades">
              <div class="upgrade-summary">
                <span class="upgrade-unit-title" id="upgrade-unit-title">PULSE CANNON · MK 0</span>
                <span class="upgrade-unit-stats tabular" id="upgrade-unit-stats">DMG 18 · 2.30/s · 0.78m</span>
              </div>
              <div class="upgrade-btns" id="upgrade-btns"></div>
            </div>
            <div class="dock-main-row">
              <div class="turret-slots" id="turret-slots"></div>
              <div class="dock-actions">
                <button type="button" class="btn-wave" id="btn-wave">LAUNCH WAVE 1</button>
                <button type="button" class="btn-pulse" id="btn-pulse">
                  <span class="pulse-fill" id="hud-pulse-fill"></span>
                  <span class="pulse-label">PULSE [E]</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- PAUSE MODAL -->
        <div class="modal-backdrop" id="pause-modal" role="dialog" aria-modal="true" aria-label="Paused">
          <div class="modal-card">
            <h2 class="modal-title">COMMAND PAUSED</h2>
            <p class="modal-sub">Hand tracking & turret defenses standing by.</p>
            <div class="modal-actions">
              <button type="button" class="btn-primary" id="btn-resume">RESUME</button>
              <button type="button" class="btn-secondary" id="btn-restart">RESTART</button>
              <button type="button" class="btn-secondary" id="btn-quit">TITLE SCREEN</button>
            </div>
          </div>
        </div>

        <!-- GAME OVER MODAL -->
        <div class="modal-backdrop" id="gameover-modal" role="dialog" aria-modal="true" aria-label="Mission Debrief">
          <div class="modal-card">
            <h2 class="modal-title warn">CITADEL BREACHED</h2>
            <div class="gameover-stats" id="gameover-stats"></div>
            <div class="gameover-rank" id="gameover-rank">Submitting score to Global Leaderboard…</div>
            <div class="modal-actions">
              <button type="button" class="btn-primary" id="btn-play-again" data-start="true">DEPLOY AGAIN</button>
              <button type="button" class="btn-secondary" id="btn-gameover-ranks">GLOBAL RANKS</button>
              <button type="button" class="btn-secondary" id="btn-gameover-title">TITLE</button>
            </div>
          </div>
        </div>

        <!-- CO-OP SQUAD MODAL -->
        <div class="modal-backdrop" id="coop-modal" role="dialog" aria-modal="true" aria-label="Cooperative Multiplayer">
          <div class="modal-card wide">
            <div class="modal-head">
              <h2 class="modal-title">CO-OP SQUAD DEFENSE</h2>
              <button type="button" class="close-btn" id="btn-close-coop" aria-label="Close Co-op">✕</button>
            </div>
            <p class="modal-sub" id="coop-status">Create a squad room or join an active bastion via room code.</p>
            <div class="coop-controls">
              <button type="button" class="btn-primary" id="btn-create-room">CREATE ROOM</button>
              <div class="join-group">
                <input id="room-code-input" type="text" maxlength="6" placeholder="CODE" class="tactical-input code-input" aria-label="Room Code" />
                <button type="button" class="btn-secondary" id="btn-join-room">JOIN</button>
              </div>
            </div>
            <div class="coop-columns">
              <div class="coop-box">
                <div class="kicker">ACTIVE SQUAD</div>
                <div id="coop-players-list" class="list-stack"></div>
              </div>
              <div class="coop-box">
                <div class="kicker">OPEN ROOMS</div>
                <div id="open-rooms-list" class="list-stack"></div>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-primary" id="btn-deploy-coop" data-start="true">ENTER BATTLEFIELD</button>
              <button type="button" class="btn-secondary" id="btn-leave-room">LEAVE SQUAD</button>
            </div>
          </div>
        </div>

        <!-- GLOBAL LEADERBOARD MODAL -->
        <div class="modal-backdrop" id="leaderboard-modal" role="dialog" aria-modal="true" aria-label="Global Leaderboard">
          <div class="modal-card wide">
            <div class="modal-head">
              <h2 class="modal-title">GLOBAL LEADERBOARD</h2>
              <button type="button" class="close-btn" id="btn-close-ranks" aria-label="Close Leaderboard">✕</button>
            </div>
            <div class="tab-row">
              <button type="button" class="tab-btn active" data-filter="all">ALL</button>
              <button type="button" class="tab-btn" data-filter="solo">SOLO</button>
              <button type="button" class="tab-btn" data-filter="coop">CO-OP</button>
            </div>
            <div id="leaderboard-list" class="leaderboard-list"></div>
          </div>
        </div>

        <!-- AR ENVIRONMENT MODAL -->
        <div class="modal-backdrop" id="env-modal" role="dialog" aria-modal="true" aria-label="AR Environment Presets">
          <div class="modal-card wide">
            <div class="modal-head">
              <h2 class="modal-title">AR ENVIRONMENTS</h2>
              <button type="button" class="close-btn" id="btn-close-env" aria-label="Close AR Environments">✕</button>
            </div>
            <p class="modal-sub">Switch default AR lighting, spatial stage, and XR simulator room presets.</p>
            <div class="env-modal-grid" id="env-modal-grid"></div>
          </div>
        </div>
      </div>
    `;

    // Cache DOM refs
    this.titleOverlay = this.root.querySelector('#title-screen')!;
    this.hudOverlay = this.root.querySelector('#hud-layer')!;
    this.pauseModal = this.root.querySelector('#pause-modal')!;
    this.gameOverModal = this.root.querySelector('#gameover-modal')!;
    this.coopModal = this.root.querySelector('#coop-modal')!;
    this.leaderboardModal = this.root.querySelector('#leaderboard-modal')!;
    this.envModal = this.root.querySelector('#env-modal')!;
    this.bannerEl = this.root.querySelector('#game-banner')!;

    this.nameInput = this.root.querySelector('#callsign-input')!;
    this.roomCodeInput = this.root.querySelector('#room-code-input')!;
    this.coopStatusEl = this.root.querySelector('#coop-status')!;
    this.coopPlayersListEl = this.root.querySelector('#coop-players-list')!;
    this.openRoomsListEl = this.root.querySelector('#open-rooms-list')!;
    this.leaderboardListEl = this.root.querySelector('#leaderboard-list')!;
    this.gameOverStatsEl = this.root.querySelector('#gameover-stats')!;
    this.gameOverRankEl = this.root.querySelector('#gameover-rank')!;

    this.hpFillEl = this.root.querySelector('#hud-hp-fill')!;
    this.hpGhostEl = this.root.querySelector('#hud-hp-ghost')!;
    this.hpValEl = this.root.querySelector('#hud-hp-val')!;
    this.waveValEl = this.root.querySelector('#hud-wave-val')!;
    this.scrapValEl = this.root.querySelector('#hud-scrap-val')!;
    this.scoreValEl = this.root.querySelector('#hud-score-val')!;
    this.squadBadgeEl = this.root.querySelector('#hud-squad-badge')!;
    this.domainsRowEl = this.root.querySelector('#hud-domains')!;
    this.waveBtnEl = this.root.querySelector('#btn-wave')!;
    this.pulseBtnEl = this.root.querySelector('#btn-pulse')!;
    this.pulseFillEl = this.root.querySelector('#hud-pulse-fill')!;
    this.muteBtnEl = this.root.querySelector('#btn-mute')!;
    this.xrBtnEl = this.root.querySelector('#btn-xr')!;
    this.envBtnEl = this.root.querySelector('#btn-env')!;
    this.titleEnvGridEl = this.root.querySelector('#title-env-grid')!;
    this.titleEnvBadgeEl = this.root.querySelector('#title-env-badge')!;
    this.envModalGridEl = this.root.querySelector('#env-modal-grid')!;
    this.upgradeUnitTitleEl = this.root.querySelector('#upgrade-unit-title')!;
    this.upgradeUnitStatsEl = this.root.querySelector('#upgrade-unit-stats')!;
    this.combatLogOverlayEl = this.root.querySelector('#combat-log-overlay')!;
    this.combatLogListEl = this.root.querySelector('#combat-log-list')!;
    this.combatLogToggleBtn = this.root.querySelector('#btn-toggle-combat-log')!;
    this.bestiaryModal = new BestiaryModal(
      this.root.querySelector('.game-shell')!,
      () => {
        this.activeModal = 'none';
        this.syncVisibility();
      }
    );

    this.buildEnvironmentControls();
    this.buildTurretSlots();
    this.buildUpgradeButtons();
    this.bindClickEvents();
    this.syncEnvironmentSelection(this.snapshot.activeEnvironmentId);
    this.syncVisibility();
  }

  private buildEnvironmentControls(): void {
    this.titleEnvGridEl.innerHTML = DEFAULT_AR_ENVIRONMENTS.map(
      (env) => `
      <button type="button" class="env-chip" data-env-id="${env.id}" title="${escapeHtml(env.description)}">
        <span class="env-swatch" style="background:${env.swatchHex}"></span>
        <span class="env-chip-name">${escapeHtml(env.shortLabel)}</span>
      </button>
    `
    ).join('');

    this.titleEnvGridEl.querySelectorAll<HTMLButtonElement>('[data-env-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        const envId = btn.dataset.envId as AREnvironmentId;
        void this.scene.setAREnvironment(envId, false);
      });
    });

    this.envModalGridEl.innerHTML = DEFAULT_AR_ENVIRONMENTS.map(
      (env) => `
      <button type="button" class="env-option-card" data-env-id="${env.id}">
        <div class="env-option-head">
          <span class="env-option-title-wrap">
            <span class="env-swatch" style="background:${env.swatchHex}"></span>
            <strong class="env-option-name">${escapeHtml(env.name)}</strong>
          </span>
          <span class="env-option-tag">${env.badge}</span>
        </div>
        <p class="env-option-desc">${escapeHtml(env.description)}</p>
      </button>
    `
    ).join('');

    this.envModalGridEl.querySelectorAll<HTMLButtonElement>('[data-env-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        const envId = btn.dataset.envId as AREnvironmentId;
        void this.scene.setAREnvironment(envId, true);
        this.activeModal = 'none';
        this.syncVisibility();
      });
    });
  }

  private syncEnvironmentSelection(activeId: AREnvironmentId): void {
    const active = resolveAREnvironment(activeId);
    this.titleEnvBadgeEl.textContent = active.badge;
    this.envBtnEl.textContent = `ENV · ${active.shortLabel}`;
    this.titleEnvGridEl.querySelectorAll<HTMLElement>('[data-env-id]').forEach((el) => {
      const isSelected = el.dataset.envId === active.id;
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-pressed', String(isSelected));
    });
    this.envModalGridEl.querySelectorAll<HTMLElement>('[data-env-id]').forEach((el) => {
      const isSelected = el.dataset.envId === active.id;
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-pressed', String(isSelected));
    });
  }

  private buildTurretSlots(): void {
    const container = this.root.querySelector('#turret-slots')!;
    for (const type of DEFENSE_ORDER) {
      const bp = DEFENSE_BLUEPRINTS[type];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'turret-slot';
      btn.dataset.defense = type;
      btn.title = `${bp.name} (${bp.role})`;
      btn.innerHTML = `
        <span class="slot-key">${bp.hotkey}</span>
        <span class="slot-tier" aria-hidden="true"></span>
        <span class="slot-name">${bp.name}</span>
        <span class="slot-meta">${bp.targetDomains.map((d) => d[0].toUpperCase()).join('/')} · ${bp.cost}</span>
      `;
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        this.scene.selectDefense(type);
      });
      container.appendChild(btn);
      this.turretBtns.set(type, btn);
      this.turretTierEls.set(type, btn.querySelector('.slot-tier')!);
    }
  }

  private buildUpgradeButtons(): void {
    const container = this.root.querySelector('#upgrade-btns')!;
    for (const stat of UPGRADE_STATS) {
      const meta = UPGRADE_STAT_META[stat];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      btn.dataset.upgradeStat = stat;
      btn.title = `Upgrade ${meta.label} (+${meta.stepPercent}% per tier) for selected unit type`;
      btn.innerHTML = `
        <span class="upgrade-btn-top">
          <span class="upgrade-stat-name">${meta.shortLabel} +${meta.stepPercent}%</span>
          <span class="upgrade-cost tabular">0</span>
        </span>
        <span class="upgrade-pips">${Array.from({ length: MAX_UPGRADE_TIER }, () => '<span class="pip"></span>').join('')}</span>
      `;
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        this.scene.upgradeTurretStat(this.snapshot.selectedDefense, stat);
      });
      container.appendChild(btn);
      this.upgradeBtns.set(stat, {
        btn,
        costEl: btn.querySelector('.upgrade-cost')!,
        pips: Array.from(btn.querySelectorAll('.pip')),
      });
    }
  }

  private bindClickEvents(): void {
    this.nameInput.addEventListener('input', () => {
      this.playerName = sanitizePlayerName(this.nameInput.value);
      localStorage.setItem('aegis_callsign', this.playerName);
    });

    this.root.querySelector('#btn-deploy')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.startSolo();
    });

    this.root.querySelector('#btn-open-coop')!.addEventListener('click', () => {
      this.activeModal = 'coop';
      this.syncVisibility();
      void this.refreshOpenRooms();
    });

    this.root.querySelector('#btn-open-ranks')!.addEventListener('click', () => {
      this.activeModal = 'leaderboard';
      this.syncVisibility();
      void this.refreshLeaderboard();
    });

    const openBestiary = (e: Event) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.activeModal = 'bestiary';
      this.syncVisibility();
    };
    this.root.querySelector('#btn-open-bestiary')!.addEventListener('click', openBestiary);
    this.root.querySelector('#btn-bestiary')!.addEventListener('click', openBestiary);

    this.envBtnEl.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.activeModal = 'env';
      this.syncVisibility();
    });
    this.root.querySelector('#btn-close-env')!.addEventListener('click', () => {
      this.activeModal = 'none';
      this.syncVisibility();
    });

    const handleXrOrSim = async (e: Event) => {
      (e.currentTarget as HTMLButtonElement).blur();
      try {
        const supported = xb.core.webXRSessionManager?.isXRSupported();
        if (supported && !xb.core.renderer.xr.isPresenting) {
          xb.core.webXRSessionManager?.startSession();
          return;
        }
        if (!xb.core.simulatorRunning) {
          await xb.core.startSimulator();
        }
        if (this.snapshot.state === 'title') {
          this.startSolo();
        }
        const shown = this.scene.toggleSpatialHud();
        this.showBanner(
          shown
            ? 'Spatial XR Panel Active · Pinch or Click Turrets to Reposition'
            : 'Spatial XR Panel Hidden',
          'info'
        );
      } catch (err) {
        console.warn('XR/Simulator launch note:', err);
      }
    };
    this.root.querySelector('#btn-title-xr')!.addEventListener('click', handleXrOrSim);
    this.xrBtnEl.addEventListener('click', handleXrOrSim);

    this.muteBtnEl.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.scene.toggleMute();
    });

    this.root.querySelector('#btn-pause')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.scene.setPaused(true);
    });

    this.waveBtnEl.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.scene.startNextWave();
    });

    this.pulseBtnEl.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.scene.triggerOrbitalPulse();
    });

    this.squadBadgeEl.addEventListener('click', () => {
      this.activeModal = 'coop';
      this.syncVisibility();
      void this.refreshOpenRooms();
    });

    this.combatLogToggleBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.combatLogCollapsed = !this.combatLogCollapsed;
      this.combatLogOverlayEl.classList.toggle('is-collapsed', this.combatLogCollapsed);
      this.combatLogToggleBtn.setAttribute('aria-expanded', String(!this.combatLogCollapsed));
      this.combatLogToggleBtn.textContent = this.combatLogCollapsed ? '+' : '−';
    });

    // Pause Modal
    this.root.querySelector('#btn-resume')!.addEventListener('click', () => {
      this.scene.setPaused(false);
    });
    this.root.querySelector('#btn-restart')!.addEventListener('click', () => {
      this.scene.startNewGame(Boolean(this.snapshot.coopRoomCode));
    });
    this.root.querySelector('#btn-quit')!.addEventListener('click', () => {
      this.scene.returnToTitle();
    });

    // Game Over Modal
    this.root.querySelector('#btn-play-again')!.addEventListener('click', () => {
      this.submittedRank = null;
      this.lastSubmittedWave = -1;
      this.scene.startNewGame(Boolean(this.snapshot.coopRoomCode));
    });
    this.root.querySelector('#btn-gameover-ranks')!.addEventListener('click', () => {
      this.activeModal = 'leaderboard';
      this.syncVisibility();
      void this.refreshLeaderboard();
    });
    this.root.querySelector('#btn-gameover-title')!.addEventListener('click', () => {
      this.scene.returnToTitle();
    });

    // Co-op Modal
    this.root.querySelector('#btn-close-coop')!.addEventListener('click', () => {
      this.activeModal = 'none';
      this.syncVisibility();
    });
    this.root.querySelector('#btn-create-room')!.addEventListener('click', async () => {
      this.playerName = sanitizePlayerName(this.nameInput.value);
      try {
        await this.scene.network.createRoom(this.playerName);
        this.coopStatusEl.textContent = 'Creating squad room…';
        void this.refreshOpenRooms();
      } catch {
        this.coopStatusEl.textContent = 'Could not connect to Co-op server.';
      }
    });
    this.root.querySelector('#btn-join-room')!.addEventListener('click', async () => {
      const code = this.roomCodeInput.value.trim().toUpperCase();
      if (!code) {
        this.coopStatusEl.textContent = 'Enter a room code to join.';
        return;
      }
      this.playerName = sanitizePlayerName(this.nameInput.value);
      try {
        await this.scene.network.joinRoom(code, this.playerName);
      } catch {
        this.coopStatusEl.textContent = 'Failed to join squad room.';
      }
    });
    this.root.querySelector('#btn-deploy-coop')!.addEventListener('click', () => {
      this.activeModal = 'none';
      this.scene.enterBattlefieldFromCoop();
      this.syncVisibility();
    });
    this.root.querySelector('#btn-leave-room')!.addEventListener('click', () => {
      this.scene.network.leaveRoom();
      this.coopStatusEl.textContent = 'Left squad room.';
      this.renderCoopPlayers();
      void this.refreshOpenRooms();
    });

    // Leaderboard Modal
    this.root.querySelector('#btn-close-ranks')!.addEventListener('click', () => {
      this.activeModal = 'none';
      this.syncVisibility();
    });
    this.root.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.root
          .querySelectorAll('.tab-btn')
          .forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.leaderboardFilter =
          (btn.getAttribute('data-filter') as 'all' | 'solo' | 'coop') || 'all';
        void this.refreshLeaderboard();
      });
    });
  }

  private bindKeyboardShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (this.snapshot.state === 'title' && this.activeModal === 'none') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.startSolo();
          return;
        }
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.activeModal !== 'none') {
          this.activeModal = 'none';
          this.syncVisibility();
          return;
        }
        if (this.snapshot.state === 'playing') {
          this.scene.setPaused(true);
        } else if (this.snapshot.state === 'paused') {
          this.scene.setPaused(false);
        }
      } else if (e.code === 'KeyB') {
        this.activeModal = this.activeModal === 'bestiary' ? 'none' : 'bestiary';
        this.syncVisibility();
      } else if (e.code === 'KeyV') {
        void this.scene.cycleAREnvironment(1);
      } else if (e.code === 'KeyM') {
        this.scene.toggleMute();
      }
    });
  }

  public startSolo(): void {
    this.playerName = sanitizePlayerName(this.nameInput.value);
    localStorage.setItem('aegis_callsign', this.playerName);
    this.activeModal = 'none';
    this.submittedRank = null;
    this.lastSubmittedWave = -1;
    this.scene.startNewGame(false);
    this.syncVisibility();
  }

  public updateSnapshot(snap: GameSnapshot): void {
    this.snapshot = snap;
    this.syncVisibility();

    // Update HUD Readouts
    this.hpValEl.textContent = String(snap.baseHp);
    const hpPct = Math.max(0, Math.min(100, (snap.baseHp / snap.maxBaseHp) * 100));
    this.hpFillEl.style.width = `${hpPct}%`;
    this.ghostHp += (hpPct - this.ghostHp) * 0.25;
    this.hpGhostEl.style.width = `${Math.max(hpPct, this.ghostHp)}%`;

    this.waveValEl.textContent = String(snap.wave);
    this.scrapValEl.textContent = String(snap.scrap);
    this.scoreValEl.textContent = String(snap.score);

    this.squadBadgeEl.textContent = snap.coopRoomCode
      ? `SQUAD ${snap.coopRoomCode} (${snap.coopPlayers.length}/4)`
      : 'SOLO';
    this.squadBadgeEl.classList.toggle('is-coop', Boolean(snap.coopRoomCode));

    this.domainsRowEl.innerHTML = snap.activeDomains
      .map((d) => `<span class="domain-tag domain-${d}">${d.toUpperCase()}</span>`)
      .join('');

    this.waveBtnEl.disabled = snap.waveActive;
    this.waveBtnEl.textContent = snap.waveActive
      ? `WAVE ${snap.wave} · ${snap.enemiesRemaining} LEFT`
      : `LAUNCH WAVE ${snap.wave + 1}`;

    const pulsePct = Math.min(100, (snap.pulseCharge / PULSE_CHARGE_MAX) * 100);
    this.pulseFillEl.style.width = `${pulsePct}%`;
    this.pulseBtnEl.disabled = snap.pulseCharge < PULSE_CHARGE_MAX;

    this.muteBtnEl.classList.toggle('is-muted', snap.muted);

    for (const [type, btn] of this.turretBtns.entries()) {
      const bp = DEFENSE_BLUEPRINTS[type];
      const stats = computeEffectiveTurretStats(type, snap.turretUpgrades);
      btn.classList.toggle('selected', snap.selectedDefense === type);
      btn.classList.toggle('unaffordable', snap.scrap < bp.cost);
      const tierEl = this.turretTierEls.get(type);
      if (tierEl) {
        tierEl.textContent = stats.totalTier > 0 ? `+${stats.totalTier}` : '';
        tierEl.classList.toggle('visible', stats.totalTier > 0);
      }
    }

    const selType = snap.selectedDefense;
    const selBp = DEFENSE_BLUEPRINTS[selType];
    const selStats = computeEffectiveTurretStats(selType, snap.turretUpgrades);
    this.upgradeUnitTitleEl.textContent = `${selBp.name.toUpperCase()} · MK ${selStats.totalTier}`;
    this.upgradeUnitStatsEl.textContent =
      selStats.splashRadius > 0
        ? `DMG ${selStats.damage} · ${selStats.fireRate.toFixed(2)}/s · ${selStats.range.toFixed(2)}m (AOE ${selStats.splashRadius.toFixed(2)}m)`
        : `DMG ${selStats.damage} · ${selStats.fireRate.toFixed(2)}/s · ${selStats.range.toFixed(2)}m`;

    for (const stat of UPGRADE_STATS) {
      const ref = this.upgradeBtns.get(stat);
      if (!ref) continue;
      const tier = snap.turretUpgrades[selType][stat];
      const cost = calculateUpgradeCost(selType, stat, tier);
      const isMax = cost === null || tier >= MAX_UPGRADE_TIER;
      const canBuy = !isMax && snap.scrap >= cost;

      ref.costEl.textContent = isMax ? 'MAX' : String(cost);
      ref.btn.disabled = isMax;
      ref.btn.classList.toggle('is-max', isMax);
      ref.btn.classList.toggle('unaffordable', !isMax && !canBuy);
      ref.pips.forEach((pip, idx) => {
        pip.classList.toggle('filled', idx < tier);
      });
    }

    this.syncEnvironmentSelection(snap.activeEnvironmentId);
    this.renderCombatLog(snap.combatLog);

    if (this.activeModal === 'coop') {
      this.renderCoopPlayers();
    }
  }

  private renderCombatLog(entries: CombatLogEntry[]): void {
    const signature = entries.map((e) => e.id).join('|') || '__empty__';
    if (signature === this.lastCombatLogSignature) return;
    this.lastCombatLogSignature = signature;

    if (entries.length === 0) {
      this.combatLogListEl.innerHTML = `<li class="combat-log-empty">Awaiting tactical telemetry…</li>`;
      this.combatLogOverlayEl.dataset.blipCount = String(
        this.scene.audio.getStats().logBlipCuesPlayed
      );
      return;
    }

    const emptyEl = this.combatLogListEl.querySelector('.combat-log-empty');
    if (emptyEl) emptyEl.remove();

    const nextIds = new Set(entries.map((entry) => entry.id));
    const existingById = new Map<string, HTMLElement>();
    for (const child of Array.from(this.combatLogListEl.children)) {
      if (!(child instanceof HTMLElement)) continue;
      const entryId = child.dataset.entryId;
      if (entryId && nextIds.has(entryId)) {
        existingById.set(entryId, child);
      } else {
        child.remove();
      }
    }

    let firstNewEntry: CombatLogEntry | null = null;

    entries.forEach((entry, index) => {
      let itemEl = existingById.get(entry.id);
      if (!itemEl) {
        if (!firstNewEntry) firstNewEntry = entry;
        const tag = entry.wave > 0 ? `W${entry.wave}` : 'CMD';
        itemEl = document.createElement('li');
        itemEl.className = `combat-log-item tone-${entry.severity}`;
        itemEl.dataset.entryId = entry.id;
        itemEl.dataset.category = entry.category;
        itemEl.innerHTML = `
          <span class="combat-log-badge tabular">${tag}</span>
          <span class="combat-log-msg">${escapeHtml(entry.message)}</span>
          <span class="combat-log-time tabular">${escapeHtml(entry.timestampLabel)}</span>
        `;
      }

      const currentAtSlot = this.combatLogListEl.children[index] ?? null;
      if (currentAtSlot !== itemEl) {
        this.combatLogListEl.insertBefore(itemEl, currentAtSlot);
      }
    });

    if (
      firstNewEntry &&
      this.snapshot.state === 'playing' &&
      this.activeModal === 'none' &&
      !this.combatLogCollapsed
    ) {
      this.scene.audio.playCombatLogBlip(
        (firstNewEntry as CombatLogEntry).severity
      );
    }

    this.combatLogOverlayEl.dataset.blipCount = String(
      this.scene.audio.getStats().logBlipCuesPlayed
    );
  }

  public async handleGameOver(snap: GameSnapshot): Promise<void> {
    this.snapshot = snap;
    this.syncVisibility();

    this.gameOverStatsEl.innerHTML = `
      <div class="stat-tile"><span class="kicker">WAVE REACHED</span><strong class="tabular">${snap.wave}</strong></div>
      <div class="stat-tile"><span class="kicker">FINAL SCORE</span><strong class="tabular cyan">${snap.score}</strong></div>
      <div class="stat-tile"><span class="kicker">HOSTILES STOPPED</span><strong class="tabular">${snap.kills}</strong></div>
      <div class="stat-tile"><span class="kicker">L / A / S</span><strong class="tabular">${snap.killsByDomain.land} / ${snap.killsByDomain.air} / ${snap.killsByDomain.sea}</strong></div>
    `;

    if (this.lastSubmittedWave === snap.wave && this.submittedRank !== null) {
      return;
    }
    this.lastSubmittedWave = snap.wave;
    this.gameOverRankEl.textContent = 'Uploading tactical record to Global Leaderboard…';

    try {
      const isCoop = Boolean(snap.coopRoomCode);
      const res = await this.scene.network.submitScore({
        playerName: this.playerName,
        score: snap.score,
        wave: Math.max(1, snap.wave),
        kills: snap.kills,
        mode: isCoop ? 'coop' : 'solo',
        squadNames: isCoop ? snap.coopPlayers.map((p) => p.name) : undefined,
      });
      this.submittedRank = res.rank;
      this.leaderboardEntries = res.entries;
      this.gameOverRankEl.textContent = `Global Rank #${res.rank} recorded for ${this.playerName}`;
    } catch {
      this.gameOverRankEl.textContent = 'Offline mode: score could not sync.';
    }
  }

  public showBanner(msg: string, tone: 'info' | 'warn' | 'good' = 'info'): void {
    this.bannerEl.textContent = msg;
    this.bannerEl.className = `banner-toast visible tone-${tone}`;
    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.bannerEl.classList.remove('visible');
    }, 3200);
  }

  private renderCoopPlayers(): void {
    if (this.snapshot.coopRoomCode) {
      this.coopStatusEl.innerHTML = `Room <strong>${this.snapshot.coopRoomCode}</strong> active · Share code with teammates to defend together.`;
    }
    const players = this.snapshot.coopPlayers;
    if (players.length === 0) {
      this.coopPlayersListEl.innerHTML = `<div class="empty-msg">Not connected to a squad room.</div>`;
    } else {
      this.coopPlayersListEl.innerHTML = players
        .map(
          (p) => `
          <div class="squad-row">
            <span class="swatch" style="background:${p.color}"></span>
            <span class="squad-name">${p.name}</span>
            <span class="squad-role">${p.isHost ? 'HOST' : 'ALLY'}</span>
          </div>`
        )
        .join('');
    }
  }

  private async refreshOpenRooms(): Promise<void> {
    this.renderCoopPlayers();
    try {
      const rooms = await this.scene.network.fetchRooms();
      if (rooms.length === 0) {
        this.openRoomsListEl.innerHTML = `<div class="empty-msg">No open rooms yet. Create one!</div>`;
      } else {
        this.openRoomsListEl.innerHTML = rooms
          .map(
            (r) => `
            <div class="room-row">
              <span><strong>${r.roomCode}</strong> · ${r.hostName} (${r.playerCount}/${r.maxPlayers})</span>
              <button type="button" class="btn-mini" data-join-code="${r.roomCode}">JOIN</button>
            </div>`
          )
          .join('');
        this.openRoomsListEl.querySelectorAll('[data-join-code]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const code = btn.getAttribute('data-join-code')!;
            this.playerName = sanitizePlayerName(this.nameInput.value);
            void this.scene.network.joinRoom(code, this.playerName);
          });
        });
      }
    } catch {
      this.openRoomsListEl.innerHTML = `<div class="empty-msg">Unable to query rooms.</div>`;
    }
  }

  private async refreshLeaderboard(): Promise<void> {
    this.leaderboardListEl.innerHTML = `<div class="empty-msg">Loading global rankings…</div>`;
    try {
      this.leaderboardEntries = await this.scene.network.fetchLeaderboard(
        this.leaderboardFilter
      );
      if (this.leaderboardEntries.length === 0) {
        this.leaderboardListEl.innerHTML = `<div class="empty-msg">No records yet.</div>`;
        return;
      }
      this.leaderboardListEl.innerHTML = this.leaderboardEntries
        .map(
          (e, idx) => `
          <div class="lb-row">
            <span class="lb-rank tabular">#${idx + 1}</span>
            <span class="lb-name">${e.playerName}${e.squadNames && e.squadNames.length > 1 ? ` <small>(${e.squadNames.join(', ')})</small>` : ''}</span>
            <span class="lb-mode">${e.mode.toUpperCase()}</span>
            <span class="lb-wave tabular">W${e.wave}</span>
            <span class="lb-score tabular">${e.score.toLocaleString()}</span>
          </div>`
        )
        .join('');
    } catch {
      this.leaderboardListEl.innerHTML = `<div class="empty-msg">Leaderboard unavailable.</div>`;
    }
  }

  private syncVisibility(): void {
    const s = this.snapshot.state;
    this.titleOverlay.classList.toggle('active', s === 'title' && this.activeModal === 'none');
    this.hudOverlay.classList.toggle('active', s === 'playing' && this.activeModal === 'none');
    this.pauseModal.classList.toggle('active', s === 'paused' && this.activeModal === 'none');
    this.gameOverModal.classList.toggle('active', s === 'gameover' && this.activeModal === 'none');
    this.coopModal.classList.toggle('active', this.activeModal === 'coop');
    this.leaderboardModal.classList.toggle('active', this.activeModal === 'leaderboard');
    this.envModal.classList.toggle('active', this.activeModal === 'env');
    this.bestiaryModal.setOpen(this.activeModal === 'bestiary');
  }
}
