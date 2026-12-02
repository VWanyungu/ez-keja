import { Link } from 'react-router-dom';
import { BuildingsBoard } from '@/components/lister/buildings/BuildingsBoard';
import { SummaryCards } from '@/components/lister/buildings/SummaryCards';
import { PlusIcon } from '@/components/lister/icons';
import { ListerHero } from '@/components/lister/ListerHero';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useMyBuildings } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';

/** Lister dashboard (SCR-07): every building the lister manages, with its space types and their availability. */
export default function MyBuildingsPage() {
  const { t } = useLanguage();
  const { data: buildings, isPending, isError, refetch } = useMyBuildings();

  const addButton = (
    <Button asChild variant="solid" size="lg">
      <Link to="/lister/buildings/new">
        {t('lister.buildings.add')}
        <ButtonIcon>
          <PlusIcon />
        </ButtonIcon>
      </Link>
    </Button>
  );

  return (
    <>
      <ListerHero
        title={t('lister.buildings.title')}
        actions={
          <>
            {/* A disabled button swallows hover, so the tooltip sits on its wrapper. There is no import endpoint yet. */}
            <span title={t('lister.buildings.importSoon')}>
              <Button variant="soft" size="lg" disabled>
                {t('lister.buildings.import')}
                <ButtonIcon className="bg-tint/60 text-accent-foreground">
                  <PlusIcon />
                </ButtonIcon>
              </Button>
            </span>
            {addButton}
          </>
        }
      >
        <SummaryCards buildings={buildings} />
      </ListerHero>

      <section className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto max-w-[1280px]">
          {isPending ? (
            <LoadingState />
          ) : isError ? (
            <ErrorState onRetry={() => void refetch()} />
          ) : buildings.length === 0 ? (
            <EmptyState title={t('lister.buildings.empty.title')} description={t('lister.buildings.empty.body')} action={addButton} />
          ) : (
            <BuildingsBoard buildings={buildings} />
          )}
        </div>
      </section>
    </>
  );
}
