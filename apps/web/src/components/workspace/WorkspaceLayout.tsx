import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { HistoricalQueue } from './HistoricalQueue';
import { WorkspaceSidebar } from './WorkspaceSidebar';

export function WorkspaceLayout() {
  const location = useLocation();
  const isExplore = location.pathname.startsWith('/explore');
  const isGallery = location.pathname.startsWith('/gallery');
  const isMy = location.pathname.startsWith('/my');
  const isHistoricalQueue = location.pathname.startsWith('/historical-queue');
  const hideQueue = isExplore || isGallery || isMy || isHistoricalQueue;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  return (
    <div className="ws-shell">
      <div className="ws-body">
        <WorkspaceSidebar />
        <main className={`ws-main${hideQueue ? ' ws-main--explore' : ''}`}>
          <Outlet />
        </main>
        {!hideQueue && <HistoricalQueue />}
      </div>
    </div>
  );
}
