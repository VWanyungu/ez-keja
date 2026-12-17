import { Link } from 'react-router-dom';
import { ArrowUpRightIcon } from '@/components/pass/icons';
import { useLanguage } from '@/hooks/use-language';
import { roleLinks } from '@/lib/nav-links';
import type { MeWithAgentType } from '@/types/visits';

/** Where each role goes from the account page: the release 2 pages that have no place in the top bar. Renders nothing for a role with none. */
export function AccountLinks({ me }: { me: MeWithAgentType }) {
  const { t } = useLanguage();
  const links = roleLinks(me);
  if (links.length === 0) return null;

  return (
    <section aria-labelledby="account-links-title">
      <h2 id="account-links-title" className="mb-6 text-2xl font-semibold leading-8 tracking-[-0.015em]">
        {t('account.links.title')}
      </h2>
      <ul aria-label={t('account.links.label')} className="grid gap-3 sm:grid-cols-2">
        {links.map(({ label, to }) => (
          <li key={to}>
            <Link
              to={to}
              className="group flex items-center justify-between gap-4 rounded-2xl bg-muted p-5 text-sm font-medium leading-5 transition-colors duration-500 ease-fluid hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t(label)}
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-background transition-transform duration-500 ease-fluid group-hover:-translate-y-px group-hover:translate-x-0.5">
                <ArrowUpRightIcon className="size-3.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
