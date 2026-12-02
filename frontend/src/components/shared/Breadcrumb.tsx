import { Link } from 'react-router-dom';
import { useLanguage } from '@/hooks/use-language';

export interface BreadcrumbItem {
  label: string;
  /** Left out for the current page. */
  to?: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

const link = 'underline decoration-1 underline-offset-2 transition-colors duration-300 ease-fluid hover:text-foreground';

export function Breadcrumb({ items, className }: BreadcrumbProps) {
  const { t } = useLanguage();
  return (
    <nav aria-label={t('breadcrumb.label')} className={className}>
      <ol className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium uppercase tracking-[0.01em] text-muted-foreground">
        {items.map(({ label, to }, i) => (
          <li key={`${i}-${label}`} className="flex items-center gap-2.5">
            {i > 0 && (
              <span aria-hidden className="text-subtle">
                /
              </span>
            )}
            {to ? (
              <Link to={to} className={link}>
                {label}
              </Link>
            ) : (
              <span aria-current="page" className="text-foreground">
                {label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
