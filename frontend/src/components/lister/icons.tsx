// Thin-line glyphs the lister pages need and the shared icon set (src/assets/icons) does not have.
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const PlusIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M8 3.5v9M3.5 8h9" />
  </svg>
);

export const MinusIcon = ({ className = 'size-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} {...base}>
    <path d="M3.5 8h9" />
  </svg>
);

export const UploadIcon = ({ className = 'size-5' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <path d="M10 13.5V4M6.5 7.5 10 4l3.5 3.5M4 13.5v1.25c0 .69.56 1.25 1.25 1.25h9.5c.69 0 1.25-.56 1.25-1.25V13.5" />
  </svg>
);

export const FileIcon = ({ className = 'size-[18px]' }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={className} {...base}>
    <path d="M11.5 3H6.25C5.56 3 5 3.56 5 4.25v11.5c0 .69.56 1.25 1.25 1.25h7.5c.69 0 1.25-.56 1.25-1.25V6.5L11.5 3Z" />
    <path d="M11.5 3v3.5H15" />
  </svg>
);
