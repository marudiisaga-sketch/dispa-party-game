const SOUND_PREF_KEY = 'dispa_sound_enabled';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!isSoundEnabled()) return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return null;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  delay = 0,
  gainValue = 0.12
): void {
  const ctx = getCtx();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export const sfx = {
  pop() {
    playTone(540, 0.08, 'triangle', 0, 0.12);
    playTone(720, 0.09, 'triangle', 0.04, 0.1);
  },
  submit() {
    playTone(587.33, 0.09, 'sine', 0, 0.13);
    playTone(880, 0.14, 'sine', 0.06, 0.14);
  },
  reveal() {
    playTone(440, 0.1, 'triangle', 0, 0.12);
    playTone(554.37, 0.1, 'triangle', 0.07, 0.12);
    playTone(659.25, 0.18, 'triangle', 0.14, 0.15);
  },
  success() {
    playTone(523.25, 0.12, 'triangle', 0, 0.15);
    playTone(659.25, 0.12, 'triangle', 0.09, 0.15);
    playTone(783.99, 0.12, 'triangle', 0.18, 0.15);
    playTone(1046.5, 0.35, 'triangle', 0.27, 0.18);
  },
  miss() {
    playTone(349.23, 0.14, 'sawtooth', 0, 0.07);
    playTone(293.66, 0.22, 'sawtooth', 0.12, 0.07);
  },
};
