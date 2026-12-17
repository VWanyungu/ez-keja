import { FeaturedBadge } from '@/components/ads/FeaturedBadge';
import { useAdEvent } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import type { PublicServiceProvider } from '@/types/building';

function safeHttpUrl(url: string | null): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

const iconLink =
  'flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors duration-300 ease-fluid hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
  className: 'size-[18px]',
};

/** No box: a large logo with the business name under it, then phone and a website link in small type. */
export function ServiceCard({ provider }: { provider: PublicServiceProvider }) {
  const { t } = useLanguage();
  const adEvent = useAdEvent();
  const websiteHref = safeHttpUrl(provider.websiteUrl);

  return (
    <article className="flex min-h-[200px] flex-col items-center justify-between gap-4 text-center">
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        {/* A paid placement always carries the server's label. */}
        <FeaturedBadge label={provider.label} />
        {provider.logo && (
          <img
            src={provider.logo.medium}
            alt={t('services.logoAlt', { name: provider.name })}
            loading="lazy"
            className="h-24 max-w-[80%] object-contain"
          />
        )}
        <h3
          className={
            provider.logo
              ? 'text-base font-semibold tracking-tight text-foreground'
              : 'text-2xl font-semibold tracking-tight text-foreground'
          }
        >
          {provider.name}
        </h3>
      </div>

      <div className="flex items-center gap-1">
        <a
          href={`tel:${provider.phone}`}
          aria-label={t('services.call', { phone: provider.phone })}
          title={provider.phone}
          onClick={() => {
            if (provider.label === 'featured') adEvent.mutate({ kind: 'phone_tap', type: 'featured_provider', id: provider.id });
          }}
          className={iconLink}
        >
          <svg {...iconProps}>
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92Z" />
          </svg>
        </a>
        {websiteHref && (
          <a
            href={websiteHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('services.visitWebsite', { name: provider.name })}
            title={t('services.website')}
            className={iconLink}
          >
            <svg {...iconProps}>
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
            </svg>
          </a>
        )}
      </div>
    </article>
  );
}
