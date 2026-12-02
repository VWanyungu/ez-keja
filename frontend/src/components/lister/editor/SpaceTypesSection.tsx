import { useState } from 'react';
import { Bezel } from '@/components/lister/Bezel';
import { PlusIcon } from '@/components/lister/icons';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useCategories, useCurrencies } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { categoryName } from '@/lib/format';
import type { BuildingDetail } from '@/types/lister';
import { SaveFirstNote, SectionHeader } from './fields';
import { SpaceTypeEditor } from './SpaceTypeEditor';
import { SpaceTypeRow } from './SpaceTypeRow';

interface SpaceTypesSectionProps {
  /** Space types need a saved building. */
  building?: BuildingDetail;
}

const NEW = 'new';

export function SpaceTypesSection({ building }: SpaceTypesSectionProps) {
  const { t, language } = useLanguage();
  const categories = useCategories();
  const currencies = useCurrencies();
  // The first space type opens by default; "new" is the add form.
  const [open, setOpen] = useState<string | null>(building?.spaceTypes[0]?.id ?? null);

  const header = (
    <SectionHeader
      title={t('lister.editor.space.title')}
      action={
        building && (
          <Button type="button" variant="soft" size="lg" disabled={open === NEW} onClick={() => setOpen(NEW)} className="bg-tint/70 text-accent-foreground hover:bg-tint">
            {t('lister.editor.space.add')}
            <ButtonIcon className="bg-card/70">
              <PlusIcon />
            </ButtonIcon>
          </Button>
        )
      }
    />
  );

  let body: React.ReactNode;
  if (!building) {
    body = <SaveFirstNote>{t('lister.editor.saveFirst')}</SaveFirstNote>;
  } else if (categories.isPending || currencies.isPending) {
    body = <LoadingState />;
  } else if (categories.isError || currencies.isError) {
    body = <ErrorState onRetry={() => void Promise.all([categories.refetch(), currencies.refetch()])} />;
  } else {
    const close = () => setOpen(null);
    const categoryOf = (id: string) => {
      const category = categories.data.find((c) => c.id === id);
      return category ? categoryName(category, language) : '';
    };
    body = (
      <div className="flex flex-col gap-3">
        {open === NEW && <SpaceTypeEditor buildingId={building.id} categories={categories.data} currencies={currencies.data} onClose={close} onCreated={setOpen} />}
        {building.spaceTypes.map((spaceType) =>
          open === spaceType.id ? (
            <SpaceTypeEditor
              key={`${spaceType.id}:${spaceType.version}`}
              buildingId={building.id}
              spaceType={spaceType}
              categories={categories.data}
              currencies={currencies.data}
              onClose={close}
              onCreated={setOpen}
            />
          ) : (
            <SpaceTypeRow
              key={spaceType.id}
              spaceType={spaceType}
              category={categoryOf(spaceType.categoryId)}
              currencyCode={currencies.data.find((c) => c.id === spaceType.currencyId)?.code ?? ''}
              onOpen={() => setOpen(spaceType.id)}
            />
          ),
        )}
        {building.spaceTypes.length === 0 && open !== NEW && <SaveFirstNote>{t('lister.editor.space.empty')}</SaveFirstNote>}
      </div>
    );
  }

  return (
    <Bezel innerClassName="flex flex-col gap-8 p-6 md:p-10">
      {header}
      {body}
    </Bezel>
  );
}
