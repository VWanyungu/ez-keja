import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { buildingCase, needsEvidence, stateOf } from '@/components/lister/verification/cases';
import { EvidenceCard } from '@/components/lister/verification/EvidenceCard';
import type { VerificationCase } from '@/types/lister';

const make = (over: Partial<VerificationCase>): VerificationCase => ({
  id: 'c',
  subjectType: 'building',
  building: { id: 'b1', name: 'Mountain View' },
  status: 'pending',
  submittedAt: '2026-11-20T08:00:00Z',
  decidedAt: null,
  revokedAt: null,
  reason: null,
  evidenceTypes: [],
  ...over,
});

describe('verification cases', () => {
  it('takes the latest live case for a building', () => {
    const cases = [
      make({ id: 'old', status: 'rejected', submittedAt: '2026-10-01T08:00:00Z' }),
      make({ id: 'new', status: 'pending' }),
      make({ id: 'gone', status: 'superseded', submittedAt: '2026-12-01T08:00:00Z' }),
      make({ id: 'other', building: { id: 'b2', name: 'Other' } }),
    ];
    expect(buildingCase(cases, 'b1')?.id).toBe('new');
    expect(buildingCase(cases, 'zz')).toBeUndefined();
  });

  it('asks for evidence when nothing is filed or it was turned down', () => {
    expect(needsEvidence(stateOf(undefined))).toBe(true);
    expect(needsEvidence(stateOf(make({ status: 'rejected' })))).toBe(true);
    expect(needsEvidence(stateOf(make({ status: 'pending' })))).toBe(false);
  });
});

describe('EvidenceCard', () => {
  function renderCard() {
    return render(
      <QueryClientProvider client={new QueryClient()}>
        <LanguageProvider>
          <EvidenceCard target={{ type: 'building', buildingId: 'b1' }} buildingName="Matasia Gardens" onSubmitted={vi.fn()} />
        </LanguageProvider>
      </QueryClientProvider>,
    );
  }

  it('rejects a file that is not a JPEG, PNG or PDF', async () => {
    renderCard();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.setup({ applyAccept: false }).upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Use a JPEG, PNG or PDF file.');
  });

  it('shows the chosen file name and asks for a file on an empty submit', async () => {
    renderCard();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /submit for review/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a file first.');
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(['x'], 'letter.pdf', { type: 'application/pdf' }));
    expect(screen.getByText('letter.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
