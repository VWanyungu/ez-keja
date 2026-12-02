import { Link } from 'react-router-dom';
import { ArrowUpRightIcon } from '@/components/lister/reminders/icons';
import { shortName } from '@/components/lister/reminders/short-name';
import { useSession } from '@/hooks/queries/use-session';
import { useLanguage } from '@/hooks/use-language';

/** The floating glass pill at the top of the standalone page: brand, who is signed in, and the way to My buildings. */
export function ReminderPill() {
  const { t } = useLanguage();
  const { user } = useSession();
  return (
    <header className="fixed inset-x-0 top-4 z-20 flex justify-center px-4 sm:top-7">
      <div className="flex items-center gap-3 rounded-full bg-card/80 p-2 pl-3 shadow-panel backdrop-blur-xl sm:gap-6 sm:pl-3">
        <span className="flex items-center gap-2.5">
          <span aria-hidden className="flex size-[30px] items-center justify-center rounded-lg bg-primary text-base font-semibold text-primary-foreground">
            K
          </span>
          <span className="text-lg font-semibold tracking-tight">KHunt</span>
        </span>
        {user && (
          <span className="hidden text-[13px] text-muted-foreground sm:inline">
            {t('lister.reminders.signedInAs', { name: shortName(user.displayName) })}
          </span>
        )}
        <Link
          to="/lister/buildings"
          className="group flex items-center gap-3 rounded-full bg-accent py-1.5 pl-4 pr-1.5 text-sm font-medium text-accent-foreground transition-[transform,background-color] duration-500 ease-fluid hover:bg-tint active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('lister.reminders.goToBuildings')}
          <span className="flex size-6 items-center justify-center rounded-full bg-card transition-transform duration-500 ease-fluid group-hover:-translate-y-px group-hover:translate-x-0.5">
            <ArrowUpRightIcon className="size-2.5" />
          </span>
        </Link>
      </div>
    </header>
  );
}
