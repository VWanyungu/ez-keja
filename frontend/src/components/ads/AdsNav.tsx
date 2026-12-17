import { NavLink } from 'react-router-dom';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

const TABS = ['campaigns', 'placements', 'providers', 'slots', 'report'] as const;

/** The five admin ad pages as one row of links; the current one is marked. */
export function AdsNav() {
  const { t } = useLanguage();
  return (
    <nav aria-label={t('ads.nav.label')} className="flex flex-wrap gap-2">
      {TABS.map((tab) => (
        <NavLink
          key={tab}
          to={`/admin/ads/${tab}`}
          className={({ isActive }) =>
            cn(
              'rounded-full px-4 py-2 text-sm font-medium transition-colors duration-500 ease-fluid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground/80 hover:bg-tint',
            )
          }
        >
          {t(`ads.nav.${tab}` as const)}
        </NavLink>
      ))}
    </nav>
  );
}
