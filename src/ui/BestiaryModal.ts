import { BESTIARY_ENTRIES, filterBestiaryByDomain, type BestiaryEntry } from '../game/bestiary';
import {
  BESTIARY_ANIMATION_PROFILES,
  type BestiaryAnimMode,
} from '../game/bestiaryAnimations';
import { DEFENSE_BLUEPRINTS } from '../game/rules';
import type { Domain, EnemyType } from '../game/types';

function renderUnitSilhouetteSvg(type: EnemyType, domain: Domain): string {
  const stroke =
    domain === 'land' ? '#f59e0b' : domain === 'air' ? '#a78bfa' : '#38bdf8';
  const fill =
    domain === 'land'
      ? 'rgba(245, 158, 11, 0.16)'
      : domain === 'air'
        ? 'rgba(167, 139, 250, 0.16)'
        : 'rgba(56, 189, 248, 0.16)';

  const telegraph = `<circle class="anim-telegraph" cx="24" cy="24" r="20" fill="none" stroke="#ef4444" stroke-width="1.6" stroke-dasharray="4 3"/>`;

  switch (type) {
    case 'scuttler':
      return `<svg class="bestiary-unit-svg unit-${type}" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        ${telegraph}
        <g class="anim-body">
          <polygon points="24,10 38,24 30,36 18,36 10,24" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <path d="M12 22 L6 16 M36 22 L42 16 M14 32 L8 38 M34 32 L40 38" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
          <circle class="anim-muzzle" cx="24" cy="21" r="3.5" fill="${stroke}"/>
        </g>
      </svg>`;
    case 'walker':
      return `<svg class="bestiary-unit-svg unit-${type}" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        ${telegraph}
        <g class="anim-body">
          <rect x="13" y="10" width="22" height="17" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <line x1="24" y1="10" x2="24" y2="5" stroke="${stroke}" stroke-width="2"/>
          <path d="M16 27 L11 40 M32 27 L37 40 M18 18 L30 18" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
          <circle class="anim-muzzle" cx="24" cy="18" r="2.8" fill="#fef08a"/>
        </g>
        <circle class="anim-bolt" cx="38" cy="14" r="3" fill="#ef4444"/>
      </svg>`;
    case 'viper':
      return `<svg class="bestiary-unit-svg unit-${type}" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        ${telegraph}
        <g class="anim-body">
          <polygon points="24,9 41,25 24,21 7,25" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <polygon points="24,21 31,37 24,33 17,37" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <circle class="anim-muzzle" cx="24" cy="19" r="3" fill="${stroke}"/>
        </g>
        <path class="anim-bolt" d="M18 8 L18 2 M30 8 L30 2" stroke="#ddd6fe" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case 'bomber':
      return `<svg class="bestiary-unit-svg unit-${type}" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        ${telegraph}
        <g class="anim-body">
          <ellipse cx="24" cy="21" rx="17" ry="10" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <rect x="16" y="31" width="16" height="6" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <line class="anim-prop" x1="8" y1="14" x2="8" y2="28" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
          <line class="anim-prop" x1="40" y1="14" x2="40" y2="28" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
        </g>
        <circle class="anim-bolt" cx="24" cy="40" r="2.8" fill="#f472b6"/>
      </svg>`;
    case 'skiff':
      return `<svg class="bestiary-unit-svg unit-${type}" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        ${telegraph}
        <g class="anim-body">
          <polygon points="24,8 37,33 24,28 11,33" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <circle class="anim-muzzle" cx="24" cy="21" r="2.6" fill="#7dd3fc"/>
        </g>
        <path class="anim-wake" d="M9 38 Q16 34 24 38 T39 38" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case 'ironclad':
      return `<svg class="bestiary-unit-svg unit-${type}" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        ${telegraph}
        <g class="anim-body">
          <polygon points="10,20 38,20 43,29 36,36 12,36 5,29" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <rect x="16" y="12" width="16" height="8" rx="1.5" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <line x1="24" y1="12" x2="36" y2="8" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>
        </g>
        <circle class="anim-bolt" cx="39" cy="7" r="3" fill="#38bdf8"/>
        <path class="anim-wake" d="M8 41 Q16 38 24 41 T40 41" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
  }
}

export class BestiaryModal {
  private backdrop: HTMLElement;
  private filterBtns: NodeListOf<HTMLButtonElement>;
  private motionBtns: NodeListOf<HTMLButtonElement>;
  private listContainer: HTMLElement;
  private countSummaryEl: HTMLElement;
  private activeFilter: 'all' | Domain = 'all';
  private globalAnimMode: BestiaryAnimMode = 'idle';
  private cardAnimModes = new Map<EnemyType, BestiaryAnimMode>();
  private onCloseCallback: () => void;

  constructor(hostRoot: HTMLElement, onClose: () => void) {
    this.onCloseCallback = onClose;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.id = 'bestiary-modal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Enemy Bestiary');

    backdrop.innerHTML = `
      <div class="modal-card bestiary-card">
        <div class="modal-head">
          <div>
            <h2 class="modal-title">ENEMY BESTIARY</h2>
            <p class="modal-sub" id="bestiary-summary">Threat dossier across Land, Air, and Sea waves (${BESTIARY_ENTRIES.length} unit classes).</p>
          </div>
          <button type="button" class="close-btn" id="btn-close-bestiary" aria-label="Close Enemy Bestiary">✕</button>
        </div>

        <div class="bestiary-controls-bar">
          <div class="bestiary-toolbar" role="tablist" aria-label="Filter enemy bestiary by domain">
            <button type="button" class="tab-btn active" role="tab" aria-selected="true" data-bestiary-domain="all">All (${BESTIARY_ENTRIES.length})</button>
            <button type="button" class="tab-btn" role="tab" aria-selected="false" data-bestiary-domain="land">Land (${filterBestiaryByDomain('land').length})</button>
            <button type="button" class="tab-btn" role="tab" aria-selected="false" data-bestiary-domain="air">Air (${filterBestiaryByDomain('air').length})</button>
            <button type="button" class="tab-btn" role="tab" aria-selected="false" data-bestiary-domain="sea">Sea (${filterBestiaryByDomain('sea').length})</button>
          </div>

          <div class="bestiary-motion-group" role="group" aria-label="Unit card animation preview">
            <button type="button" class="tab-btn active" data-bestiary-motion="idle">Subtle Idle</button>
            <button type="button" class="tab-btn" data-bestiary-motion="attack">Attack Preview</button>
          </div>
        </div>

        <div class="bestiary-grid" id="bestiary-grid"></div>
      </div>
    `;

    hostRoot.appendChild(backdrop);
    this.backdrop = backdrop;
    this.filterBtns = backdrop.querySelectorAll<HTMLButtonElement>('[data-bestiary-domain]');
    this.motionBtns = backdrop.querySelectorAll<HTMLButtonElement>('[data-bestiary-motion]');
    this.listContainer = backdrop.querySelector('#bestiary-grid')!;
    this.countSummaryEl = backdrop.querySelector('#bestiary-summary')!;

    backdrop.querySelector('#btn-close-bestiary')!.addEventListener('click', () => {
      this.onCloseCallback();
    });

    backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.onCloseCallback();
      }
    });

    this.filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = (btn.getAttribute('data-bestiary-domain') as 'all' | Domain) || 'all';
        this.setFilter(next);
      });
    });

    this.motionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn.getAttribute('data-bestiary-motion') as BestiaryAnimMode) || 'idle';
        this.setGlobalAnimationMode(mode);
      });
    });

    this.renderEntries();
  }

  public setOpen(open: boolean): void {
    this.backdrop.classList.toggle('active', open);
    if (open) {
      const closeBtn = this.backdrop.querySelector<HTMLButtonElement>('#btn-close-bestiary');
      closeBtn?.focus();
    }
  }

  public setFilter(domain: 'all' | Domain): void {
    this.activeFilter = domain;
    this.filterBtns.forEach((btn) => {
      const isSelected = btn.getAttribute('data-bestiary-domain') === domain;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });
    this.renderEntries();
  }

  public setGlobalAnimationMode(mode: BestiaryAnimMode): void {
    this.globalAnimMode = mode;
    this.cardAnimModes.clear();
    this.motionBtns.forEach((btn) => {
      const active = btn.getAttribute('data-bestiary-motion') === mode;
      btn.classList.toggle('active', active);
    });
    this.renderEntries();
  }

  public toggleCardAnimationMode(type: EnemyType): BestiaryAnimMode {
    const current = this.cardAnimModes.get(type) ?? this.globalAnimMode;
    const next: BestiaryAnimMode = current === 'idle' ? 'attack' : 'idle';
    this.cardAnimModes.set(type, next);

    const card = this.listContainer.querySelector<HTMLElement>(`[data-enemy-type="${type}"]`);
    if (card) {
      card.dataset.animMode = next;
      const profile = BESTIARY_ANIMATION_PROFILES[type];
      const stateLabel = card.querySelector<HTMLElement>('.bestiary-anim-name');
      if (stateLabel) {
        stateLabel.textContent = next === 'attack' ? profile.attackLabel : profile.idleLabel;
      }
      const toggleBtn = card.querySelector<HTMLButtonElement>('[data-toggle-unit-anim]');
      if (toggleBtn) {
        toggleBtn.textContent = next === 'attack' ? 'Stop Attack' : 'Attack';
        toggleBtn.setAttribute('aria-pressed', String(next === 'attack'));
        toggleBtn.classList.toggle('is-attacking', next === 'attack');
      }
    }
    return next;
  }

  private renderEntries(): void {
    const entries = filterBestiaryByDomain(this.activeFilter);
    const domainLabel =
      this.activeFilter === 'all'
        ? 'Land, Air, and Sea domains'
        : `${this.activeFilter.charAt(0).toUpperCase()}${this.activeFilter.slice(1)} domain`;
    this.countSummaryEl.textContent = `Showing ${entries.length} unit classes across ${domainLabel}.`;

    this.listContainer.innerHTML = entries.map((entry) => this.renderEntryCard(entry)).join('');

    this.listContainer.querySelectorAll<HTMLButtonElement>('[data-toggle-unit-anim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-toggle-unit-anim') as EnemyType;
        if (type) this.toggleCardAnimationMode(type);
      });
    });

    this.listContainer.querySelectorAll<HTMLButtonElement>('[data-stage-toggle]').forEach((stage) => {
      stage.addEventListener('click', () => {
        const type = stage.getAttribute('data-stage-toggle') as EnemyType;
        if (type) this.toggleCardAnimationMode(type);
      });
    });
  }

  private renderEntryCard(entry: BestiaryEntry): string {
    const domainTitle = entry.domain.toUpperCase();
    const animMode = this.cardAnimModes.get(entry.type) ?? this.globalAnimMode;
    const profile = BESTIARY_ANIMATION_PROFILES[entry.type];
    const animName = animMode === 'attack' ? profile.attackLabel : profile.idleLabel;
    const countersText = entry.recommendedDefenses
      .map((d) => DEFENSE_BLUEPRINTS[d].name)
      .join(' · ');

    const vulnMarkup = entry.vulnerabilities
      .map((item) => `<li>${item}</li>`)
      .join('');
    const tipsMarkup = entry.tacticalTips
      .map((item) => `<li>${item}</li>`)
      .join('');

    return `
      <article class="bestiary-entry domain-${entry.domain}" data-enemy-type="${entry.type}" data-anim-mode="${animMode}">
        <header class="bestiary-entry-head">
          <button
            type="button"
            class="bestiary-icon-box"
            data-stage-toggle="${entry.type}"
            aria-label="Toggle ${entry.name} idle and attack animation preview"
            title="Click to toggle idle / attack preview"
          >
            ${renderUnitSilhouetteSvg(entry.type, entry.domain)}
          </button>
          <div class="bestiary-title-group">
            <div class="bestiary-meta-line">
              <span class="domain-label domain-text-${entry.domain}">${domainTitle}</span>
              <span aria-hidden="true">·</span>
              <span>Wave ${entry.unlockWave}+</span>
              <span aria-hidden="true">·</span>
              <span>${entry.threatTier}</span>
            </div>
            <h3 class="bestiary-unit-name">${entry.name}</h3>
            <div class="bestiary-unit-class">${entry.classification} · <span class="bestiary-anim-name">${animName}</span></div>
          </div>
          <button
            type="button"
            class="bestiary-anim-btn ${animMode === 'attack' ? 'is-attacking' : ''}"
            data-toggle-unit-anim="${entry.type}"
            aria-pressed="${animMode === 'attack'}"
          >
            ${animMode === 'attack' ? 'Stop Attack' : 'Attack'}
          </button>
        </header>

        <p class="bestiary-behavior">${entry.behaviorSummary}</p>

        <dl class="bestiary-stats tabular">
          <div class="bestiary-stat">
            <dt>Hull HP</dt>
            <dd>${entry.archetype.baseHp}</dd>
          </div>
          <div class="bestiary-stat">
            <dt>Speed</dt>
            <dd>${entry.archetype.baseSpeed.toFixed(2)} m/s</dd>
          </div>
          <div class="bestiary-stat">
            <dt>Siege DMG</dt>
            <dd>${entry.archetype.baseDamage}</dd>
          </div>
          <div class="bestiary-stat">
            <dt>Bounty</dt>
            <dd>+${entry.archetype.rewardScrap} Scrap</dd>
          </div>
        </dl>

        <div class="bestiary-counter-row">
          <span class="bestiary-section-label">Effective Defenses</span>
          <span class="bestiary-counter-names">${countersText}</span>
        </div>

        <div class="bestiary-intel-grid">
          <div class="bestiary-intel-col">
            <div class="bestiary-section-label">Vulnerabilities</div>
            <ul class="bestiary-list">${vulnMarkup}</ul>
          </div>
          <div class="bestiary-intel-col">
            <div class="bestiary-section-label">Tactical Tips</div>
            <ul class="bestiary-list">${tipsMarkup}</ul>
          </div>
        </div>
      </article>
    `;
  }
}
