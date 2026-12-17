import { AdsNav } from '@/components/ads/AdsNav';
import { ListerHero } from '@/components/lister/ListerHero';
import { useLanguage } from '@/hooks/use-language';

interface AdsPageShellProps {
  title: string;
  /** Beside the title, e.g. the "New" button. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}

/** The common frame of the admin ad pages: the hero with the title, the five-page nav, then the page body. */
export function AdsPageShell({ title, actions, children }: AdsPageShellProps) {
  const { t } = useLanguage();
  return (
    <>
      <ListerHero title={title} actions={actions} />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-6">
          <AdsNav />
          <p className="text-sm leading-5 text-muted-foreground">{t('ads.offline')}</p>
          {children}
        </div>
      </div>
    </>
  );
}
