import { NavLink } from 'react-router-dom';

const TABS = [
  { path: '/free-mode/video/text-video', label: 'Text-video' },
  { path: '/free-mode/video/image-video', label: 'Image-video' },
  { path: '/free-mode/video/reference-video', label: 'Reference video' },
  { path: '/free-mode/video/edit-videos', label: 'Edit videos' },
] as const;

export function FreeModeVideoTabs() {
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
