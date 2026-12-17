import { useMutation } from '@tanstack/react-query';
import { getFileLink } from '@/api/visits';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { useReportError } from '@/hooks/use-report-error';

/** Opens a restricted file (visit photo, landlord permission) through a short-lived link. Admin only. */
export function FileLinkButton({ fileId, label }: { fileId: string; label: string }) {
  const { t } = useLanguage();
  const open = useMutation({
    mutationFn: () => getFileLink(fileId),
    onSuccess: ({ url }) => window.open(url, '_blank', 'noopener,noreferrer'),
    onError: useReportError(),
  });
  return (
    <Button type="button" variant="soft" disabled={open.isPending} onClick={() => open.mutate()} aria-label={`${label} (${t('assistedSearch.admin.opensNewTab')})`}>
      {label}
    </Button>
  );
}
