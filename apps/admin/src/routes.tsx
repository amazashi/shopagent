import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestRoute, ProtectedRoute } from '@/routes/guards';
import { AdminLayout } from '@/layouts/AdminLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { UsersPage } from '@/pages/users/UsersPage';
import { UserDetailPage } from '@/pages/users/UserDetailPage';
import { GrantPage } from '@/pages/points/GrantPage';
import { TasksPage } from '@/pages/tasks/TasksPage';
import { TaskDetailPage } from '@/pages/tasks/TaskDetailPage';
import { ModelsPage } from '@/pages/models/ModelsPage';
import { ModelDetailPage } from '@/pages/models/ModelDetailPage';
import { InvitationsPage } from '@/pages/invitations/InvitationsPage';
import { AuditLogsPage } from '@/pages/audit/AuditLogsPage';
import { PointTransactionsPage } from '@/pages/transactions/PointTransactionsPage';
import { AnnouncementPage } from '@/pages/announcement/AnnouncementPage';
import { ProviderMetricsPage } from '@/pages/operations/ProviderMetricsPage';
import { ExplorePage } from '@/pages/explore/ExplorePage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AdminLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="users/:userId" element={<UserDetailPage />} />
          <Route path="points/grant" element={<GrantPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="tasks/:taskId" element={<TaskDetailPage />} />
          <Route path="models" element={<ModelsPage />} />
          <Route path="models/:modelCode" element={<ModelDetailPage />} />
          <Route path="invitations" element={<InvitationsPage />} />
          <Route path="announcement" element={<AnnouncementPage />} />
          <Route path="explore" element={<ExplorePage />} />
          <Route path="audit" element={<AuditLogsPage />} />
          <Route path="transactions" element={<PointTransactionsPage />} />
          <Route path="operations/providers" element={<ProviderMetricsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
