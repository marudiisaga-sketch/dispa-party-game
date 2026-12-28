import Peer, { type DataConnection } from 'peerjs';
import type {
  ActionResult,
  DaifugoSettings,
  DrawQuizSettings,
  DrawStroke,
  GameId,
  NgWordSettings,
  ProfilePayload,
  RoomState,
  UnanimousSettings,
  WerewolfSettings,
  WordWolfSettings,
} from '../shared/types';
import { RoomManager, type InternalRoom } from '../server/roomManager';

type EventHandler = (...args: any[]) => void;

interface WireEmitMessage {
  type: 'emit';
  reqId?: string;
  event: string;
  args: unknown[];
}

interface WireAckMessage {
  type: 'ack';
  reqId: string;
  res: unknown;
}

interface WireStateMessage {
  type: 'room:state';
  state: RoomState;
}

type WireMessage = WireEmitMessage | WireAckMessage | WireStateMessage;

const PEER_PREFIX = 'dispa-party-v1-room-';

const PEER_OPTIONS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

/**
 * Socket.IO 互換のインターフェースを持つ P2P（PeerJS / WebRTC）通信クライアント。
 * - 「部屋を作る」人（ホスト）のブラウザ内で RoomManager を稼働させ、
 *   他の参加者は PeerJS 経由でホストの RoomManager に接続してリアルタイム同期します。
 * - 静的サイト（GitHub Pages 等）だけで完全無料でクラウド稼働できます。
 */
export class P2PSocketClient {
  public connected = true;

  private listeners = new Map<string, Set<EventHandler>>();
  private mode: 'idle' | 'host' | 'guest' = 'idle';

  // Host state
  private hostPeer: Peer | null = null;
  private roomManager: RoomManager | null = null;
  private hostConnections = new Map<string, DataConnection>(); // socketId -> conn
  private timerInterval: number | null = null;
  private sweepInterval: number | null = null;

  // Guest state
  private guestPeer: Peer | null = null;
  private guestConn: DataConnection | null = null;
  private pendingAcks = new Map<string, (res: any) => void>();
  private reqSeq = 1;

  on(event: string, fn: EventHandler): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(fn);
    return this;
  }

  off(event: string, fn: EventHandler): this {
    this.listeners.get(event)?.delete(fn);
    return this;
  }

  private triggerLocal(event: string, ...args: any[]): void {
    this.listeners.get(event)?.forEach((fn) => {
      try {
        fn(...args);
      } catch {
        // ignore listener errors
      }
    });
  }

  emit(event: string, ...rawArgs: any[]): this {
    let cb: ((res: any) => void) | undefined;
    const args = [...rawArgs];
    if (args.length > 0 && typeof args[args.length - 1] === 'function') {
      cb = args.pop();
    }

    if (event === 'room:create') {
      void this.handleCreateRoom(args[0] as ProfilePayload, cb);
      return this;
    }

    if (event === 'room:join') {
      void this.handleJoinRoom(
        args[0] as { code: string; profile: ProfilePayload },
        cb
      );
      return this;
    }

    if (event === 'room:rejoin') {
      // P2P モードではページ再読み込み時はホスト/ゲストのセッション再接続はせず新規参加にする
      cb?.({ ok: false, error: '再接続できませんでした。' });
      return this;
    }

    if (event === 'room:leave') {
      this.handleLeaveRoom(cb);
      return this;
    }

    if (this.mode === 'host' && this.roomManager) {
      this.dispatchOnHost('host-local', event, args, cb);
      return this;
    }

    if (this.mode === 'guest' && this.guestConn && this.guestConn.open) {
      const reqId = cb ? `req_${this.reqSeq++}` : undefined;
      if (reqId && cb) {
        this.pendingAcks.set(reqId, cb);
        window.setTimeout(() => {
          const pending = this.pendingAcks.get(reqId);
          if (pending) {
            this.pendingAcks.delete(reqId);
            pending({ ok: false, error: 'ホストからの応答がタイムアウトしました。' });
          }
        }, 8000);
      }
      const msg: WireEmitMessage = { type: 'emit', reqId, event, args };
      this.guestConn.send(msg);
      return this;
    }

    cb?.({ ok: false, error: 'ルームに接続されていません。' });
    return this;
  }

  private cleanupAll(): void {
    if (this.timerInterval !== null) {
      window.clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.sweepInterval !== null) {
      window.clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
    this.hostConnections.forEach((conn) => {
      try {
        conn.close();
      } catch {
        // ignore
      }
    });
    this.hostConnections.clear();

    if (this.hostPeer) {
      try {
        this.hostPeer.destroy();
      } catch {
        // ignore
      }
      this.hostPeer = null;
    }
    if (this.guestConn) {
      try {
        this.guestConn.close();
      } catch {
        // ignore
      }
      this.guestConn = null;
    }
    if (this.guestPeer) {
      try {
        this.guestPeer.destroy();
      } catch {
        // ignore
      }
      this.guestPeer = null;
    }
    this.pendingAcks.clear();
    this.roomManager = null;
    this.mode = 'idle';
  }

  private async openPeerWithCode(code: string): Promise<Peer> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(`${PEER_PREFIX}${code}`, PEER_OPTIONS);
      const timer = window.setTimeout(() => {
        peer.destroy();
        reject(new Error('P2Pサーバーへの接続がタイムアウトしました。'));
      }, 12000);

      peer.once('open', () => {
        window.clearTimeout(timer);
        resolve(peer);
      });
      peer.once('error', (err: any) => {
        window.clearTimeout(timer);
        peer.destroy();
        reject(err);
      });
    });
  }

  private async handleCreateRoom(
    profile: ProfilePayload,
    cb?: (res: ActionResult<RoomState>) => void
  ): Promise<void> {
    if (!profile?.sessionId) {
      cb?.({ ok: false, error: 'セッション情報が不正です。' });
      return;
    }

    this.cleanupAll();

    const manager = new RoomManager();
    let peer: Peer | null = null;
    let room: InternalRoom | null = null;

    // 4桁番号が偶然被った場合は最大5回まで自動で別の番号で再試行
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidateRoom = manager.createRoom('host-local', profile);
      try {
        peer = await this.openPeerWithCode(candidateRoom.code);
        room = candidateRoom;
        break;
      } catch (err: any) {
        manager.leaveBySocket('host-local');
        if (err?.type === 'unavailable-id') {
          continue;
        }
        cb?.({
          ok: false,
          error:
            '通信サーバーへの接続に失敗しました。少し待ってからもう一度お試しください。',
        });
        return;
      }
    }

    if (!peer || !room) {
      cb?.({ ok: false, error: 'ルーム番号の発行に失敗しました。もう一度お試しください。' });
      return;
    }

    this.mode = 'host';
    this.hostPeer = peer;
    this.roomManager = manager;

    peer.on('connection', (conn) => {
      const guestSocketId = `guest-${conn.peer}-${Math.random().toString(36).slice(2, 6)}`;
      this.hostConnections.set(guestSocketId, conn);

      conn.on('data', (raw) => {
        const msg = raw as WireMessage;
        if (msg?.type === 'emit') {
          this.dispatchOnHost(guestSocketId, msg.event, msg.args ?? [], (res) => {
            if (msg.reqId && conn.open) {
              const ack: WireAckMessage = { type: 'ack', reqId: msg.reqId, res };
              conn.send(ack);
            }
          });
        }
      });

      const handleClose = () => {
        this.hostConnections.delete(guestSocketId);
        if (this.roomManager) {
          const updated = this.roomManager.handleDisconnect(guestSocketId);
          if (updated) this.broadcastRoom(updated);
        }
      };

      conn.on('close', handleClose);
      conn.on('error', handleClose);
    });

    this.timerInterval = window.setInterval(() => {
      if (!this.roomManager) return;
      const updated = this.roomManager.tickTimers();
      for (const r of updated) this.broadcastRoom(r);
    }, 1000);

    this.sweepInterval = window.setInterval(() => {
      if (!this.roomManager) return;
      const updated = this.roomManager.sweep();
      for (const r of updated) this.broadcastRoom(r);
    }, 15000);

    const state = manager.serializeRoomForPlayer(room, profile.sessionId);
    this.triggerLocal('room:state', state);
    cb?.({ ok: true, data: state });
  }

  private async handleJoinRoom(
    payload: { code: string; profile: ProfilePayload },
    cb?: (res: ActionResult<RoomState>) => void
  ): Promise<void> {
    const code = String(payload?.code || '').trim();
    if (!code || !payload?.profile?.sessionId) {
      cb?.({ ok: false, error: 'ルーム番号とニックネームを入力してください。' });
      return;
    }

    this.cleanupAll();

    try {
      const peer = await new Promise<Peer>((resolve, reject) => {
        const p = new Peer(PEER_OPTIONS);
        const timer = window.setTimeout(() => {
          p.destroy();
          reject(new Error('timeout'));
        }, 12000);
        p.once('open', () => {
          window.clearTimeout(timer);
          resolve(p);
        });
        p.once('error', (err) => {
          window.clearTimeout(timer);
          p.destroy();
          reject(err);
        });
      });

      const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(
            new Error(
              '部屋が見つからないか接続できませんでした。ルーム番号とホストが画面を開いているか確認してください。'
            )
          );
        }, 12000);

        conn.once('open', () => {
          window.clearTimeout(timer);
          resolve();
        });
        conn.once('error', (err) => {
          window.clearTimeout(timer);
          reject(err);
        });
        peer.once('error', (err: any) => {
          if (err?.type === 'peer-unavailable') {
            window.clearTimeout(timer);
            reject(
              new Error(
                'そのルーム番号は見つかりませんでした。番号を確認してください。'
              )
            );
          }
        });
      });

      this.mode = 'guest';
      this.guestPeer = peer;
      this.guestConn = conn;

      conn.on('data', (raw) => {
        const msg = raw as WireMessage;
        if (msg?.type === 'room:state') {
          this.triggerLocal('room:state', msg.state);
        } else if (msg?.type === 'ack' && msg.reqId) {
          const resolver = this.pendingAcks.get(msg.reqId);
          if (resolver) {
            this.pendingAcks.delete(msg.reqId);
            resolver(msg.res);
          }
        }
      });

      conn.on('close', () => {
        for (const resolver of this.pendingAcks.values()) {
          resolver({ ok: false, error: 'ホストとの接続が切れました。' });
        }
        this.pendingAcks.clear();
        if (this.mode === 'guest') {
          this.triggerLocal('host:disconnected');
        }
      });

      // ホストの RoomManager へ join を送信
      const reqId = `req_${this.reqSeq++}`;
      const joinRes = await new Promise<ActionResult<RoomState>>((resolve) => {
        this.pendingAcks.set(reqId, resolve);
        window.setTimeout(() => {
          if (this.pendingAcks.has(reqId)) {
            this.pendingAcks.delete(reqId);
            resolve({ ok: false, error: '入室応答がタイムアウトしました。' });
          }
        }, 8000);
        const msg: WireEmitMessage = {
          type: 'emit',
          reqId,
          event: 'room:join',
          args: [payload],
        };
        conn.send(msg);
      });

      if (!joinRes?.ok) {
        this.cleanupAll();
        cb?.(joinRes || { ok: false, error: '入室に失敗しました。' });
        return;
      }

      cb?.(joinRes);
    } catch (err: any) {
      this.cleanupAll();
      cb?.({
        ok: false,
        error:
          err?.message ||
          '部屋への接続に失敗しました。番号を確認してもう一度お試しください。',
      });
    }
  }

  private handleLeaveRoom(cb?: (res: ActionResult) => void): void {
    if (this.mode === 'guest' && this.guestConn?.open) {
      try {
        const msg: WireEmitMessage = { type: 'emit', event: 'room:leave', args: [] };
        this.guestConn.send(msg);
      } catch {
        // ignore
      }
    }
    this.cleanupAll();
    cb?.({ ok: true });
  }

  private broadcastRoom(room: InternalRoom): void {
    if (!this.roomManager) return;
    for (const player of room.players) {
      if (!player.connected || !player.socketId) continue;
      const state = this.roomManager.serializeRoomForPlayer(room, player.id);
      if (player.socketId === 'host-local') {
        this.triggerLocal('room:state', state);
      } else {
        const conn = this.hostConnections.get(player.socketId);
        if (conn && conn.open) {
          const msg: WireStateMessage = { type: 'room:state', state };
          conn.send(msg);
        }
      }
    }
  }

  private finishResult(
    result: { room?: InternalRoom; error?: string },
    cb?: (res: ActionResult) => void
  ): void {
    if (result.error || !result.room) {
      cb?.({ ok: false, error: result.error });
      return;
    }
    this.broadcastRoom(result.room);
    cb?.({ ok: true });
  }

  private dispatchOnHost(
    socketId: string,
    event: string,
    args: any[],
    cb?: (res: any) => void
  ): void {
    const rm = this.roomManager;
    if (!rm) {
      cb?.({ ok: false, error: 'ホストが初期化されていません。' });
      return;
    }

    switch (event) {
      case 'room:join': {
        const payload = args[0] as { code: string; profile: ProfilePayload };
        const res = rm.joinRoom(socketId, payload.code, payload.profile);
        if (res.error || !res.room) {
          cb?.({ ok: false, error: res.error || '入室に失敗しました。' });
          return;
        }
        this.broadcastRoom(res.room);
        cb?.({
          ok: true,
          data: rm.serializeRoomForPlayer(res.room, payload.profile.sessionId),
        });
        return;
      }
      case 'room:leave': {
        const updated = rm.leaveBySocket(socketId);
        if (updated) this.broadcastRoom(updated);
        cb?.({ ok: true });
        return;
      }
      case 'profile:update': {
        const updated = rm.updateProfile(socketId, args[0] as ProfilePayload);
        if (updated) this.broadcastRoom(updated);
        return;
      }
      case 'lobby:selectGame':
        this.finishResult(rm.selectGame(socketId, args[0] as GameId), cb);
        return;
      case 'unanimous:updateSettings':
        this.finishResult(
          rm.updateUnanimousSettings(socketId, args[0] as Partial<UnanimousSettings>),
          cb
        );
        return;
      case 'ngWord:updateSettings':
        this.finishResult(
          rm.updateNgWordSettings(socketId, args[0] as Partial<NgWordSettings>),
          cb
        );
        return;
      case 'wordWolf:updateSettings':
        this.finishResult(
          rm.updateWordWolfSettings(socketId, args[0] as Partial<WordWolfSettings>),
          cb
        );
        return;
      case 'drawQuiz:updateSettings':
        this.finishResult(
          rm.updateDrawQuizSettings(socketId, args[0] as Partial<DrawQuizSettings>),
          cb
        );
        return;
      case 'werewolf:updateSettings':
        this.finishResult(
          rm.updateWerewolfSettings(socketId, args[0] as Partial<WerewolfSettings>),
          cb
        );
        return;
      case 'daifugo:updateSettings':
        this.finishResult(
          rm.updateDaifugoSettings(socketId, args[0] as Partial<DaifugoSettings>),
          cb
        );
        return;
      case 'game:start':
        this.finishResult(rm.startGame(socketId, args[0]?.customPrompt), cb);
        return;
      case 'unanimous:submit':
        this.finishResult(rm.submitAnswer(socketId, args[0] as string), cb);
        return;
      case 'unanimous:cancel':
        this.finishResult(rm.cancelAnswer(socketId), cb);
        return;
      case 'unanimous:reveal':
        this.finishResult(rm.forceReveal(socketId), cb);
        return;
      case 'unanimous:verdict':
        this.finishResult(
          rm.setVerdict(socketId, args[0] as 'matched' | 'mismatched'),
          cb
        );
        return;
      case 'unanimous:next':
        this.finishResult(rm.nextRound(socketId, args[0]?.customPrompt), cb);
        return;
      case 'unanimous:skip':
        this.finishResult(rm.skipCurrentPrompt(socketId, args[0]?.customPrompt), cb);
        return;
      case 'ngWord:submitCustom':
        this.finishResult(rm.submitNgWordCustom(socketId, args[0] as string), cb);
        return;
      case 'ngWord:forceStart':
        this.finishResult(rm.forceStartNgWord(socketId), cb);
        return;
      case 'ngWord:toggleEliminate':
        this.finishResult(rm.toggleNgEliminate(socketId, args[0] as string), cb);
        return;
      case 'ngWord:changeTopic':
        this.finishResult(rm.changeNgWordTopic(socketId), cb);
        return;
      case 'ngWord:finish':
        this.finishResult(rm.finishNgWord(socketId), cb);
        return;
      case 'wordWolf:extend':
        this.finishResult(rm.extendWordWolf(socketId, args[0] as number), cb);
        return;
      case 'wordWolf:togglePause':
        this.finishResult(rm.toggleWordWolfPause(socketId), cb);
        return;
      case 'wordWolf:startVoting':
        this.finishResult(rm.startWordWolfVoting(socketId), cb);
        return;
      case 'wordWolf:vote':
        this.finishResult(rm.voteWordWolf(socketId, args[0] as string), cb);
        return;
      case 'wordWolf:forceTally':
        this.finishResult(rm.forceTallyWordWolf(socketId), cb);
        return;
      case 'drawQuiz:selectWord':
        this.finishResult(rm.selectDrawQuizWord(socketId, args[0] as string), cb);
        return;
      case 'drawQuiz:stroke': {
        const updated = rm.addDrawQuizStroke(socketId, args[0] as DrawStroke);
        if (updated) this.broadcastRoom(updated);
        return;
      }
      case 'drawQuiz:undo':
        this.finishResult(rm.undoDrawQuizStroke(socketId), cb);
        return;
      case 'drawQuiz:clear':
        this.finishResult(rm.clearDrawQuizCanvas(socketId), cb);
        return;
      case 'drawQuiz:guess':
        this.finishResult(rm.submitDrawQuizGuess(socketId, args[0] as string), cb);
        return;
      case 'drawQuiz:skipTurn':
        this.finishResult(rm.skipDrawQuizTurn(socketId), cb);
        return;
      case 'drawQuiz:nextTurn':
        this.finishResult(rm.nextDrawQuizTurn(socketId), cb);
        return;
      case 'werewolf:nightAction':
        this.finishResult(
          rm.submitWerewolfNight(socketId, args[0] as string | undefined),
          cb
        );
        return;
      case 'werewolf:forceResolveNight':
        this.finishResult(rm.forceResolveWerewolfNight(socketId), cb);
        return;
      case 'werewolf:extend':
        this.finishResult(rm.extendWerewolf(socketId, args[0] as number), cb);
        return;
      case 'werewolf:togglePause':
        this.finishResult(rm.toggleWerewolfPause(socketId), cb);
        return;
      case 'werewolf:startVoting':
        this.finishResult(rm.startWerewolfVote(socketId), cb);
        return;
      case 'werewolf:vote':
        this.finishResult(rm.voteWerewolf(socketId, args[0] as string), cb);
        return;
      case 'werewolf:forceTally':
        this.finishResult(rm.forceTallyWerewolf(socketId), cb);
        return;
      case 'daifugo:play':
        this.finishResult(rm.playDaifugo(socketId, args[0] as string[]), cb);
        return;
      case 'daifugo:pass':
        this.finishResult(rm.passDaifugo(socketId), cb);
        return;
      case 'room:returnToLobby':
        this.finishResult(rm.returnToLobby(socketId), cb);
        return;
      case 'room:transferHost':
        cb?.({
          ok: false,
          error: 'P2Pクラウド版では、部屋を作った人がそのままホストを担当します。',
        });
        return;
      default:
        cb?.({ ok: false, error: `未対応の操作です (${event})` });
    }
  }
}
