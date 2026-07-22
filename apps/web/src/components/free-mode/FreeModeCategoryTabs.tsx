import { NavLink, useLocation } from 'react-router-dom';

const CATEGORIES = [
  { path: '/free-mode/video/text-video', label: 'Video', prefix: '/free-mode/video' },
  { path: '/free-mode/image/text-image', label: 'Image', prefix: '/free-mode/image' },
] as const;

export function FreeModeCategoryTabs() {
  const location = useLocation();

  return (
    <nav className="ws-ev-tabs ws-fm-category-tabs">
      {CATEGORIES.map((tab) => {
        const isActive = location.pathname.startsWith(tab.prefix);
        return (
          <NavLink
            key={tab.label}
            to={tab.path}
            className={`ws-ev-tab${isActive ? ' active' : ''}`}
          >
            {tab.label}
          </NavLink>
        );
      })}
    </nav>
  );
}
