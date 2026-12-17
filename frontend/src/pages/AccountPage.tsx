import { PrivacyCard } from '@/components/account/PrivacyCard';
import { ProfileCard, ProfileSummary } from '@/components/account/ProfileCard';
import { Reveal } from '@/components/shared/Reveal';
import { useSession } from '@/hooks/queries/use-session';

export default function AccountPage() {
  const { user } = useSession();

  if (!user) return null; // ProtectedRoute has already sent guests away; this only narrows the type.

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
            <Reveal>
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
