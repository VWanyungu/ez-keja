import { Link } from 'react-router-dom';
import { AgentCapacityList } from '@/components/assisted-search/AgentCapacityList';
import { PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { TermsEditor } from '@/components/assisted-search/TermsEditor';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';

/** `/admin/assisted-search/settings`: which agents take searches and how many, and the published terms. */
export default function AssistedSearchSettingsPage() {
  const { t } = useLanguage();
  return (
    <PageFrame
      title={t('assistedSearch.settings.title')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/admin/assisted-searches">{t('assistedSearch.admin.backToQueue')}</Link>
        </Button>
      }
    >
      <Section title={t('assistedSearch.settings.agents')}>
        <AgentCapacityList />
      </Section>
      <Section title={t('assistedSearch.settings.terms')}>
        <TermsEditor />
      </Section>
    </PageFrame>
  );
}
