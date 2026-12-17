import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { GuestRoute } from '@/components/auth/GuestRoute';
import { ListerRoute } from '@/components/auth/ListerRoute';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';

const HomePage = lazy(() => import('@/pages/HomePage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const BuildingDetailPage = lazy(() => import('@/pages/BuildingDetailPage'));
const UnitDetailPage = lazy(() => import('@/pages/UnitDetailPage'));
const ServicesPage = lazy(() => import('@/pages/ServicesPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const AcceptInvitePage = lazy(() => import('@/pages/AcceptInvitePage'));
const AccountPage = lazy(() => import('@/pages/AccountPage'));
const MyBuildingsPage = lazy(() => import('@/pages/MyBuildingsPage'));
const BuildingEditorPage = lazy(() => import('@/pages/BuildingEditorPage'));
const VerificationPage = lazy(() => import('@/pages/VerificationPage'));
const RemindersPage = lazy(() => import('@/pages/RemindersPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

// Browsing is public (Guests can search and read listings); only the account pages sit behind ProtectedRoute.
export function AppRoutes() {
  return (
    <Routes>
      {/* The weekly reminder link lands here: a card on its own, with no site header or footer. */}
      <Route element={<ProtectedRoute />}>
        <Route element={<ListerRoute />}>
          <Route path="/lister/reminders" element={<RemindersPage />} />
        </Route>
      </Route>
      <Route element={<AppLayout />}>
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/accept-invite/:token" element={<AcceptInvitePage />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/account" element={<AccountPage />} />
          <Route element={<ListerRoute />}>
            <Route path="/lister/buildings" element={<MyBuildingsPage />} />
            <Route path="/lister/buildings/new" element={<BuildingEditorPage />} />
            <Route path="/lister/buildings/:buildingId" element={<BuildingEditorPage />} />
            <Route path="/lister/verification" element={<VerificationPage />} />
          </Route>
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
