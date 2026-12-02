// Thin-line glyphs for the My buildings page. They use currentColor so they follow the theme (the shared SVG assets are fixed-colour).
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const ChevronUpIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="m4 10 4-4 4 4" />
  </svg>
);

export const ArrowUpRightIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M5 11 11 5M5.5 5H11v5.5" />
  </svg>
);

export const CheckIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="m3.5 8.5 3 3 6-7" />
  </svg>
);

export const PinIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M8 14s4.5-3.9 4.5-7.25a4.5 4.5 0 1 0-9 0C3.5 10.1 8 14 8 14Z" />
    <circle cx="8" cy="6.75" r="1.5" />
  </svg>
);

export const SearchIcon = ({ className = 'size-4' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </svg>
);
