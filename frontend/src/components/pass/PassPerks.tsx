import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { PassFeature } from '@/types/pass';
import { CheckIcon } from './icons';

const PERKS: { feature: PassFeature; title: MessageKey; body: MessageKey }[] = [
  { feature: 'vacancies', title: 'pass.unlock.vacancies', body: 'pass.unlock.vacanciesBody' },
  { feature: 'vacancies', title: 'pass.unlock.verified', body: 'pass.unlock.verifiedBody' },
  { feature: 'contact', title: 'pass.unlock.contact', body: 'pass.unlock.contactBody' },
  { feature: 'viewing', title: 'pass.unlock.viewing', body: 'pass.unlock.viewingBody' },
];

interface PassPerksProps {
  /** The feature the visitor was locked out of; its rows are tinted. */
  highlight?: PassFeature;
}

export function PassPerks({ highlight }: PassPerksProps) {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="pass-unlocks-title" className="flex flex-col gap-5">
      <h2 id="pass-unlocks-title" className="text-sm font-medium uppercase tracking-[0.12em] text-muted-foreground">
        {t('pass.unlocks.title')}
      </h2>
      <ul className="flex flex-col gap-1">
        {PERKS.map(({ feature, title, body }) => (
          <li
            key={title}
            className={cn(
              'flex items-start gap-3.5 rounded-2xl p-3 transition-colors duration-500 ease-fluid',
              highlight === feature && 'bg-accent',
            )}
          >
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-accent-foreground">
              <CheckIcon className="size-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-semibold leading-6 tracking-[-0.01em]">{t(title)}</h3>
              <p className="text-sm leading-5 text-muted-foreground">{t(body)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
