import { PrivacyCard } from '@/components/account/PrivacyCard';
import { ProfileCard } from '@/components/account/ProfileCard';
import { Reveal } from '@/components/shared/Reveal';
import { useSession } from '@/hooks/queries/use-session';

export default function AccountPage() {
  const { user } = useSession();

  if (!user) return null; // ProtectedRoute has already sent guests away; this only narrows the type.

  return (
    <section className="px-4 pb-24 pt-[164px] md:px-10">
      <div className="mx-auto flex max-w-3xl flex-col gap-16">
        <Reveal>
          <ProfileCard me={user} />
        </Reveal>
        <Reveal delay={120}>
          <PrivacyCard />
        </Reveal>
      </div>
    </section>
  );
}
