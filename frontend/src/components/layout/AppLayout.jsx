import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import WorkingClassBar from './WorkingClassBar';
import { useAuth } from '../../context/AuthContext';
import { ClassProvider } from '../../context/ClassContext';
import { useToast } from '../common/Toast';
import { FullPageSpinner } from '../common/Spinner';
import './layout.css';
import '../../styles/app-chrome.css';

const SIDEBAR_ID = 'evsu-sidebar';

/** Authenticated instructor shell: sidebar (drawer on small screens), top bar, page content. */
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const location = useLocation();

  // Each page eases in when the address changes. The animation is restarted on the wrapper itself
  // (the page is not remounted), so a page keeps its state when only its address changes.
  const pageRef = useRef(null);
  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    page.classList.remove('evsu-page--in');
    void page.offsetWidth; // let the browser notice the class went away, so adding it starts the animation again
    page.classList.add('evsu-page--in');
  }, [location.pathname]);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setSidebarOpen(false), [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch {
      toast.error('Could not sign out. You are still signed in. Check your internet and try again.');
      return;
    }
    toast.info('You have been logged out.');
    navigate('/login', { replace: true });
  }, [logout, navigate, toast]);

  return (
    <ClassProvider>
      <div className="evsu-shell">
        <a href="#main-content" className="evsu-skip-link">Skip to main content</a>
        <Sidebar id={SIDEBAR_ID} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        {sidebarOpen && <div className="evsu-drawer-backdrop d-lg-none" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}
        <div className="evsu-main">
          <Topbar
            sidebarId={SIDEBAR_ID}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((open) => !open)}
            onLogout={handleLogout}
          />
          <main id="main-content" className="evsu-content" tabIndex={-1}>
            <WorkingClassBar />
            <div ref={pageRef} className="evsu-page evsu-page--in">
              <Suspense fallback={<FullPageSpinner label="Loading page…" />}>
                <Outlet />
              </Suspense>
            </div>
          </main>
        </div>
      </div>
    </ClassProvider>
  );
}
