import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';

const HomePage = lazy(() => import('@/pages/HomePage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const BuildingDetailPage = lazy(() => import('@/pages/BuildingDetailPage'));
const UnitDetailPage = lazy(() => import('@/pages/UnitDetailPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

// Home and search are public (Guests can browse), so nothing here sits behind ProtectedRoute yet.
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/buildings/:buildingId" element={<BuildingDetailPage />} />
        <Route path="/space-types/:spaceTypeId" element={<UnitDetailPage />} />
        <Route path="*"element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
