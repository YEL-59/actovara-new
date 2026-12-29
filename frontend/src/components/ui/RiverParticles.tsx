// Decorative particles that drift down the orange ribbon on the right side of the
// sign-in and legal heroes. Positions are fixed (no Math.random) so server and
// client render the same markup. Hidden for users who prefer reduced motion.

type Props = {
  /** Left edge of the particle lane, as a percentage of the container width. */
  minLeft?: number;
  /** Right edge of the particle lane, as a percentage of the container width. */
  maxLeft?: number;
  count?: number;
  className?: string;
};

const ORANGE = '#fe9406';

export function RiverParticles({ minLeft = 72, maxLeft = 98, count = 22, className = '' }: Props) {
  const span = maxLeft - minLeft;
  const particles = Array.from({ length: count }, (_, i) => ({
    left: minLeft + ((i * 37) % 100) / 100 * span,
    size: 2 + (i % 3),
    fallDuration: 9 + (i % 5) * 1.8,
    swayDuration: 3.5 + (i % 4) * 0.9,
    delay: -((i * 0.83) % 11),
    drift: ((i % 7) - 3) * 5,
    opacity: 0.45 + (i % 4) * 0.15,
    color: i % 3 === 0 ? ORANGE : '#ffffff',
  }));

  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden ${className}`}>
      <style>{`
        @keyframes river-fall {
          0% { top: -4%; opacity: 0; }
          12% { opacity: var(--particle-o); }
          88% { opacity: var(--particle-o); }
          100% { top: 104%; opacity: 0; }
        }
        @keyframes river-sway {
          from { transform: translateX(0); }
          to { transform: translateX(var(--particle-drift)); }
        }
      `}</style>
      {particles.map((p, i) => (
        <span
          key={i}
          className="absolute block rounded-full"
          style={{
            left: `${p.left}%`,
            top: '-4%',
            width: p.size,
            height: p.size,
            background: p.color,
            boxShadow: `0 0 ${p.size * 3}px ${p.color}`,
            opacity: 0,
            ['--particle-o' as string]: p.opacity,
            ['--particle-drift' as string]: `${p.drift}px`,
            animation: `river-fall ${p.fallDuration}s linear ${p.delay}s infinite, river-sway ${p.swayDuration}s ease-in-out ${p.delay}s infinite alternate`,
          }}
        />
      ))}
    </div>
  );
}
