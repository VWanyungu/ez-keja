import { useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNearbyServices } from '@/hooks/queries/use-building-detail';
import { useLanguage } from '@/hooks/use-language';
import { selectPromotedProviders } from '@/lib/building-summary';
import { categoryName } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PublicServiceProvider } from '@/types/building';

function CategoryIcon({ code, className }: { code: string; className?: string }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (code) {
    case 'wifi':
      return (
        <svg {...common}>
          <path d="M5 12.55a11 11 0 0 1 14.08 0" />
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
          <path d="M2 8.82a15 15 0 0 1 20 0" />
          <circle cx="12" cy="19.5" r="0.75" fill="currentColor" />
        </svg>
      );
    case 'water_refill':
      return (
        <svg {...common}>
          <path d="M12 2.75s6 6.7 6 11a6 6 0 1 1-12 0c0-4.3 6-11 6-11Z" />
          <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" />
        </svg>
      );
    case 'gas_refill':
      return (
        <svg {...common}>
          <path d="M12 3c2.2 3 4 5.6 4 8.5a4 4 0 0 1-8 0c0-1.9.8-3.5 2-5 .4 1.2 1.2 2 2.2 2-.6-1.8-.8-3.6-.2-5.5Z" />
          <path d="M7.5 19.5h9" />
        </svg>
      );
    case 'cleaning':
      return (
        <svg {...common}>
          <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z" />
          <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
        </svg>
      );
    case 'moving':
      return (
        <svg {...common}>
          <path d="M14 17V6H3v11h11Z" />
          <path d="M14 9h4l3 3v5h-7V9Z" />
          <circle cx="7.5" cy="17.5" r="2" />
          <circle cx="17.5" cy="17.5" r="2" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z" />
        </svg>
      );
  }
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92Z" />
    </svg>
  );
}

function MailIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function ExternalArrowIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

function safeHttpUrl(url: string | null): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

function ServiceCard({
  provider,
  promoted = false,
}: {
  provider: PublicServiceProvider;
  promoted?: boolean;
}) {
  const { language, t } = useLanguage();
  const catLabel = categoryName(provider.category, language);
  const websiteHref = safeHttpUrl(provider.websiteUrl);

  return (
    <article
      className={cn(
        'relative flex min-h-[212px] flex-col justify-between overflow-hidden rounded-[24px] border bg-card px-6 py-5 shadow-sm transition-colors',
        promoted ? 'border-primary/25' : 'border-border',
      )}
    >
      <CategoryIcon
        code={provider.category.code}
        className="pointer-events-none absolute -bottom-6 -right-4 size-36 text-primary/[0.07] dark:text-primary/[0.1]"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {provider.logo && (
            <img
              src={provider.logo.thumb}
              alt={t('services.logoAlt', { name: provider.name })}
              loading="lazy"
              className="size-12 shrink-0 object-contain"
            />
          )}
          <div className="min-w-0">
            <h4 className="truncate text-base font-semibold tracking-tight text-foreground">
              {provider.name}
            </h4>
            <p className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              {catLabel}
            </p>
          </div>
        </div>

        {websiteHref && (
          <a
            href={websiteHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('services.visitWebsite', { name: provider.name })}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{t('services.website')}</span>
            <ExternalArrowIcon className="size-3" />
          </a>
        )}
      </div>

      <div className="relative mt-6 flex flex-col gap-2">
        <span className="h-[2px] w-6 bg-primary" aria-hidden="true" />
        {provider.contactName && (
          <p className="truncate text-sm font-medium text-foreground/90">{provider.contactName}</p>
        )}
        {provider.email && (
          <a
            href={`mailto:${provider.email}`}
            aria-label={t('services.email', { email: provider.email })}
            className="inline-flex w-fit max-w-full items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MailIcon className="size-3.5 shrink-0" />
            <span className="truncate">{provider.email}</span>
          </a>
        )}
        <a
          href={`tel:${provider.phone}`}
          aria-label={t('services.call', { phone: provider.phone })}
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PhoneIcon className="size-3.5 shrink-0" />
          {provider.phone}
        </a>
      </div>
    </article>
  );
}

// Radix Select items cannot have an empty value, so "no filter" gets a sentinel.
const ALL_CATEGORIES = 'all';

export function NearbyServicesSection({ areaId }: { areaId: string }) {
  const { language, t } = useLanguage();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const query = useNearbyServices(areaId);

  const items = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const categories = useMemo(() => query.data?.categories ?? [], [query.data?.categories]);

  const promoted = useMemo(() => selectPromotedProviders(items), [items]);
  const filtered = useMemo(
    () => (selectedCategoryId ? items.filter((item) => item.category.id === selectedCategoryId) : items),
    [items, selectedCategoryId],
  );

  if (query.isPending || query.isError || items.length === 0) {
    return null;
  }

  return (
    <section
      id="nearby-services"
      aria-labelledby="nearby-services-heading"
      className="px-4 pb-20 pt-8 md:px-10 lg:px-20"
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
        <h2
          id="nearby-services-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          {t('services.title')}
        </h2>

        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              {t('services.promoted')}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {promoted.map((provider) => (
              <ServiceCard key={provider.id} provider={provider} promoted />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              {t('services.all')}
            </h3>
            <Select
              value={selectedCategoryId ?? ALL_CATEGORIES}
              onValueChange={(value) => setSelectedCategoryId(value === ALL_CATEGORIES ? null : value)}
            >
              <SelectTrigger
                aria-label={t('services.filterLabel')}
                className="w-auto min-w-[11rem] rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground transition-colors duration-300 ease-fluid hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" className="min-w-[12rem]">
                <SelectItem value={ALL_CATEGORIES}>{t('services.allCount', { count: items.length })}</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {categoryName(cat, language)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((provider) => (
              <ServiceCard key={provider.id} provider={provider} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
