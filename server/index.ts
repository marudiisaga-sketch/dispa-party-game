import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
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
} from '../shared/types.js';
import { RoomManager, type InternalRoom } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

const roomManager = new RoomManager();

function broadcastRoom(room: InternalRoom): void {
  for (const player of room.players) {
    if (player.connected && player.socketId) {
      const state = roomManager.serializeRoomForPlayer(room, player.id);
      io.to(player.socketId).emit('room:state', state);
    }
  }
}

function handleRoomResult(
  result: { room?: InternalRoom; error?: string },
  cb?: (res: ActionResult) => void
): void {
  if (result.error || !result.room) {
    cb?.({ ok: false, error: result.error });
    return;
  }
  broadcastRoom(result.room);
  cb?.({ ok: true });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'dispa',
    games: ['unanimous', 'ng-word', 'word-wolf', 'draw-quiz', 'werewolf', 'daifugo'],
  });
});

const candidateDistDirs = [
  path.resolve(__dirname, '../../client'),
  path.resolve(process.cwd(), 'dist/client'),
];
const clientDistDir = candidateDistDirs.find((dir) =>
  fs.existsSync(path.join(dir, 'index.html'))
);

if (clientDistDir) {
  app.use(express.static(clientDistDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

io.on('connection', (socket) => {
  socket.on(
    'room:create',
    (profile: ProfilePayload, cb?: (res: ActionResult<RoomState>) => void) => {
      if (!profile?.sessionId) {
        cb?.({ ok: false, error: 'セッション情報が不正です。' });
        return;
      }
      const room = roomManager.createRoom(socket.id, profile);
      broadcastRoom(room);
      cb?.({
        ok: true,
        data: roomManager.serializeRoomForPlayer(room, profile.sessionId),
      });
    }
  );

  socket.on(
    'room:join',
    (
      payload: { code: string; profile: ProfilePayload },
      cb?: (res: ActionResult<RoomState>) => void
    ) => {
      if (!payload?.profile?.sessionId) {
        cb?.({ ok: false, error: 'セッション情報が不正です。' });
        return;
      }
      const result = roomManager.joinRoom(socket.id, payload.code, payload.profile);
      if (result.error || !result.room) {
        cb?.({ ok: false, error: result.error || '入室に失敗しました。' });
        return;
      }
      broadcastRoom(result.room);
      cb?.({
        ok: true,
        data: roomManager.serializeRoomForPlayer(result.room, payload.profile.sessionId),
      });
    }
  );

  socket.on(
    'room:rejoin',
    (
      payload: { code: string; sessionId: string },
      cb?: (res: ActionResult<RoomState>) => void
    ) => {
      const result = roomManager.rejoinRoom(socket.id, payload?.code, payload?.sessionId);
      if (!result.room || !result.player) {
        cb?.({ ok: false, error: 'ルームが見つかりませんでした。' });
        return;
      }
      broadcastRoom(result.room);
      cb?.({
        ok: true,
        data: roomManager.serializeRoomForPlayer(result.room, result.player.id),
      });
    }
  );

  socket.on('room:leave', (cb?: (res: ActionResult) => void) => {
    const room = roomManager.leaveBySocket(socket.id);
    if (room) broadcastRoom(room);
    cb?.({ ok: true });
  });

  socket.on('profile:update', (profile: ProfilePayload) => {
    const room = roomManager.updateProfile(socket.id, profile);
    if (room) broadcastRoom(room);
  });

  socket.on('lobby:selectGame', (gameId: GameId, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.selectGame(socket.id, gameId), cb);
  });

  /* 各ゲーム設定 */
  socket.on(
    'unanimous:updateSettings',
    (patch: Partial<UnanimousSettings>, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.updateUnanimousSettings(socket.id, patch), cb);
    }
  );
  socket.on(
    'ngWord:updateSettings',
    (patch: Partial<NgWordSettings>, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.updateNgWordSettings(socket.id, patch), cb);
    }
  );
  socket.on(
    'wordWolf:updateSettings',
    (patch: Partial<WordWolfSettings>, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.updateWordWolfSettings(socket.id, patch), cb);
    }
  );
  socket.on(
    'drawQuiz:updateSettings',
    (patch: Partial<DrawQuizSettings>, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.updateDrawQuizSettings(socket.id, patch), cb);
    }
  );
  socket.on(
    'werewolf:updateSettings',
    (patch: Partial<WerewolfSettings>, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.updateWerewolfSettings(socket.id, patch), cb);
    }
  );
  socket.on(
    'daifugo:updateSettings',
    (patch: Partial<DaifugoSettings>, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.updateDaifugoSettings(socket.id, patch), cb);
    }
  );

  socket.on(
    'game:start',
    (payload: { customPrompt?: string } | undefined, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.startGame(socket.id, payload?.customPrompt), cb);
    }
  );

  /* 全員一致 */
  socket.on('unanimous:submit', (text: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.submitAnswer(socket.id, text), cb);
  });
  socket.on('unanimous:cancel', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.cancelAnswer(socket.id), cb);
  });
  socket.on('unanimous:reveal', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.forceReveal(socket.id), cb);
  });
  socket.on(
    'unanimous:verdict',
    (verdict: 'matched' | 'mismatched', cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.setVerdict(socket.id, verdict), cb);
    }
  );
  socket.on(
    'unanimous:next',
    (payload: { customPrompt?: string } | undefined, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.nextRound(socket.id, payload?.customPrompt), cb);
    }
  );
  socket.on(
    'unanimous:skip',
    (payload: { customPrompt?: string } | undefined, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.skipCurrentPrompt(socket.id, payload?.customPrompt), cb);
    }
  );

  /* NGワード */
  socket.on('ngWord:submitCustom', (word: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.submitNgWordCustom(socket.id, word), cb);
  });
  socket.on('ngWord:forceStart', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.forceStartNgWord(socket.id), cb);
  });
  socket.on('ngWord:toggleEliminate', (targetId: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.toggleNgEliminate(socket.id, targetId), cb);
  });
  socket.on('ngWord:changeTopic', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.changeNgWordTopic(socket.id), cb);
  });
  socket.on('ngWord:finish', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.finishNgWord(socket.id), cb);
  });

  /* ワードウルフ */
  socket.on('wordWolf:extend', (addSec: number, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.extendWordWolf(socket.id, addSec), cb);
  });
  socket.on('wordWolf:togglePause', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.toggleWordWolfPause(socket.id), cb);
  });
  socket.on('wordWolf:startVoting', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.startWordWolfVoting(socket.id), cb);
  });
  socket.on('wordWolf:vote', (targetId: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.voteWordWolf(socket.id, targetId), cb);
  });
  socket.on('wordWolf:forceTally', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.forceTallyWordWolf(socket.id), cb);
  });

  /* お絵描きクイズ */
  socket.on('drawQuiz:selectWord', (word: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.selectDrawQuizWord(socket.id, word), cb);
  });
  socket.on('drawQuiz:stroke', (stroke: DrawStroke) => {
    const room = roomManager.addDrawQuizStroke(socket.id, stroke);
    if (room) broadcastRoom(room);
  });
  socket.on('drawQuiz:undo', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.undoDrawQuizStroke(socket.id), cb);
  });
  socket.on('drawQuiz:clear', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.clearDrawQuizCanvas(socket.id), cb);
  });
  socket.on('drawQuiz:guess', (text: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.submitDrawQuizGuess(socket.id, text), cb);
  });
  socket.on('drawQuiz:skipTurn', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.skipDrawQuizTurn(socket.id), cb);
  });
  socket.on('drawQuiz:nextTurn', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.nextDrawQuizTurn(socket.id), cb);
  });

  /* 人狼ゲーム */
  socket.on(
    'werewolf:nightAction',
    (targetId: string | undefined, cb?: (res: ActionResult) => void) => {
      handleRoomResult(roomManager.submitWerewolfNight(socket.id, targetId), cb);
    }
  );
  socket.on('werewolf:forceResolveNight', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.forceResolveWerewolfNight(socket.id), cb);
  });
  socket.on('werewolf:extend', (addSec: number, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.extendWerewolf(socket.id, addSec), cb);
  });
  socket.on('werewolf:togglePause', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.toggleWerewolfPause(socket.id), cb);
  });
  socket.on('werewolf:startVoting', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.startWerewolfVote(socket.id), cb);
  });
  socket.on('werewolf:vote', (targetId: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.voteWerewolf(socket.id, targetId), cb);
  });
  socket.on('werewolf:forceTally', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.forceTallyWerewolf(socket.id), cb);
  });

  /* 大富豪 */
  socket.on('daifugo:play', (cardIds: string[], cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.playDaifugo(socket.id, cardIds), cb);
  });
  socket.on('daifugo:pass', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.passDaifugo(socket.id), cb);
  });

  /* 共通 */
  socket.on('room:returnToLobby', (cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.returnToLobby(socket.id), cb);
  });
  socket.on('room:transferHost', (targetId: string, cb?: (res: ActionResult) => void) => {
    handleRoomResult(roomManager.transferHost(socket.id, targetId), cb);
  });
  socket.on('disconnect', () => {
    const room = roomManager.handleDisconnect(socket.id);
    if (room) broadcastRoom(room);
  });
});

setInterval(() => {
  const updated = roomManager.tickTimers();
  for (const room of updated) broadcastRoom(room);
}, 1000);

setInterval(() => {
  const updated = roomManager.sweep();
  for (const room of updated) broadcastRoom(room);
}, 15_000);

httpServer.listen(PORT, () => {
  console.log(`DisPa server running at http://localhost:${PORT}`);
});
