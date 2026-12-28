import { io, type Socket } from 'socket.io-client';
import { AVATAR_OPTIONS, COLOR_OPTIONS, type ProfilePayload } from '../shared/types';

const SESSION_KEY = 'dispa_session_id';
const PROFILE_KEY = 'dispa_profile';
const LAST_ROOM_KEY = 'dispa_last_room';

function createRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getSessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = createRandomId();
    sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function loadSavedProfile(): Omit<ProfilePayload, 'sessionId'> {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: typeof parsed.name === 'string' ? parsed.name : '',
        avatar:
          typeof parsed.avatar === 'string' && parsed.avatar
            ? parsed.avatar
            : AVATAR_OPTIONS[0],
        color:
          typeof parsed.color === 'string' && parsed.color
            ? parsed.color
            : COLOR_OPTIONS[0],
      };
    }
  } catch {
    // ignore storage errors
  }

  return {
    name: '',
    avatar: AVATAR_OPTIONS[Math.floor(Math.random() * AVATAR_OPTIONS.length)],
    color: COLOR_OPTIONS[Math.floor(Math.random() * COLOR_OPTIONS.length)],
  };
}

export function saveProfile(profile: Omit<ProfilePayload, 'sessionId'>): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function getLastRoomCode(): string | null {
  try {
    return sessionStorage.getItem(LAST_ROOM_KEY);
  } catch {
    return null;
  }
}

export function setLastRoomCode(code: string | null): void {
  try {
    if (code) {
      sessionStorage.setItem(LAST_ROOM_KEY, code);
    } else {
      sessionStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const socket: Socket = io({
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 600,
  reconnectionDelayMax: 3000,
});
