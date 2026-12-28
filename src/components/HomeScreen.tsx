import { useState, type FormEvent } from 'react';
import { DoorOpen, PlusCircle, Sparkles, SlidersHorizontal } from 'lucide-react';
import { AvatarPicker } from './AvatarPicker';

interface HomeScreenProps {
  name: string;
  avatar: string;
  color: string;
  initialRoomCode: string;
  connected: boolean;
  loading: boolean;
  error: string | null;
  onChangeProfile: (patch: { name?: string; avatar?: string; color?: string }) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
}

export function HomeScreen({
  name,
  avatar,
  color,
  initialRoomCode,
  connected,
  loading,
  error,
  onChangeProfile,
  onCreateRoom,
  onJoinRoom,
}: HomeScreenProps) {
  const [mode, setMode] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [showAvatarModal, setShowAvatarModal] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'create') {
      onCreateRoom();
    } else {
      onJoinRoom(roomCode.trim());
    }
  };

  return (
    <div className="col-gap">
      <header className="hero-header">
        <div className="hero-badge">
          <Sparkles size={15} />
          スマホ・PC両対応 パーティーゲーム
        </div>
        <h1 className="hero-title">ディスパー</h1>
        <p className="hero-subtitle">
          Discord通話しながら、URLひとつですぐ集合！
        </p>
      </header>

      <form className="pop-card col-gap" onSubmit={handleSubmit}>
        {/* プロフィール設定 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button
            type="button"
            className="avatar-circle"
            onClick={() => setShowAvatarModal(true)}
            style={{
              width: 64,
              height: 64,
              backgroundColor: color,
              fontSize: '2rem',
              cursor: 'pointer',
              boxShadow: '0 3px 0 var(--border)',
            }}
            title="アイコンと色を変更"
          >
            {avatar}
          </button>

          <div style={{ flex: 1 }}>
            <label className="field-label" htmlFor="nickname-input">
              なまえ（ニックネーム）
            </label>
            <input
              id="nickname-input"
              className="pop-input"
              type="text"
              maxLength={16}
              placeholder="例：たろう"
              value={name}
              onChange={(e) => onChangeProfile({ name: e.target.value })}
              required
            />
          </div>
        </div>

        <button
          type="button"
          className="btn btn-white btn-sm"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setShowAvatarModal((v) => !v)}
        >
          <SlidersHorizontal size={16} />
          {showAvatarModal ? 'アイコン設定をとじる' : 'アイコン・色をかえる'}
        </button>

        {showAvatarModal && (
          <div
            style={{
              background: '#fffaf0',
              border: '2px dashed #cbd5e1',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <AvatarPicker
              avatar={avatar}
              color={color}
              onChangeAvatar={(a) => onChangeProfile({ avatar: a })}
              onChangeColor={(c) => onChangeProfile({ color: c })}
            />
          </div>
        )}

        {/* 作成 / 参加 切り替え */}
        <div className="tab-switch">
          <button
            type="button"
            className={`tab-btn ${mode === 'create' ? 'active' : ''}`}
            onClick={() => setMode('create')}
          >
            🏠 部屋をつくる
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === 'join' ? 'active' : ''}`}
            onClick={() => setMode('join')}
          >
            🔑 部屋に入る
          </button>
        </div>

        {mode === 'join' && (
          <div>
            <label className="field-label" htmlFor="room-code-input">
              4桁のルーム番号
            </label>
            <input
              id="room-code-input"
              className="pop-input pop-input-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="1234"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.replace(/[^0-9]/g, ''))}
              required
            />
          </div>
        )}

        {error && <div className="error-banner">{error}</div>}

        <button
          type="submit"
          className={`btn ${mode === 'create' ? 'btn-primary' : 'btn-secondary'}`}
          disabled={!connected || loading || !name.trim() || (mode === 'join' && roomCode.length < 4)}
        >
          {mode === 'create' ? (
            <>
              <PlusCircle size={20} />
              {loading ? '部屋を作成中...' : 'あたらしい部屋をつくる'}
            </>
          ) : (
            <>
              <DoorOpen size={20} />
              {loading ? '入室中...' : 'この部屋に参加する'}
            </>
          )}
        </button>

        {!connected && (
          <p className="muted-note">サーバーに接続中...</p>
        )}
      </form>

      {/* 収録ゲーム紹介カード */}
      <div className="pop-card pop-card-tight pop-card-accent">
        <div className="section-title" style={{ marginBottom: 10 }}>
          <span>🎮 あそべる6つのゲーム</span>
          <span style={{ fontSize: '0.78rem', color: '#16a34a' }}>
            すべて無料で遊べる！
          </span>
        </div>
        <div className="game-cards">
          <div className="game-card selected" style={{ cursor: 'default' }}>
            <span className="player-req-badge">2人〜</span>
            <div className="game-card-emoji">🤝</div>
            <div className="game-card-title">全員一致ゲーム</div>
            <div className="game-card-desc">
              お題に全員同じ答えを目指そう！
            </div>
          </div>
          <div className="game-card selected" style={{ cursor: 'default', background: '#fef3c7' }}>
            <span className="player-req-badge">2人〜</span>
            <div className="game-card-emoji">🚫</div>
            <div className="game-card-title">NGワードゲーム</div>
            <div className="game-card-desc">
              自分のNGワードを言わずに生き残れ！
            </div>
          </div>
          <div className="game-card selected" style={{ cursor: 'default', background: '#ede9fe' }}>
            <span className="player-req-badge">3人〜</span>
            <div className="game-card-emoji">🐺</div>
            <div className="game-card-title">ワードウルフ</div>
            <div className="game-card-desc">
              少数派のお題を持つウルフを探せ！
            </div>
          </div>
          <div className="game-card selected" style={{ cursor: 'default', background: '#fce7f3' }}>
            <span className="player-req-badge">2人〜</span>
            <div className="game-card-emoji">🖍️</div>
            <div className="game-card-title">お絵描きクイズ</div>
            <div className="game-card-desc">
              リアルタイム描画＆早押し当てっこ！
            </div>
          </div>
          <div className="game-card selected" style={{ cursor: 'default', background: '#e0e7ff' }}>
            <span className="player-req-badge">4人〜</span>
            <div className="game-card-emoji">🌕</div>
            <div className="game-card-title">人狼ゲーム</div>
            <div className="game-card-desc">
              司会不要！役職と昼夜を自動進行！
            </div>
          </div>
          <div className="game-card selected" style={{ cursor: 'default', background: '#dcfce7' }}>
            <span className="player-req-badge">2〜6人</span>
            <div className="game-card-emoji">🃏</div>
            <div className="game-card-title">大富豪</div>
            <div className="game-card-desc">
              8切り・革命・スペ3返し対応トランプ！
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
