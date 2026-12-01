# Aegis Bastion XR

**Aegis Bastion XR** is a mixed reality tabletop base-defense game built with **XR Blocks**, **Three.js**, **Vanilla TypeScript**, and an **Express + WebSocket** backend. Place, grab, and reposition automated defenses around a floating coastal citadel using WebXR hand tracking, Meta Quest 3 Touch Plus controllers, or desktop controls to hold back escalating waves of **Land**, **Air**, and **Sea** hostiles.

---

## Key Features

- **Mixed Reality Tabletop & Hand Manipulation**: Grab, move, and rotate defense turrets directly on Bastion Island via WebXR hand tracking (`xb.Script` manipulation) or mouse drag, and reposition/scale the entire tabletop arena in passthrough MR.
- **Meta Quest 3 & Android XR Ready**: Configured for `immersive-ar` (`local-floor`, `hand-tracking`, optional `plane-detection` for snapping the arena onto real tables/desks) with automatic VR fallback, Quest 3 Touch Plus thumbstick/button bindings, haptic feedback, and a floating spatial **AEGIS COMMAND** card.
- **Multi-Domain Tactical Combat**:
  - **Land**: Causeway raiders and heavy siege walkers.
  - **Sea**: Fast coastal skiffs and broadside ironclads.
  - **Air**: High-speed flank rotorcraft and heavy payload bombers.
- **Scaling Wave Difficulty**: Wave 1 opens on Land, Wave 2 unlocks Sea, Wave 3 unlocks Air, and higher waves scale enemy count, hull HP, speed multipliers, and multi-domain combinations.
- **Interactive Enemy Bestiary (2D + 3D Spatial Preview)**:
  - Domain filters (`All`, `Land`, `Air`, `Sea`), vulnerabilities, counter-defense recommendations, and tactical tips.
  - Reusable **Idle & Attack Animation Library** (`src/game/bestiaryAnimations.ts`) with global **Subtle Idle / Attack Preview** and per-card toggles in the 2D modal, plus a floating 3D holographic pedestal card (`ENEMY BESTIARY · MR PREVIEW`) inside XR.
- **Cooperative Multiplayer (Up to 4 Players)**: Real-time WebSocket squad rooms (`ABCD`-style 4-character room codes) with synchronized turret placement/movement, shared scrap & wave triggers, live squad beacons/cursors, and host migration.
- **Global Leaderboard**: Persistent Solo & Co-op high scores stored via `/api/leaderboard` (`data/leaderboard.json`).

---

## Defense Blueprints

| Defense | Hotkey | Cost | Target Domains | Tactical Role |
| --- | --- | --- | --- | --- |
| **Pulse Cannon** | `1` | 50 Scrap | Land, Sea | Rapid-fire kinetic turret for thinning packs |
| **Sky-Lance AA** | `2` | 75 Scrap | Air, Land | Long-range tracking interceptor against flyers |
| **Harpoon Mortar** | `3` | 90 Scrap | Sea, Land | Heavy splash artillery for armored ships & walkers |
| **Aegis Pylon** | `4` | 65 Scrap | Land, Air, Sea | Area slow field & all-domain pulse emitter |

---

## Enemy Classes

| Unit | Domain | Unlock Wave | Archetype |
| --- | --- | --- | --- |
| **Dune Scuttler** | Land | Wave 1+ | Fast swarm raider advancing down island causeways |
| **Siege Walker** | Land | Wave 4+ | Heavy armored mech halting at medium range to bombard |
| **Coast Skiff** | Sea | Wave 2+ | Agile patrol boat flanking across outer water lanes |
| **Leviathan Ironclad** | Sea | Wave 6+ | Heavy dreadnought delivering long-range broadsides |
| **Viper Drone** | Air | Wave 3+ | Spiral-path rotorcraft bypassing ground-only defenses |
| **Zeppelin Bomber** | Air | Wave 5+ | High-altitude airship dropping heavy siege payloads |

---

## Controls

### Meta Quest 3 / WebXR
- **Trigger / Hand Pinch on Island**: Place selected defense blueprint
- **Grab Turret**: Drag & rotate turret position on Bastion Island
- **Pinch / Trigger on Enemy**: Direct kinetic zap damage
- **Grip (Squeeze)**: Grab and reposition the entire Bastion tabletop in your room
- **Left/Right Thumbstick**: Rotate island yaw & adjust elevation
- **A / X Button**: Cycle defense blueprint
- **B / Y Button**: Launch next wave or trigger **Orbital Pulse** when charged
- **Spatial Card (`AEGIS COMMAND`)**: Quick access to **Snap Table**, **Recenter**, **Sell**, and **Enemy Bestiary**

### Desktop & XR Simulator
- **Click Island**: Place selected turret
- **Drag Turret**: Reposition on island
- **Click Enemy**: Kinetic zap
- **`1` – `4`**: Select defense blueprint
- **`Space`**: Launch next wave (or trigger Orbital Pulse during active wave)
- **`E`**: Trigger Orbital Pulse (when 100% charged)
- **`A` / `D` or `←` / `→`**: Orbit overview camera
- **`B`**: Toggle Enemy Bestiary
- **`P` / `Esc`**: Pause / close active modal
- **`Delete` / `Backspace`**: Sell selected turret

---

## Tech Stack

- **3D & WebXR**: `xrblocks` (`~0.25.0`), `three` (`~0.186.0`), `@pmndrs/uikit`, `lit`
- **Language & Build**: TypeScript, Vite (`vite@^8.3.0`)
- **Backend**: Express (`^5.3.0`) + `ws` (`^8.23.1`) WebSocket server (`server.ts`)
- **Testing**: Node built-in test runner via `tsx` (`src/game/rules.test.ts`)

---

## Project Structure

```text
.
├── index.html                  # App entry & metadata
├── metadata.json               # App title & description
├── package.json                # Dependencies & scripts
├── server.ts                   # Express API, leaderboard persistence & WebSocket co-op server
└── src/
    ├── index.ts                # XR Blocks initialization & device/Quest 3 options
    ├── index.css               # HUD, modal, and Bestiary SVG animation styles
    ├── game/
    │   ├── BastionScene.ts     # Core xb.Script 3D scene, combat loop, Quest XR & Spatial Bestiary
    │   ├── NetworkClient.ts    # WebSocket co-op client & leaderboard API wrapper
    │   ├── audio.ts            # Procedural Web Audio synthesizer for shots, waves & UI cues
    │   ├── bestiary.ts         # Bestiary data, vulnerabilities, counter defenses & tips
    │   ├── bestiaryAnimations.ts # Idle & attack pose evaluators for 2D & 3D bestiary previews
    │   ├── models.ts           # Procedural Three.js island, turrets, enemies & beacons
    │   ├── rules.ts            # Pure game math, wave scaling, placement & XR placement helpers
    │   ├── rules.test.ts       # Unit tests for rules, bestiary & animation evaluators
    │   ├── textures.ts         # Procedural canvas textures
    │   └── types.ts            # Shared TypeScript interfaces & types
    └── ui/
        ├── GameShell.ts        # Title screen, tactical HUD, Co-op & Leaderboard modals
        └── BestiaryModal.ts    # Interactive Enemy Bestiary modal with idle/attack toggles
```

---

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Start the development server** (serves Vite + Express API + WebSocket on port `3000`)
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser (or launch via Meta Quest Browser over HTTPS for passthrough XR).

3. **Run unit tests**
   ```bash
   npx --yes tsx --test src/game/rules.test.ts
   ```

4. **Type-check and build for production**
   ```bash
   npm run lint
   npm run build
   npm start
   ```

---

## Server Endpoints

- `GET /api/health` — Server health, active room count, and leaderboard entry count
- `GET /api/leaderboard?mode=all|solo|coop` — Top 30 ranked runs
- `POST /api/leaderboard` — Submit a completed run score
- `GET /api/rooms` — List active co-op rooms (`maxPlayers: 4`)
- `WS /ws` — WebSocket endpoint for room creation, joining, turret sync, wave sync, and cursor/pinch presence
