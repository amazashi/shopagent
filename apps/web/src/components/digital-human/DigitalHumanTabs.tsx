import { NavLink } from 'react-router-dom';

const TABS = [
  { path: '/digital-human/text-channel', label: 'Text Channel' },
  { path: '/digital-human/voice-driven', label: 'Voice Driven' },
] as const;

export function DigitalHumanTabs() {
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
