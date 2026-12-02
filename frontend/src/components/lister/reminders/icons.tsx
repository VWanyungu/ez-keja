// currentColor versions of the shared SVG icons, which are drawn in white and so cannot sit on a light chip.
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const ArrowUpRightIcon = ({ className = 'size-3' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M4.67 11.33 11.33 4.67M11.33 10.67v-6H5.33" />
  </svg>
);

export const CheckIcon = ({ className = 'size-3' }: { className?: string }) => (
  <svg viewBox="0 0 12 12" className={className} {...base}>
    <path d="m2.5 6.25 2.25 2.25 4.75-4.75" />
  </svg>
);

export const PinIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 14 14" className={className} {...base} strokeWidth={1}>
    <path d="M7 12.25S2.92 8.63 2.92 5.54a4.08 4.08 0 1 1 8.16 0C11.08 8.63 7 12.25 7 12.25Z" />
    <circle cx="7" cy="5.54" r="1.46" />
  </svg>
);
