import { AccountLinks } from '@/components/account/AccountLinks';
import { MyPassCard } from '@/components/account/MyPassCard';
import { PrivacyCard } from '@/components/account/PrivacyCard';
import { ProfileCard, ProfileSummary } from '@/components/account/ProfileCard';
import { Reveal } from '@/components/shared/Reveal';
import { useSession } from '@/hooks/queries/use-session';
import { roleLinks } from '@/lib/nav-links';
import type { MeWithAgentType } from '@/types/visits';

export default function AccountPage() {
  const { user } = useSession();

  if (!user) return null; // ProtectedRoute has already sent guests away; this only narrows the type.
  const me = user as MeWithAgentType; // `/me` carries `agentType`; the shared type does not declare it.

  return (
    <>
      {/* 324px is the 260px banner plus the 64px of it the header covers. */}
      <div aria-hidden className="h-[324px] bg-gradient-to-br from-primary to-primary-dark" />
      <section className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-16">
          <Reveal>
            <ProfileSummary me={user} />
          </Reveal>
          <div className="flex max-w-3xl flex-col gap-16 lg:pt-8">
            {/* The pass is a hunter's: listers and staff are never asked for one. */}
            {user.roles.includes('client') && (
              <Reveal>
                <MyPassCard />
              </Reveal>
            )}
            {roleLinks(me).length > 0 && (
              <Reveal>
                <AccountLinks me={me} />
              </Reveal>
            )}
            <Reveal delay={60}>
              <ProfileCard me={user} />
            </Reveal>
            <Reveal delay={120}>
              <PrivacyCard />
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
