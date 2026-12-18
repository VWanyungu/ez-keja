import { FeaturedBadge } from "@/components/ads/FeaturedBadge";
import { useAdEvent } from "@/hooks/queries/use-ads";
import { useLanguage } from "@/hooks/use-language";
import { categoryName } from "@/lib/format";
import type { PublicServiceProvider } from "@/types/building";

function safeHttpUrl(url: string | null): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

const iconLink =
  "flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors duration-300 ease-fluid hover:bg-muted hover:text-primary group-hover:text-white group-hover:hover:bg-white/15 group-hover:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  className: "size-[18px]",
};

/** A ruled grid of tiles: each tile draws its own border and overlaps its neighbours' by 1px, so the rules stay single and an empty grid draws none. */
export const serviceGrid =
  "grid grid-cols-1 pl-px pt-px sm:grid-cols-2 lg:grid-cols-4";

/** A flat tile: the logo (or the business's initial when it has none) centred over its name, the service type bottom-left, phone and website bottom-right. */
export function ServiceCard({ provider }: { provider: PublicServiceProvider }) {
  const { language, t } = useLanguage();
  const adEvent = useAdEvent();
  const websiteHref = safeHttpUrl(provider.websiteUrl);

  return (
    <article className="group relative flex min-h-[220px] flex-col justify-between gap-4 -ml-px -mt-px border border-line bg-card p-4 transition-colors duration-500 ease-fluid hover:bg-primary hover:text-primary-foreground">
      {/* A paid placement always carries the server's label. */}
      <FeaturedBadge label={provider.label} className="absolute left-3 top-3" />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        {provider.logo ? (
          <img
            src={provider.logo.medium}
            alt={t("services.logoAlt", { name: provider.name })}
            loading="lazy"
            className="h-16 max-w-[70%] object-contain"
          />
        ) : (
          <span
            aria-hidden
            className="flex size-16 items-center justify-center rounded-2xl bg-accent text-2xl font-semibold text-accent-foreground"
          >
            {provider.name.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <h3 className="text-base font-semibold tracking-tight">
          {provider.name}
        </h3>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium tracking-normal text-muted-foreground transition-colors duration-500 ease-fluid group-hover:bg-white/15 group-hover:text-white">
          {categoryName(provider.category, language)}
        </span>
        <div className="flex items-center gap-1">
          <a
            href={`tel:${provider.phone}`}
            aria-label={t("services.call", { phone: provider.phone })}
            title={provider.phone}
            onClick={() => {
              if (provider.label === "featured")
                adEvent.mutate({
                  kind: "phone_tap",
                  type: "featured_provider",
                  id: provider.id,
                });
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
              aria-label={t("services.visitWebsite", { name: provider.name })}
              title={t("services.website")}
              className={iconLink}
            >
              <svg {...iconProps}>
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
              </svg>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
