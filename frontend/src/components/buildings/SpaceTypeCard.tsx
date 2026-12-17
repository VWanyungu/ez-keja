import { Link } from 'react-router-dom';
import { LockIcon } from '@/components/pass/icons';
import { Locked } from '@/components/shared/Locked';
import { useLanguage } from '@/hooks/use-language';
import { formatMoney } from '@/lib/building-summary';
import { categoryName, formatUpdated } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PublicSpaceType } from '@/types/building';
import type { Access } from '@/types/pass';

interface SpaceTypeCardProps {
  spaceType: PublicSpaceType;
  canCall: boolean;
  /** The `access` of the page the card sits on: tells a locked vacancy count or contact from one that is simply absent. */
  access?: Access;
  onCall: (spaceType: PublicSpaceType) => void;
}

export function SpaceTypeCard({ spaceType, canCall, access, onCall }: SpaceTypeCardProps) {
  const { language, t } = useLanguage();
  // The vacancy keys are omitted for a viewer without the pass: absent means locked, never zero.
  const vacancyLocked = spaceType.vacantCount === undefined;
  const contactLocked = !canCall && access?.contact === false;
  const updatedText = spaceType.fullyLet ? '' : formatUpdated(spaceType.lastConfirmedAt ?? null);

  return (
    <article className="flex flex-col gap-2.5">
      {/* Top row: tagline pill + call button */}
      <div className="flex h-[68px] items-stretch gap-2.5">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[32px] bg-muted px-6">
          <h3 className="truncate text-[15px] font-medium text-foreground">
          <Link to={`/space-types/${spaceType.id}`} className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {spaceType.name}
          </Link>
        </h3>
          {spaceType.sizeSqm !== null && (
            <span className="shrink-0 text-xs font-medium text-muted-foreground">{spaceType.sizeSqm} m²</span>
          )}
        </div>

        {canCall && !spaceType.fullyLet && (
          <button
            type="button"
            aria-label={t('building.call')}
            onClick={() => onCall(spaceType)}
            className="flex w-[88px] shrink-0 items-center justify-center rounded-[32px] bg-primary text-primary-foreground transition-colors duration-300 ease-fluid hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <svg viewBox="0 0 22 22" fill="none" className="size-[22px]" aria-hidden>
              <path
                d="M4.6 3.5h3.2l1.4 3.5-1.9 1.6a10.5 10.5 0 0 0 6.1 6.1l1.6-1.9 3.5 1.4v3.2a1.5 1.5 0 0 1-1.6 1.5C9.7 18.4 3.6 12.3 3.1 5.1A1.5 1.5 0 0 1 4.6 3.5Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
        {contactLocked && (
          <div className="flex w-[88px] shrink-0 items-center justify-center rounded-[32px] bg-muted px-2">
            <Locked feature="contact" access={access} variant="link" className="flex-col gap-0.5 text-center text-[11px] leading-3" />
          </div>
        )}
      </div>

      {/* Middle photo */}
      {/* Same destination as the title link, so the photo is a mouse target only. */}
      <Link
        to={`/space-types/${spaceType.id}`}
        tabIndex={-1}
        aria-hidden
        className="relative block h-[240px] w-full overflow-hidden rounded-[32px] bg-muted"
      >
        {spaceType.photo ? (
          <img
            src={spaceType.photo.medium}
            srcSet={`${spaceType.photo.thumb} 320w, ${spaceType.photo.medium} 800w`}
            sizes="(min-width: 1024px) 410px, (min-width: 768px) 50vw, 100vw"
            alt={spaceType.name}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
            {categoryName(spaceType.category, language)}
          </div>
        )}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/20" />
      </Link>

      {/* Bottom row: vacancy counter + info bar */}
      <div className="flex h-[68px] items-stretch gap-2.5">
        <div className="flex w-16 shrink-0 items-center justify-center rounded-[32px] bg-muted text-2xl font-semibold tracking-tight tabular-nums text-foreground">
          {vacancyLocked ? <LockIcon className="size-5 text-muted-foreground" /> : spaceType.vacantCount}
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[34px] bg-muted px-4">
          <div className="min-w-0">
            {vacancyLocked ? (
              <Locked feature="vacancies" access={access} variant="chip" />
            ) : (
              <p className="truncate text-sm font-medium text-foreground">
                {spaceType.fullyLet ? t('building.fullyLet') : t('building.vacantNow', { count: spaceType.vacantCount ?? 0 })}
              </p>
            )}
            {updatedText && (
              <p className={cn('truncate font-mono text-xs', spaceType.outdated ? 'text-orange' : 'text-muted-foreground')}>
                {updatedText}
              </p>
            )}
          </div>

          <div className="shrink-0 text-right">
            <p className="flex items-baseline justify-end gap-1">
              <span className="text-base font-semibold tracking-tight tabular-nums text-foreground">
                {formatMoney(spaceType.currency.code, spaceType.rentAmount)}
              </span>
              <span className="text-xs text-muted-foreground">{t('card.perMonth')}</span>
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
