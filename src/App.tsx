import { useEffect, useMemo, useState } from 'react';
import { LogOut, Volume2, VolumeX } from 'lucide-react';
import type {
  ActionResult,
  DaifugoSettings,
  DrawQuizSettings,
  DrawStroke,
  GameId,
  NgWordMode,
  PromptCategory,
  RoomState,
  WerewolfSettings,
  WordWolfCategory,
} from '../shared/types';
import {
  getLastRoomCode,
  getSessionId,
  loadSavedProfile,
  saveProfile,
  setLastRoomCode,
  socket,
} from './socket';
import { isSoundEnabled, setSoundEnabled, sfx } from './utils/sound';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { UnanimousGame } from './components/UnanimousGame';
import { NgWordGame } from './components/NgWordGame';
import { WordWolfGame } from './components/WordWolfGame';
import { DrawQuizGame } from './components/DrawQuizGame';
import { WerewolfGame } from './components/WerewolfGame';
import { DaifugoGame } from './components/DaifugoGame';

export function App() {
  const sessionId = useMemo(() => getSessionId(), []);
  const urlRoomCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').replace(/[^0-9]/g, '').slice(0, 6);
  }, []);

  const [profile, setProfile] = useState(() => loadSavedProfile());
  const [connected, setConnected] = useState(socket.connected);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2400);
  };

  useEffect(() => {
    const handleConnect = () => {
      setConnected(true);
      const lastCode = getLastRoomCode();
      if (lastCode) {
        socket.emit(
          'room:rejoin',
          { code: lastCode, sessionId },
          (res: ActionResult<RoomState>) => {
            if (res?.ok && res.data) {
              setRoom(res.data);
            } else {
              setLastRoomCode(null);
            }
          }
        );
      }
    };

    const handleDisconnect = () => setConnected(false);

    const handleRoomState = (nextState: RoomState) => {
      setRoom(nextState);
      setLastRoomCode(nextState.code);
      setError(null);
    };

    const handleHostDisconnected = () => {
      setError('ホストとの接続が切れました。ページを再読み込みするか、もう一度部屋に入り直してください。');
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:state', handleRoomState);
    socket.on('host:disconnected', handleHostDisconnected);

    if (socket.connected) handleConnect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:state', handleRoomState);
      socket.off('host:disconnected', handleHostDisconnected);
    };
  }, [sessionId]);

  const handleChangeProfile = (patch: {
    name?: string;
    avatar?: string;
    color?: string;
  }) => {
    setProfile((prev) => {
      const updated = { ...prev, ...patch };
      saveProfile(updated);
      return updated;
    });
  };

  const updateUrlRoomParam = (code: string | null) => {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const handleCreateRoom = () => {
    if (!profile.name.trim()) return;
    setLoading(true);
    setError(null);
    sfx.pop();
    socket.emit(
      'room:create',
      { sessionId, ...profile },
      (res: ActionResult<RoomState>) => {
        setLoading(false);
        if (!res?.ok || !res.data) {
          setError(res?.error || '部屋の作成に失敗しました。');
          return;
        }
        setRoom(res.data);
        setLastRoomCode(res.data.code);
        updateUrlRoomParam(res.data.code);
      }
    );
  };

  const handleJoinRoom = (code: string) => {
    if (!profile.name.trim() || !code) return;
    setLoading(true);
    setError(null);
    sfx.pop();
    socket.emit(
      'room:join',
      { code, profile: { sessionId, ...profile } },
      (res: ActionResult<RoomState>) => {
        setLoading(false);
        if (!res?.ok || !res.data) {
          setError(res?.error || '入室できませんでした。');
          return;
        }
        setRoom(res.data);
        setLastRoomCode(res.data.code);
        updateUrlRoomParam(res.data.code);
      }
    );
  };

  const handleLeaveRoom = () => {
    socket.emit('room:leave', () => {
      setRoom(null);
      setLastRoomCode(null);
      setError(null);
      updateUrlRoomParam(null);
    });
  };

  const copyText = async (text: string, type: 'link' | 'code', message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      showToast(message);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      showToast('コピーに失敗しました。手動で選択してください。');
    }
  };

  const handleCopyInvite = () => {
    if (!room) return;
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const url = `${baseUrl}?room=${room.code}`;
    copyText(url, 'link', '招待URLをコピーしました！Discordに貼ってね');
  };

  const handleCopyCode = () => {
    if (!room) return;
    copyText(room.code, 'code', `ルーム番号 ${room.code} をコピーしました`);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) sfx.pop();
  };

  const emitAction = (event: string, ...args: unknown[]) => {
    setError(null);
    socket.emit(event, ...args, (res: ActionResult) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  return (
    <div className="app-shell">
      <div className="app-container">
        <div className="top-bar">
          <div className="brand-pill">
            <span>🎉 ディスパー</span>
            {room && (
              <span
                style={{
                  background: '#ffffff',
                  borderRadius: 999,
                  padding: '1px 8px',
                  fontSize: '0.8rem',
                  border: '1.5px solid var(--border)',
                }}
              >
                #{room.code}
              </span>
            )}
          </div>

          <div className="top-bar-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleSound}
              title={soundOn ? '効果音をミュート' : '効果音をON'}
            >
              {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            {room && (
              <button
                type="button"
                className="icon-btn danger-text"
                onClick={handleLeaveRoom}
              >
                <LogOut size={15} />
                退室
              </button>
            )}
          </div>
        </div>

        {!room && (
          <HomeScreen
            name={profile.name}
            avatar={profile.avatar}
            color={profile.color}
            initialRoomCode={urlRoomCode}
            connected={connected}
            loading={loading}
            error={error}
            onChangeProfile={handleChangeProfile}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
          />
        )}

        {room && room.status === 'lobby' && (
          <LobbyScreen
            room={room}
            myId={sessionId}
            error={error}
            onCopyInvite={handleCopyInvite}
            onCopyCode={handleCopyCode}
            copiedType={copiedType}
            onSelectGame={(gameId: GameId) => emitAction('lobby:selectGame', gameId)}
            onUpdateUnanimousSettings={(patch: {
              category?: PromptCategory;
              autoReveal?: boolean;
            }) => emitAction('unanimous:updateSettings', patch)}
            onUpdateNgWordSettings={(patch: { mode?: NgWordMode }) =>
              emitAction('ngWord:updateSettings', patch)
            }
            onUpdateWordWolfSettings={(patch: {
              category?: WordWolfCategory;
              wolfCount?: 1 | 2;
              durationSec?: number;
            }) => emitAction('wordWolf:updateSettings', patch)}
            onUpdateDrawQuizSettings={(patch: Partial<DrawQuizSettings>) =>
              emitAction('drawQuiz:updateSettings', patch)
            }
            onUpdateWerewolfSettings={(patch: Partial<WerewolfSettings>) =>
              emitAction('werewolf:updateSettings', patch)
            }
            onUpdateDaifugoSettings={(patch: Partial<DaifugoSettings>) =>
              emitAction('daifugo:updateSettings', patch)
            }
            onStartGame={(customPrompt?: string) =>
              emitAction('game:start', { customPrompt })
            }
            onTransferHost={(targetId: string) =>
              emitAction('room:transferHost', targetId)
            }
          />
        )}

        {room && room.status === 'playing' && room.unanimous && (
          <UnanimousGame
            room={room}
            myId={sessionId}
            error={error}
            onSubmitAnswer={(text) => emitAction('unanimous:submit', text)}
            onCancelAnswer={() => emitAction('unanimous:cancel')}
            onForceReveal={() => emitAction('unanimous:reveal')}
            onSetVerdict={(verdict) => emitAction('unanimous:verdict', verdict)}
            onNextRound={(customPrompt) =>
              emitAction('unanimous:next', { customPrompt })
            }
            onSkipPrompt={(customPrompt) =>
              emitAction('unanimous:skip', { customPrompt })
            }
            onReturnToLobby={() => emitAction('room:returnToLobby')}
          />
        )}

        {room && room.status === 'playing' && room.ngWord && (
          <NgWordGame
            room={room}
            myId={sessionId}
            error={error}
            onSubmitCustomWord={(word) => emitAction('ngWord:submitCustom', word)}
            onForceStart={() => emitAction('ngWord:forceStart')}
            onToggleEliminate={(targetId) =>
              emitAction('ngWord:toggleEliminate', targetId)
            }
            onChangeTopic={() => emitAction('ngWord:changeTopic')}
            onFinishGame={() => emitAction('ngWord:finish')}
            onRestart={() => emitAction('game:start', {})}
            onReturnToLobby={() => emitAction('room:returnToLobby')}
          />
        )}

        {room && room.status === 'playing' && room.wordWolf && (
          <WordWolfGame
            room={room}
            myId={sessionId}
            error={error}
            onExtendTimer={(addSec) => emitAction('wordWolf:extend', addSec)}
            onTogglePause={() => emitAction('wordWolf:togglePause')}
            onStartVoting={() => emitAction('wordWolf:startVoting')}
            onCastVote={(targetId) => emitAction('wordWolf:vote', targetId)}
            onForceTally={() => emitAction('wordWolf:forceTally')}
            onRestart={() => emitAction('game:start', {})}
            onReturnToLobby={() => emitAction('room:returnToLobby')}
          />
        )}

        {room && room.status === 'playing' && room.drawQuiz && (
          <DrawQuizGame
            room={room}
            myId={sessionId}
            error={error}
            onSelectWord={(word) => emitAction('drawQuiz:selectWord', word)}
            onSendStroke={(stroke: DrawStroke) => socket.emit('drawQuiz:stroke', stroke)}
            onUndo={() => emitAction('drawQuiz:undo')}
            onClear={() => emitAction('drawQuiz:clear')}
            onSubmitGuess={(text) => emitAction('drawQuiz:guess', text)}
            onSkipTurn={() => emitAction('drawQuiz:skipTurn')}
            onNextTurn={() => emitAction('drawQuiz:nextTurn')}
            onRestart={() => emitAction('game:start', {})}
            onReturnToLobby={() => emitAction('room:returnToLobby')}
          />
        )}

        {room && room.status === 'playing' && room.werewolf && (
          <WerewolfGame
            room={room}
            myId={sessionId}
            error={error}
            onNightAction={(targetId) => emitAction('werewolf:nightAction', targetId)}
            onForceResolveNight={() => emitAction('werewolf:forceResolveNight')}
            onExtendTimer={(addSec) => emitAction('werewolf:extend', addSec)}
            onTogglePause={() => emitAction('werewolf:togglePause')}
            onStartVoting={() => emitAction('werewolf:startVoting')}
            onCastVote={(targetId) => emitAction('werewolf:vote', targetId)}
            onForceTally={() => emitAction('werewolf:forceTally')}
            onRestart={() => emitAction('game:start', {})}
            onReturnToLobby={() => emitAction('room:returnToLobby')}
          />
        )}

        {room && room.status === 'playing' && room.daifugo && (
          <DaifugoGame
            room={room}
            myId={sessionId}
            error={error}
            onPlayCards={(cardIds) => emitAction('daifugo:play', cardIds)}
            onPass={() => emitAction('daifugo:pass')}
            onRestart={() => emitAction('game:start', {})}
            onReturnToLobby={() => emitAction('room:returnToLobby')}
          />
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
export default App;
