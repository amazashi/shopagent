import { Link } from 'react-router-dom';
import { HelpCircle, Images, Languages, Moon, Sun } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useI18n } from '../../i18n/context';

interface HomeNavbarProps {
  onHelpClick: () => void;
}

export function HomeNavbar({ onHelpClick }: HomeNavbarProps) {
  const { locale, setLocale, theme, toggleTheme } = useI18n();
  const { isAuthenticated } = useAuth();

  return (
    <header className="home-navbar">
      <Link to="/" className="home-brand">
        <img
          className="home-logo"
          src="/logo/v2_rdvabo.png"
          alt=""
          width={24}
          height={24}
        />
        <span className="home-brand-text">Dian Shang</span>
      </Link>

      <div className="home-navbar-actions">
        <button
          type="button"
          className="home-icon-btn"
          title={locale === 'zh' ? '公告与帮助' : 'Announcements & Help'}
          aria-label={locale === 'zh' ? '公告与帮助' : 'Announcements & Help'}
          onClick={onHelpClick}
        >
          <HelpCircle size={20} strokeWidth={1.5} />
        </button>

        <Link
          to={isAuthenticated ? '/gallery' : '/login?redirect=%2Fgallery'}
          className="home-icon-btn"
          title={locale === 'zh' ? '图库' : 'Gallery'}
          aria-label={locale === 'zh' ? '图库' : 'Gallery'}
        >
          <Images size={20} strokeWidth={1.5} />
        </Link>

        <button
          type="button"
          className="home-icon-btn"
          title={locale === 'zh' ? '日夜模式' : 'Theme'}
          aria-label={locale === 'zh' ? '日夜模式' : 'Theme'}
          onClick={toggleTheme}
        >
          {theme === 'light' ? (
            <Sun size={20} strokeWidth={1.5} />
          ) : (
            <Moon size={20} strokeWidth={1.5} />
          )}
        </button>

        <button
          type="button"
          className="home-icon-btn"
          title={locale === 'zh' ? '中英切换' : 'Language'}
          aria-label={locale === 'zh' ? '中英切换' : 'Language'}
          onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
        >
          <Languages size={20} strokeWidth={1.5} />
        </button>

        {isAuthenticated ? (
          <Link
            to="/my"
            className="home-avatar"
            title={locale === 'zh' ? '我的' : 'My account'}
          >
            <img
              src="https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=72&h=72&fit=crop&crop=face"
              alt=""
              width={32}
              height={32}
            />
          </Link>
        ) : (
          <Link
            to="/login"
            className="home-avatar"
            title={locale === 'zh' ? '登录' : 'Sign in'}
          >
            <img
              src="https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=72&h=72&fit=crop&crop=face"
              alt=""
              width={32}
              height={32}
            />
          </Link>
        )}
      </div>
    </header>
  );
}
