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

export const BuildingIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M3.5 14V3.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1V14M10.5 6.5h2a1 1 0 0 1 1 1V14M2 14h12M6 5.5h2M6 8h2M6 10.5h2" />
  </svg>
);

export const KeyIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <circle cx="5.5" cy="10.5" r="2.5" />
    <path d="m7.3 8.7 5.2-5.2M10.5 5.5l1.5 1.5" />
  </svg>
);

export const ClockIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 5v3l2 1.2" />
  </svg>
);

export const ShieldCheckIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M8 2 3 3.8v3.9c0 3 2.1 5.2 5 6.3 2.9-1.1 5-3.3 5-6.3V3.8L8 2Z" />
    <path d="m6 8 1.6 1.6L10.3 6.8" />
  </svg>
);
