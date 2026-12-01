import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');

interface LeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  wave: number;
  kills: number;
  mode: 'solo' | 'coop';
  squadNames?: string[];
  createdAt: string;
}

const SEED_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    playerName: 'ValkyrieXR',
    score: 18450,
    wave: 11,
    kills: 186,
    mode: 'coop',
    squadNames: ['ValkyrieXR', 'AegisTwo'],
    createdAt: '2026-11-28T14:12:00.000Z',
  },
  {
    id: 'seed-2',
    playerName: 'KestrelPrime',
    score: 14200,
    wave: 9,
    kills: 142,
    mode: 'solo',
    createdAt: '2026-11-29T09:30:00.000Z',
  },
  {
    id: 'seed-3',
    playerName: 'BastionSquad',
    score: 11850,
    wave: 8,
    kills: 118,
    mode: 'coop',
    squadNames: ['BastionSquad', 'HarpoonOne'],
    createdAt: '2026-11-29T18:45:00.000Z',
  },
  {
    id: 'seed-4',
    playerName: 'AtlasHand',
    score: 9400,
    wave: 7,
    kills: 94,
    mode: 'solo',
    createdAt: '2026-11-30T03:15:00.000Z',
  },
  {
    id: 'seed-5',
    playerName: 'NovaSeeker',
    score: 7100,
    wave: 6,
    kills: 71,
    mode: 'solo',
    createdAt: '2026-11-30T16:20:00.000Z',
  },
  {
    id: 'seed-6',
    playerName: 'TideGuard',
    score: 5250,
    wave: 4,
    kills: 53,
    mode: 'coop',
    squadNames: ['TideGuard', 'SkyWatch'],
    createdAt: '2026-12-01T01:10:00.000Z',
  },
];

function ensureLeaderboardStore(): LeaderboardEntry[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LEADERBOARD_FILE)) {
    fs.writeFileSync(
      LEADERBOARD_FILE,
      JSON.stringify(SEED_LEADERBOARD, null, 2),
      'utf8'
    );
    return [...SEED_LEADERBOARD];
  }
  try {
    const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as LeaderboardEntry[];
  } catch {
    // Recover corrupted store
  }
  return [...SEED_LEADERBOARD];
}

function saveLeaderboardStore(entries: LeaderboardEntry[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(entries, null, 2), 'utf8');
}

function cleanName(raw: unknown, fallback = 'Commander'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 18);
  return cleaned || fallback;
}

const SQUAD_COLORS = ['#38bdf8', '#f59e0b', '#a78bfa', '#34d399'];

interface RoomPlayer {
  id: string;
  name: string;
  color: string;
  cursorX: number;
  cursorY: number;
  cursorZ: number;
  pinching: boolean;
  isHost: boolean;
  ws: WebSocket;
}

interface RoomTurret {
  id: string;
  type: 'pulse' | 'skylance' | 'mortar' | 'aegis';
  x: number;
  z: number;
  rotationY: number;
  ownerId: string;
  ownerName: string;
  ownerColor: string;
}

interface CoopRoom {
  roomCode: string;
  hostId: string;
  players: Map<string, RoomPlayer>;
  turrets: Map<string, RoomTurret>;
  upgrades: Record<
    'pulse' | 'skylance' | 'mortar' | 'aegis',
    { damage: number; fireRate: number; range: number }
  >;
  wave: number;
  waveActive: boolean;
  scrap: number;
  score: number;
  baseHp: number;
  kills: number;
}

function createRoomUpgrades(): CoopRoom['upgrades'] {
  return {
    pulse: { damage: 0, fireRate: 0, range: 0 },
    skylance: { damage: 0, fireRate: 0, range: 0 },
    mortar: { damage: 0, fireRate: 0, range: 0 },
    aegis: { damage: 0, fireRate: 0, range: 0 },
  };
}

const rooms = new Map<string, CoopRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `XR${Math.floor(10 + Math.random() * 89)}`;
}

function serializePlayers(room: CoopRoom) {
  return Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    cursorX: p.cursorX,
    cursorY: p.cursorY,
    cursorZ: p.cursorZ,
    pinching: p.pinching,
    isHost: p.id === room.hostId,
  }));
}

function broadcast(room: CoopRoom, payload: unknown, excludeId?: string): void {
  const data = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (excludeId && player.id === excludeId) continue;
    if (player.ws.readyState === 1) {
      player.ws.send(data);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  let leaderboard = ensureLeaderboardStore();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, leaderboardCount: leaderboard.length });
  });

  app.get('/api/leaderboard', (req, res) => {
    const mode = req.query.mode;
    let filtered = leaderboard;
    if (mode === 'solo' || mode === 'coop') {
      filtered = leaderboard.filter((e) => e.mode === mode);
    }
    const sorted = [...filtered]
      .sort((a, b) => b.score - a.score || b.wave - a.wave)
      .slice(0, 30);
    res.json({ entries: sorted });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const playerName = cleanName(body.playerName);
    const score = Math.max(0, Math.min(9999999, Math.round(Number(body.score) || 0)));
    const wave = Math.max(1, Math.min(999, Math.round(Number(body.wave) || 1)));
    const kills = Math.max(0, Math.min(99999, Math.round(Number(body.kills) || 0)));
    const mode: 'solo' | 'coop' = body.mode === 'coop' ? 'coop' : 'solo';
    const squadNames = Array.isArray(body.squadNames)
      ? body.squadNames.slice(0, 4).map((n) => cleanName(n))
      : undefined;

    const entry: LeaderboardEntry = {
      id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      playerName,
      score,
      wave,
      kills,
      mode,
      squadNames,
      createdAt: new Date().toISOString(),
    };

    leaderboard.push(entry);
    leaderboard.sort((a, b) => b.score - a.score || b.wave - a.wave);
    leaderboard = leaderboard.slice(0, 100);
    saveLeaderboardStore(leaderboard);

    const rank = leaderboard.findIndex((e) => e.id === entry.id) + 1;
    res.status(201).json({
      entry,
      rank,
      entries: leaderboard.slice(0, 30),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values()).map((room) => {
      const host = room.players.get(room.hostId);
      return {
        roomCode: room.roomCode,
        hostName: host?.name ?? 'Commander',
        playerCount: room.players.size,
        maxPlayers: 4,
        wave: room.wave,
        status: room.waveActive ? 'playing' : 'lobby',
      };
    });
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = `p-${Math.random().toString(36).slice(2, 9)}`;
    let currentRoomCode: string | null = null;

    const detachFromRoom = () => {
      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      currentRoomCode = null;
      if (!room) return;
      room.players.delete(playerId);
      if (room.players.size === 0) {
        rooms.delete(room.roomCode);
        return;
      }
      if (room.hostId === playerId) {
        const nextHost = room.players.values().next().value;
        if (nextHost) {
          room.hostId = nextHost.id;
          nextHost.isHost = true;
        }
      }
      broadcast(room, {
        type: 'room_players',
        players: serializePlayers(room),
        hostId: room.hostId,
      });
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'create_room') {
        detachFromRoom();
        const code = generateRoomCode();
        const name = cleanName(msg.playerName);
        const room: CoopRoom = {
          roomCode: code,
          hostId: playerId,
          players: new Map(),
          turrets: new Map(),
          upgrades: createRoomUpgrades(),
          wave: 0,
          waveActive: false,
          scrap: 260,
          score: 0,
          baseHp: 100,
          kills: 0,
        };
        room.players.set(playerId, {
          id: playerId,
          name,
          color: SQUAD_COLORS[0],
          cursorX: 0,
          cursorY: 0.9,
          cursorZ: -1.35,
          pinching: false,
          isHost: true,
          ws,
        });
        rooms.set(code, room);
        currentRoomCode = code;
        ws.send(
          JSON.stringify({
            type: 'room_joined',
            roomCode: code,
            playerId,
            isHost: true,
            players: serializePlayers(room),
            wave: room.wave,
            scrap: room.scrap,
            score: room.score,
            baseHp: room.baseHp,
            turrets: [],
            upgrades: room.upgrades,
          })
        );
        return;
      }

      if (type === 'join_room') {
        const code = String(msg.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${code} not found.` }));
          return;
        }
        if (room.players.size >= 4) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${code} is full.` }));
          return;
        }
        detachFromRoom();
        const name = cleanName(msg.playerName);
        const color = SQUAD_COLORS[room.players.size % SQUAD_COLORS.length];
        room.players.set(playerId, {
          id: playerId,
          name,
          color,
          cursorX: 0,
          cursorY: 0.9,
          cursorZ: -1.35,
          pinching: false,
          isHost: false,
          ws,
        });
        currentRoomCode = code;
        ws.send(
          JSON.stringify({
            type: 'room_joined',
            roomCode: code,
            playerId,
            isHost: false,
            players: serializePlayers(room),
            wave: room.wave,
            scrap: room.scrap,
            score: room.score,
            baseHp: room.baseHp,
            turrets: Array.from(room.turrets.values()),
            upgrades: room.upgrades,
          })
        );
        broadcast(
          room,
          {
            type: 'room_players',
            players: serializePlayers(room),
            hostId: room.hostId,
          },
          playerId
        );
        return;
      }

      if (type === 'leave_room') {
        detachFromRoom();
        return;
      }

      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player) return;

      if (type === 'turret_placed') {
        const t = msg.turret as RoomTurret | undefined;
        if (!t || !t.id || room.turrets.has(t.id)) return;
        const safeTurret: RoomTurret = {
          id: String(t.id),
          type: t.type,
          x: Number(t.x) || 0,
          z: Number(t.z) || 0,
          rotationY: Number(t.rotationY) || 0,
          ownerId: player.id,
          ownerName: player.name,
          ownerColor: player.color,
        };
        room.turrets.set(safeTurret.id, safeTurret);
        if (typeof msg.scrap === 'number') {
          room.scrap = Math.max(0, Math.round(msg.scrap));
        }
        broadcast(room, {
          type: 'turret_placed',
          turret: safeTurret,
          scrap: room.scrap,
        });
      } else if (type === 'turret_moved') {
        const id = String(msg.id || '');
        const existing = room.turrets.get(id);
        if (!existing) return;
        existing.x = Number(msg.x) || existing.x;
        existing.z = Number(msg.z) || existing.z;
        existing.rotationY = Number(msg.rotationY) || existing.rotationY;
        broadcast(
          room,
          {
            type: 'turret_moved',
            id,
            x: existing.x,
            z: existing.z,
            rotationY: existing.rotationY,
          },
          playerId
        );
      } else if (type === 'turret_removed') {
        const id = String(msg.id || '');
        if (!room.turrets.delete(id)) return;
        if (typeof msg.scrap === 'number') {
          room.scrap = Math.max(0, Math.round(msg.scrap));
        }
        broadcast(room, {
          type: 'turret_removed',
          id,
          scrap: room.scrap,
        });
      } else if (type === 'turret_upgraded') {
        const defenseType = msg.defenseType as keyof CoopRoom['upgrades'];
        const stat = msg.stat as 'damage' | 'fireRate' | 'range';
        if (
          room.upgrades[defenseType] &&
          (stat === 'damage' || stat === 'fireRate' || stat === 'range')
        ) {
          const tier = Math.max(0, Math.min(3, Math.round(Number(msg.tier) || 0)));
          room.upgrades[defenseType][stat] = tier;
          if (typeof msg.scrap === 'number') {
            room.scrap = Math.max(0, Math.round(msg.scrap));
          }
          broadcast(
            room,
            {
              type: 'turret_upgraded',
              defenseType,
              stat,
              tier,
              scrap: room.scrap,
              playerName: player.name,
            },
            playerId
          );
        }
      } else if (type === 'wave_started') {
        const wave = Math.max(1, Math.round(Number(msg.wave) || 1));
        room.wave = wave;
        room.waveActive = true;
        broadcast(room, { type: 'wave_started', wave }, playerId);
      } else if (type === 'cursor_update') {
        player.cursorX = Number(msg.x) || 0;
        player.cursorY = Number(msg.y) || 0.9;
        player.cursorZ = Number(msg.z) || -1.35;
        player.pinching = Boolean(msg.pinching);
        broadcast(
          room,
          {
            type: 'cursor_update',
            playerId,
            x: player.cursorX,
            y: player.cursorY,
            z: player.cursorZ,
            pinching: player.pinching,
          },
          playerId
        );
      } else if (type === 'pulse_triggered') {
        broadcast(room, { type: 'pulse_triggered', playerId }, playerId);
      } else if (type === 'state_sync' && room.hostId === playerId) {
        room.wave = Math.max(0, Math.round(Number(msg.wave) || room.wave));
        room.scrap = Math.max(0, Math.round(Number(msg.scrap) || 0));
        room.score = Math.max(0, Math.round(Number(msg.score) || 0));
        room.baseHp = Math.max(0, Math.round(Number(msg.baseHp) || 0));
        room.kills = Math.max(0, Math.round(Number(msg.kills) || 0));
        room.waveActive = Boolean(msg.waveActive);
        broadcast(
          room,
          {
            type: 'state_sync',
            wave: room.wave,
            scrap: room.scrap,
            score: room.score,
            baseHp: room.baseHp,
            kills: room.kills,
            waveActive: room.waveActive,
          },
          playerId
        );
      }
    });

    ws.on('close', detachFromRoom);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const viteModule = await import('vite');
    const vite = await viteModule.createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aegis Bastion XR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
