import { useState } from 'react';
import { AdLifecycleButtons, AdStatusLine } from '@/components/ads/AdLifecycle';
import { AdsPageShell } from '@/components/ads/AdsPageShell';
import { Bezel } from '@/components/lister/Bezel';
import { Chip } from '@/components/lister/editor/fields';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { useAdList } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import type { AdBase, AdEntity, AdStatus } from '@/types/ads';

const STATUS_FILTERS: Array<AdStatus | 'all'> = ['all', 'draft', 'active', 'paused', 'ended'];

interface AdEntityPageProps<T extends AdBase & { statusReason?: string | null }> {
  entity: AdEntity;
  title: string;
  newLabel: string;
  /** The name of the row and a line of detail under it. */
  describe: (ad: T) => { name: string; detail: string };
  /** Why the ad cannot be activated yet, or null. */
  blocker?: (ad: T) => string | null;
  /** The create or edit form; `ad` is undefined when creating. */
  renderForm: (ad: T | undefined, onDone: () => void) => React.ReactNode;
}

/**
 * The shared body of the campaigns, placements and providers pages: status filter, the list (capped at 200 newest, no paging), the
 * lifecycle buttons per row, and one form below that opens for "New" or "Edit".
 */
export function AdEntityPage<T extends AdBase & { statusReason?: string | null }>({ entity, title, newLabel, describe, blocker, renderForm }: AdEntityPageProps<T>) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<AdStatus | 'all'>('all');
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const query = useAdList(entity, status === 'all' ? {} : { status });
  const items = (query.data?.items ?? []) as unknown as T[];

  return (
    <AdsPageShell
      title={title}
      actions={
        <Button variant="solid" className="px-5 py-2.5" onClick={() => setEditing('new')}>
          {newLabel}
        </Button>
      }
    >
      {editing && (
        <Reveal>
          <Bezel innerClassName="p-6 md:p-8">{renderForm(editing === 'new' ? undefined : editing, () => setEditing(null))}</Bezel>
        </Reveal>
      )}
      <div role="group" aria-label={t('ads.filter.label')} className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((s) => (
          <Chip key={s} selected={status === s} onClick={() => setStatus(s)}>
            {s === 'all' ? t('ads.filter.all') : t(`ads.status.${s}` as const)}
          </Chip>
        ))}
      </div>
      <Reveal delay={80}>
        <Bezel innerClassName="p-6 md:p-8">
          {query.isPending ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState title={t('ads.emptyTitle')} description={t('ads.emptyBody')} />
          ) : (
            <ul className="divide-y">
              {items.map((ad) => {
                const { name, detail } = describe(ad);
                return (
                  <li key={ad.id} className="flex flex-col gap-2 py-5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{name}</p>
                        <p className="text-sm text-muted-foreground">{detail}</p>
                      </div>
                      {ad.status !== 'ended' && (
                        <Button variant="ghost" className="px-3 py-1 text-xs" onClick={() => setEditing(ad)}>
                          {t('ads.edit')}
                        </Button>
                      )}
                    </div>
                    <AdStatusLine ad={ad} />
                    <AdLifecycleButtons entity={entity} ad={ad} blocker={blocker?.(ad) ?? null} />
                  </li>
                );
              })}
            </ul>
          )}
        </Bezel>
      </Reveal>
    </AdsPageShell>
  );
}
