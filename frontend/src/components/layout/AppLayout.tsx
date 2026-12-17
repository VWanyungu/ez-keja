import { Outlet } from 'react-router-dom';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';

/** The sticky header overlays each page's top section; -mt-16 is its 64px height. */
export function AppLayout() {
  return (
    <div className="relative min-h-screen">
      <SiteHeader />
      <main className="-mt-16">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}
