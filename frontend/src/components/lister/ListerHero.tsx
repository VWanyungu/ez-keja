import heroUrl from '@/assets/hero.jpg';
import { Reveal } from '@/components/shared/Reveal';
import { cn } from '@/lib/utils';

interface ListerHeroProps {
  title: React.ReactNode;
  /** Buttons on the right of the title. */
  actions?: React.ReactNode;
  /** Beside the title, e.g. the editor's Draft chip. */
  titleAddon?: React.ReactNode;
  /** Under the title, e.g. the summary cards. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * The top of every lister page: a washed-out skyline behind a large title.
 * The floating header sits on top of it (AppLayout pulls the page up under the header).
 */
export function ListerHero({ title, actions, titleAddon, children, className }: ListerHeroProps) {
  return (
    <section className={cn('relative overflow-hidden px-4 pb-10 pt-[164px] md:px-10 lg:px-20', className)}>
      <div aria-hidden className="absolute inset-0">
        <img src={heroUrl} alt="" className="size-full object-cover opacity-25 saturate-50" />
        <div className="absolute inset-0 bg-gradient-to-b from-background/60 via-background/85 to-background" />
      </div>
      <Reveal className="relative mx-auto flex max-w-[1280px] flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.03em] md:text-[56px]">{title}</h1>
              {titleAddon}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
        {children}
      </Reveal>
    </section>
  );
}
