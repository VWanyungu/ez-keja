import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RequirementsFacts } from '@/components/assisted-search/AgreementSummary';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { RequirementsForm } from '@/components/assisted-search/RequirementsForm';
import { StatusText } from '@/components/assisted-search/StatusText';
import { TermsPay } from '@/components/assisted-search/TermsPay';
import { Button } from '@/components/ui/button';
import { useMySearches } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { CLOSED_STATUSES, type AssistedSearchSummary } from '@/types/assisted-search';

type Step = 'details' | 'terms';

function NewSearch({ draft }: { draft?: AssistedSearchSummary }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [draftId, setDraftId] = useState(draft?.id);
  const [step, setStep] = useState<Step>(draft ? 'terms' : 'details');
  const [requirements, setRequirements] = useState(draft?.requirements);

  if (step === 'details') {
    return (
      <Section title={t('assistedSearch.new.title')}>
        <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('assistedSearch.new.intro')}</p>
        <RequirementsForm
          draftId={draftId}
          defaults={requirements}
          onSaved={(saved) => {
            setDraftId(saved.id);
            setRequirements(saved.requirements);
            setStep('terms');
          }}
        />
      </Section>
    );
  }
  return (
    <>
      {requirements && (
        <Section
          title={t('assistedSearch.new.yourRequirements')}
          aside={
            <Button type="button" variant="soft" onClick={() => setStep('details')}>
              {t('assistedSearch.new.change')}
            </Button>
          }
        >
          <RequirementsFacts requirements={requirements} />
        </Section>
      )}
      <Section title={t('assistedSearch.terms.title')}>{draftId && <TermsPay searchId={draftId} onPaid={() => navigate(`/assisted-search/${draftId}`)} />}</Section>
    </>
  );
}

/** A draft saved from this screen has no `requirements` answer here until the list reloads, so the form below reads it back. */
function Body({ searches }: { searches: AssistedSearchSummary[] }) {
  const { t } = useLanguage();
  const format = useFormat();
  const open = searches.find((s) => !CLOSED_STATUSES.includes(s.status));
  const past = searches.filter((s) => CLOSED_STATUSES.includes(s.status));

  return (
    <>
      {open && open.status !== 'draft' ? (
        <Section title={t('assistedSearch.open.title')}>
          <div className="flex flex-wrap items-center gap-3">
            <StatusText status={open.status} />
            <span className="text-sm text-muted-foreground">{open.requirements.areaName}</span>
          </div>
          <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('assistedSearch.open.body')}</p>
          <Button asChild variant="solid" className="w-fit">
            <Link to={`/assisted-search/${open.id}`}>{t('assistedSearch.open.view')}</Link>
          </Button>
        </Section>
      ) : (
        <NewSearch key={open?.id ?? 'new'} draft={open} />
      )}
      {past.length > 0 && (
        <Section title={t('assistedSearch.past.title')}>
          <ul className="flex flex-col gap-3">
            {past.map((s) => (
              <li key={s.id}>
                <Link to={`/assisted-search/${s.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-2xl bg-muted px-5 py-4 transition-colors duration-500 ease-fluid hover:bg-tint">
                  <span className="font-medium">{s.requirements.areaName} · {s.requirements.spaceCategoryName}</span>
                  <span className="flex items-center gap-3 text-sm text-muted-foreground">
                    {format.date(s.createdAt)}
                    <StatusText status={s.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

/** `/assisted-search`: ask for help (requirements, then the terms and the M-Pesa payment). One open search per hunter. */
export default function AssistedSearchPage() {
  const { t } = useLanguage();
  const searches = useMySearches();
  return (
    <PageFrame title={t('assistedSearch.title')} narrow>
      <Gate query={searches} data={searches.data}>
        {(items) => <Body searches={items} />}
      </Gate>
    </PageFrame>
  );
}

