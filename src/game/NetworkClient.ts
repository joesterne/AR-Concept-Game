import type {
  CoopPlayerInfo,
  CoopRoomSummary,
  DefenseType,
  LeaderboardEntry,
  TurretUpgradeState,
  UpgradeStat,
} from './types';

export type CoopEvent =
  | { type: 'room_joined'; roomCode: string; playerId: string; isHost: boolean; players: CoopPlayerInfo[]; wave: number; scrap: number; score: number; baseHp: number; turrets: Array<{ id: string; type: DefenseType; x: number; z: number; rotationY: number; ownerId: string; ownerName: string; ownerColor: string }>; upgrades?: TurretUpgradeState }
  | { type: 'room_players'; players: CoopPlayerInfo[]; hostId: string }
  | { type: 'turret_placed'; turret: { id: string; type: DefenseType; x: number; z: number; rotationY: number; ownerId: string; ownerName: string; ownerColor: string }; scrap?: number }
  | { type: 'turret_moved'; id: string; x: number; z: number; rotationY: number }
  | { type: 'turret_removed'; id: string; scrap?: number }
  | { type: 'turret_upgraded'; defenseType: DefenseType; stat: UpgradeStat; tier: number; scrap?: number; playerName?: string }
  | { type: 'wave_started'; wave: number }
  | { type: 'cursor_update'; playerId: string; x: number; y: number; z: number; pinching: boolean }
  | { type: 'pulse_triggered'; playerId: string }
  | { type: 'state_sync'; wave: number; scrap: number; score: number; baseHp: number; kills: number; waveActive: boolean }
  | { type: 'error'; message: string };

export class NetworkClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private lastRoomCode: string | null = null;
  private lastPlayerName = 'Commander';
  public playerId: string | null = null;
  public roomCode: string | null = null;
  public onEvent: ((event: CoopEvent) => void) | null = null;
  public onConnectionChange: ((connected: boolean) => void) | null = null;

  public async fetchLeaderboard(
    mode: 'all' | 'solo' | 'coop' = 'all'
  ): Promise<LeaderboardEntry[]> {
    const res = await fetch(`/api/leaderboard?mode=${encodeURIComponent(mode)}`);
    if (!res.ok) throw new Error('Failed to load leaderboard');
    const data = (await res.json()) as { entries: LeaderboardEntry[] };
    return data.entries;
  }

  public async submitScore(payload: {
    playerName: string;
    score: number;
    wave: number;
    kills: number;
    mode: 'solo' | 'coop';
    squadNames?: string[];
  }): Promise<{ entry: LeaderboardEntry; rank: number; entries: LeaderboardEntry[] }> {
    const res = await fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Failed to submit score');
    return (await res.json()) as {
      entry: LeaderboardEntry;
      rank: number;
      entries: LeaderboardEntry[];
    };
  }

  public async fetchRooms(): Promise<CoopRoomSummary[]> {
    const res = await fetch('/api/rooms');
    if (!res.ok) throw new Error('Failed to load co-op rooms');
    const data = (await res.json()) as { rooms: CoopRoomSummary[] };
    return data.rooms;
  }

  private ensureSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.ws);
    }
    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      this.ws = socket;

      socket.onopen = () => {
        this.onConnectionChange?.(true);
        resolve(socket);
      };

      socket.onerror = () => {
        reject(new Error('WebSocket connection failed'));
      };

      socket.onclose = () => {
        this.onConnectionChange?.(false);
        if (this.lastRoomCode && !this.reconnectTimer) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            if (this.lastRoomCode) {
              void this.joinRoom(this.lastRoomCode, this.lastPlayerName).catch(
                () => {}
              );
            }
          }, 2000);
        }
      };

      socket.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as CoopEvent;
          if (parsed.type === 'room_joined') {
            this.playerId = parsed.playerId;
            this.roomCode = parsed.roomCode;
            this.lastRoomCode = parsed.roomCode;
          }
          this.onEvent?.(parsed);
        } catch {
          // Ignore malformed frame
        }
      };
    });
  }

  public async createRoom(playerName: string): Promise<void> {
    this.lastPlayerName = playerName;
    const ws = await this.ensureSocket();
    ws.send(JSON.stringify({ type: 'create_room', playerName }));
  }

  public async joinRoom(roomCode: string, playerName: string): Promise<void> {
    this.lastPlayerName = playerName;
    const ws = await this.ensureSocket();
    ws.send(
      JSON.stringify({
        type: 'join_room',
        roomCode: roomCode.trim().toUpperCase(),
        playerName,
      })
    );
  }

  public leaveRoom(): void {
    this.lastRoomCode = null;
    this.roomCode = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
    this.ws?.close();
    this.ws = null;
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }
}
