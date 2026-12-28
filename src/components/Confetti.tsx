import { useMemo } from 'react';

const COLORS = ['#FF6B6B', '#FFD166', '#22C55E', '#38BDF8', '#A78BFA', '#FB7185'];

export function Confetti({ active }: { active: boolean }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => ({
        id: i,
        left: `${(i * 2.4 + (i % 5) * 1.3) % 100}%`,
        color: COLORS[i % COLORS.length],
        delay: `${(i % 10) * 0.08}s`,
        duration: `${1.8 + (i % 6) * 0.28}s`,
      })),
    []
  );

  if (!active) return null;

  return (
    <div className="confetti-layer" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti-piece"
          style={{
            left: p.left,
            backgroundColor: p.color,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
    </div>
  );
}
