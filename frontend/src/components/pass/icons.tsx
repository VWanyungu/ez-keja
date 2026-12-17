// Thin-line glyphs for the pass screens (1.5px stroke, round caps), in the same style as the lister icons.
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const LockIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <rect x="4.5" y="9" width="11" height="7.5" rx="2" />
    <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
  </svg>
);

export const CheckIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <path d="m5 10.5 3.25 3.25L15 6.75" />
  </svg>
);

export const ArrowUpRightIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <path d="M6 14 14 6M7.5 6H14v6.5" />
  </svg>
);

export const AlertIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <circle cx="10" cy="10" r="7" />
    <path d="M10 6.5v4M10 13.25v.01" />
  </svg>
);

export const ClockIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <circle cx="10" cy="10" r="7" />
    <path d="M10 6v4l2.5 1.5" />
  </svg>
);
