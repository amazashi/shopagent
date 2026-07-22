import { NavLink } from 'react-router-dom';

const TABS = [
  { path: '/ecommerce/video/viral-copy', label: 'Fission' },
  { path: '/ecommerce/video/translate', label: 'Translate' },
  { path: '/ecommerce/video/create', label: 'Create Video' },
] as const;

export function EcommerceVideoTabs() {
  return (
    <nav className="ws-ev-tabs">
      {TABS.map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          className={({ isActive }) => `ws-ev-tab${isActive ? ' active' : ''}`}
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
