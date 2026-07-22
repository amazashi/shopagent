import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { contentApi, type AnnouncementConfig } from '@/api/content';
import { HelpModal } from '../components/home/HelpModal';
import { HomeNavbar } from '../components/home/HomeNavbar';
import { MockDevConsole } from '@/components/dev/MockDevConsole';

const SEEN_VERSION_KEY = 'dianshang_help_seen_version';

export function RootLayout() {
  const [helpOpen, setHelpOpen] = useState(false);
  const [announcement, setAnnouncement] = useState<AnnouncementConfig | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    let cancelled = false;

    void contentApi
      .getAnnouncement()
      .then((data) => {
        if (cancelled) return;
        setAnnouncement(data);

        if (!data.enabled) return;
        if (pathname !== '/') return;

        const seenRaw = localStorage.getItem(SEEN_VERSION_KEY);
        const seenVersion = seenRaw ? Number(seenRaw) : 0;
        if (!Number.isFinite(seenVersion) || seenVersion < data.version) {
          setHelpOpen(true);
          localStorage.setItem(SEEN_VERSION_KEY, String(data.version));
        }
      })
      .catch(() => {
        // Keep hard-coded fallback inside HelpModal when API is unavailable.
        if (cancelled) return;
        if (pathname !== '/') return;
        const seenRaw = localStorage.getItem(SEEN_VERSION_KEY);
        if (!seenRaw) {
          setHelpOpen(true);
          localStorage.setItem(SEEN_VERSION_KEY, '1');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <div className="app-root">
      <HomeNavbar onHelpClick={() => setHelpOpen(true)} />
      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        announcement={announcement}
      />
      <MockDevConsole />
      <Outlet />
    </div>
  );
}
