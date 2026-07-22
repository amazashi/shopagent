import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Coins,
  ListTodo,
  Boxes,
  Ticket,
  ScrollText,
  Receipt,
  LogOut,
  Megaphone,
  Activity,
  GalleryVerticalEnd,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthProvider';
import clsx from 'clsx';

const links = [
  { to: '/', label: '仪表盘', icon: LayoutDashboard, end: true },
  { to: '/users', label: '用户', icon: Users },
  { to: '/points/grant', label: '积分发放', icon: Coins },
  { to: '/tasks', label: '任务', icon: ListTodo },
  { to: '/operations/providers', label: 'Provider 监控', icon: Activity },
  { to: '/models', label: '模型定价', icon: Boxes },
  { to: '/invitations', label: '邀请码', icon: Ticket },
  { to: '/announcement', label: '公告与帮助', icon: Megaphone },
  { to: '/explore', label: 'Explore 样片', icon: GalleryVerticalEnd },
  { to: '/transactions', label: '积分流水', icon: Receipt },
  { to: '/audit', label: '审计日志', icon: ScrollText },
];

export function AdminLayout() {
  const { admin, logout } = useAuth();
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">ShopAgent Admin</div>
        <nav className="admin-nav">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => clsx('admin-nav-link', isActive && 'active')}
            >
              <link.icon size={16} />
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="admin-sidebar-footer">
          <div className="admin-user">{admin?.email}</div>
          <button type="button" className="btn ghost" onClick={logout}>
            <LogOut size={14} /> 退出
          </button>
        </div>
      </aside>
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
