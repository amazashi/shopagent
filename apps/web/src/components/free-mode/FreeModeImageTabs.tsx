import { NavLink } from 'react-router-dom';

const TABS = [
  { path: '/free-mode/image/text-image', label: 'Text-Image' },
  { path: '/free-mode/image/edit-image', label: 'Edit-Image' },
  { path: '/free-mode/image/image-fusion', label: 'Image-Fusion' },
] as const;

export function FreeModeImageTabs() {
  return (
    <nav className="ws-ev-tabs ws-fm-sub-tabs">
      {TABS.map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          className={({ isActive }) => `ws-ev-tab ws-fm-sub-tab${isActive ? ' active' : ''}`}
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
