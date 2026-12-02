import { useState } from 'react';
import { Bezel } from '@/components/lister/Bezel';
import { FileIcon, UploadIcon } from '@/components/lister/icons';
import { ACCEPTED_TYPES, type Target } from '@/components/lister/verification/cases';
import { ArrowUpRightIcon } from '@/components/lister/verification/icons';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useSubmitVerification } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

interface EvidenceCardProps {
  target: Target;
  /** The building's name; the lister's own card is named by the translation instead. */
  buildingName?: string;
  /** Called once the case is filed, so the page can drop the selection. */
  onSubmitted: () => void;
}

/** Upload proof for one target: the national ID for the account, proof of authority for a building. Re-mount (key) per target. */
export function EvidenceCard({ target, buildingName, onSubmitted }: EvidenceCardProps) {
  const { t } = useLanguage();
  const submit = useSubmitVerification();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const isAccount = target.type === 'account';

  function choose(picked: File | undefined) {
    if (!picked) return;
    if (!ACCEPTED_TYPES.includes(picked.type)) {
      setFile(null);
      setError(t('lister.verification.invalidType'));
      return;
    }
    setError(null);
    setFile(picked);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError(t('lister.verification.noFile'));
      return;
    }
    submit.mutate({ target, evidenceType: isAccount ? 'national_id' : 'proof_of_authority', file }, { onSuccess: onSubmitted });
  }

  return (
    <Bezel innerClassName="p-6 sm:p-8">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">{t('lister.verification.evidenceTitle')}</h2>
          {!isAccount && buildingName && <p className="text-[15px] leading-6 text-muted-foreground">{buildingName}</p>}
        </div>

        <div className="flex flex-col gap-2">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files[0]);
            }}
            className={cn(
              'flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-[1.5rem] bg-muted px-4 py-6 text-center transition-colors duration-500 ease-fluid focus-within:ring-2 focus-within:ring-ring hover:bg-tint',
              dragging && 'bg-accent',
              error && 'bg-destructive/10',
            )}
          >
            <input
              type="file"
              accept={ACCEPTED_TYPES.join(',')}
              className="sr-only"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'verification-file-error' : undefined}
              onChange={(e) => choose(e.target.files?.[0])}
            />
            <span className="flex size-12 items-center justify-center rounded-full bg-card text-foreground shadow-[inset_0_1px_1px_hsl(0_0%_100%/0.8)] dark:shadow-none">
              {file ? <FileIcon className="size-5" /> : <UploadIcon />}
            </span>
            {file ? (
              <>
                <span className="max-w-full truncate text-sm font-medium text-primary">{file.name}</span>
                <span className="text-xs text-muted-foreground">{t('lister.verification.dropChange')}</span>
              </>
            ) : (
              <>
                <span className="text-sm font-medium text-primary">{isAccount ? t('lister.verification.dropId') : t('lister.verification.drop')}</span>
              </>
            )}
          </label>
          {error && (
            <p id="verification-file-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <Button type="submit" variant="solid" size="lg" className="w-full justify-between" disabled={submit.isPending}>
          {submit.isPending ? t('lister.verification.submitting') : t('lister.verification.submitForReview')}
          <ButtonIcon>
            <ArrowUpRightIcon />
          </ButtonIcon>
        </Button>
      </form>
    </Bezel>
  );
}
