import { Bot, Clock, Clapperboard, FileText, Star } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { useI18n } from '../../i18n/context';

const MAIN_NAV = [
  {
    path: '/ecommerce/video',
    labelZh: 'E-Commerce',
    labelEn: 'E-Commerce',
    icon: Clapperboard,
  },
  {
    path: '/digital-human',
    labelZh: 'Digital Human',
    labelEn: 'Digital Human',
    icon: Bot,
  },
  {
    path: '/free-mode',
    labelZh: 'Free Mode',
    labelEn: 'Free Mode',
    icon: Clock,
  },
  {
    path: '/explore',
    labelZh: 'Explore',
    labelEn: 'Explore',
    icon: FileText,
  },
] as const;

export function WorkspaceSidebar() {
  const navigate = useNavigate();
  const { locale, t } = useI18n();
  const { credits } = useAuth();
  const location = useLocation();

  return (
    <aside className="ws-sidebar">
      <div className="ws-sidebar-nav">
        <div className="ws-sidebar-title">
          {locale === 'zh' ? 'General Function' : 'General Function'}
        </div>
        {MAIN_NAV.map((item) => {
          const Icon = item.icon;
          const isEcommerceActive =
            item.path === '/ecommerce/video' && location.pathname.startsWith('/ecommerce');
          const isDigitalHumanActive =
            item.path === '/digital-human' && location.pathname.startsWith('/digital-human');
          const isFreeModeActive =
            item.path === '/free-mode' && location.pathname.startsWith('/free-mode');
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `ws-nav-item${isActive || isEcommerceActive || isDigitalHumanActive || isFreeModeActive ? ' active' : ''}`
              }
            >
              <Icon size={18} strokeWidth={1.5} />
              <span>{locale === 'zh' ? item.labelZh : item.labelEn}</span>
            </NavLink>
          );
        })}
      </div>

      <div className="ws-points-card">
        <div className="ws-points-value">
          <Star size={13} fill="#f59e0b" stroke="#f59e0b" />
          <span>{credits?.toLocaleString() ?? '0'}</span>
        </div>
        <button type="button" className="ws-points-btn" onClick={() => navigate('/top-up')}>
          {t.common.topUp}
        </button>
      </div>
    </aside>
  );
}
