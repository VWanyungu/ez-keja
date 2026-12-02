import { ReminderPill } from '@/components/lister/reminders/ReminderPill';
import { RemindersCard } from '@/components/lister/reminders/RemindersCard';
import { Reveal } from '@/components/shared/Reveal';

/** The weekly reminder's landing page (SCR-11). Standalone: no site header or footer. */
export default function RemindersPage() {
  return (
    <div className="min-h-screen bg-background bg-[radial-gradient(50rem_36rem_at_0%_20%,hsl(var(--tint)/0.7),transparent_70%),radial-gradient(46rem_34rem_at_100%_72%,hsl(var(--tint)/0.55),transparent_70%)]">
      <ReminderPill />
      <main className="mx-auto max-w-[840px] px-4 pb-20 pt-24 sm:pt-[132px]">
        <Reveal>
          <RemindersCard />
        </Reveal>
      </main>
    </div>
  );
}
