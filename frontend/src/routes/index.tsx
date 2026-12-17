import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AdminRoute } from '@/components/auth/AdminRoute';
import { AgentRoute } from '@/components/auth/AgentRoute';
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

// Release 2 pages. Placeholders until their owner overwrites the file (routes stay as registered here).
const PassPage = lazy(() => import('@/pages/PassPage'));
const AssistedSearchPage = lazy(() => import('@/pages/AssistedSearchPage'));
const AssistedSearchDetailPage = lazy(() => import('@/pages/AssistedSearchDetailPage'));
const AssistedSearchAgentQueuePage = lazy(() => import('@/pages/AssistedSearchAgentQueuePage'));
const AssistedSearchAgentWorkspacePage = lazy(() => import('@/pages/AssistedSearchAgentWorkspacePage'));
const AssistedSearchQueuePage = lazy(() => import('@/pages/admin/AssistedSearchQueuePage'));
const AssistedSearchAdminDetailPage = lazy(() => import('@/pages/admin/AssistedSearchAdminDetailPage'));
const AssistedSearchSettingsPage = lazy(() => import('@/pages/admin/AssistedSearchSettingsPage'));
const EarningsPage = lazy(() => import('@/pages/EarningsPage'));
const EarningsSummaryPage = lazy(() => import('@/pages/admin/EarningsSummaryPage'));
const EarningsPersonPage = lazy(() => import('@/pages/admin/EarningsPersonPage'));
const VisitsDuePage = lazy(() => import('@/pages/VisitsDuePage'));
const VisitsRecordPage = lazy(() => import('@/pages/VisitsRecordPage'));
const VisitsReportReviewPage = lazy(() => import('@/pages/VisitsReportReviewPage'));
const VisitsRewardConsentPage = lazy(() => import('@/pages/VisitsRewardConsentPage'));
const CaretakerReportsPage = lazy(() => import('@/pages/CaretakerReportsPage'));
const VisitsCoveragePage = lazy(() => import('@/pages/admin/VisitsCoveragePage'));
const ViewingsPage = lazy(() => import('@/pages/ViewingsPage'));
const ViewingSessionsPage = lazy(() => import('@/pages/lister/ViewingSessionsPage'));
const AlertsPage = lazy(() => import('@/pages/AlertsPage'));
const AlertUnsubscribePage = lazy(() => import('@/pages/AlertUnsubscribePage'));
const ReviewModerationPage = lazy(() => import('@/pages/admin/ReviewModerationPage'));
const AdCampaignsPage = lazy(() => import('@/pages/admin/ads/AdCampaignsPage'));
const AdPlacementsPage = lazy(() => import('@/pages/admin/ads/AdPlacementsPage'));
const AdProvidersPage = lazy(() => import('@/pages/admin/ads/AdProvidersPage'));
const AdSlotsPage = lazy(() => import('@/pages/admin/ads/AdSlotsPage'));
const AdReportPage = lazy(() => import('@/pages/admin/ads/AdReportPage'));
const BuildingVideosPage = lazy(() => import('@/pages/BuildingVideosPage'));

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
            {/* Release 2: viewing sessions (maintainers and Admins) and video tours (agents and Admins upload; landlords only view). */}
            <Route path="/lister/buildings/:buildingId/viewing-sessions" element={<ViewingSessionsPage />} />
            <Route path="/lister/buildings/:buildingId/videos" element={<BuildingVideosPage />} />
          </Route>

          {/* Release 2, any signed-in user: the pass, assisted search (hunter side), viewings, alerts. */}
          <Route path="/pass" element={<PassPage />} />
          <Route path="/assisted-search" element={<AssistedSearchPage />} />
          <Route path="/assisted-search/:searchId" element={<AssistedSearchDetailPage />} />
          <Route path="/viewings" element={<ViewingsPage />} />
          <Route path="/alerts" element={<AlertsPage />} />

          {/* Release 2, Azkeja agents and caretakers (the agent role). Pages for one agent type check agentType themselves. */}
          <Route element={<AgentRoute />}>
            <Route path="/earnings" element={<EarningsPage />} />
            <Route path="/agent/assisted-searches" element={<AssistedSearchAgentQueuePage />} />
            <Route path="/agent/assisted-searches/:searchId" element={<AssistedSearchAgentWorkspacePage />} />
            <Route path="/agent/visits" element={<VisitsDuePage />} />
            <Route path="/agent/visits/:buildingId/new" element={<VisitsRecordPage />} />
            <Route path="/agent/vacancy-reports" element={<VisitsReportReviewPage />} />
            <Route path="/agent/buildings/:buildingId/reward-consent" element={<VisitsRewardConsentPage />} />
            <Route path="/caretaker/vacancy-reports" element={<CaretakerReportsPage />} />
          </Route>

          {/* Release 2, Admin only. */}
          <Route element={<AdminRoute />}>
            <Route path="/admin/assisted-searches" element={<AssistedSearchQueuePage />} />
            <Route path="/admin/assisted-searches/:searchId" element={<AssistedSearchAdminDetailPage />} />
            <Route path="/admin/assisted-search/settings" element={<AssistedSearchSettingsPage />} />
            <Route path="/admin/earnings" element={<EarningsSummaryPage />} />
            <Route path="/admin/earnings/:userId" element={<EarningsPersonPage />} />
            <Route path="/admin/visits" element={<VisitsCoveragePage />} />
            <Route path="/admin/reviews" element={<ReviewModerationPage />} />
            <Route path="/admin/ads/campaigns" element={<AdCampaignsPage />} />
            <Route path="/admin/ads/placements" element={<AdPlacementsPage />} />
            <Route path="/admin/ads/providers" element={<AdProvidersPage />} />
            <Route path="/admin/ads/slots" element={<AdSlotsPage />} />
            <Route path="/admin/ads/report" element={<AdReportPage />} />
          </Route>
        </Route>
        {/* Release 2, public: the e-mail unsubscribe link of a vacancy alert (no login needed). */}
        <Route path="/alerts/unsubscribe" element={<AlertUnsubscribePage />} />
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
