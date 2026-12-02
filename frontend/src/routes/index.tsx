import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { GuestRoute } from '@/components/auth/GuestRoute';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';

const HomePage = lazy(() => import('@/pages/HomePage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const BuildingDetailPage = lazy(() => import('@/pages/BuildingDetailPage'));
const UnitDetailPage = lazy(() => import('@/pages/UnitDetailPage'));
const ServicesPage = lazy(() => import('@/pages/ServicesPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const AccountPage = lazy(() => import('@/pages/AccountPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

// Browsing is public (Guests can search and read listings); only the account pages sit behind ProtectedRoute.
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/account" element={<AccountPage />} />
        </Route>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/buildings/:buildingId" element={<BuildingDetailPage />} />
        <Route path="/space-types/:spaceTypeId" element={<UnitDetailPage />} />
        <Route path="*"element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
