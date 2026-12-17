import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { Charge, MyPass } from '@/types/pass';

export function makePass(overrides: Partial<MyPass> = {}): MyPass {
  return {
    required: true,
    price: { amountKes: 200, durationDays: 14 },
    active: false,
    entitled: false,
    current: null,
    lastExpiredAt: null,
    canPurchase: true,
    extendsTo: null,
    pendingCharge: null,
    ...overrides,
  };
}

export function makeCharge(overrides: Partial<Charge> = {}): Charge {
  return {
    id: 'ch-1',
    purpose: 'pass',
    status: 'pending',
    amountKes: 200,
    failureCode: null,
    mpesaReceipt: null,
    createdAt: new Date().toISOString(),
    paidAt: null,
    settledAt: null,
    expiresAt: null,
    ...overrides,
  };
}

/** Renders `ui` with the query client, router and language the app provides. */
export function renderWithProviders(ui: React.ReactElement, route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <LanguageProvider>{ui}</LanguageProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
