import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import { useTimer } from '../context/TimerContext';
import { apiFetch, peekApiCache } from '../lib/api';

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  hideBottomNav?: boolean;
}

const PRIMARY_NAV = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/learn', label: 'Learn', icon: 'menu_book' },
  { to: '/ai', label: 'AI', desktopLabel: 'AI Assistant', icon: 'auto_awesome' },
  { to: '/focus', label: 'Focus', icon: 'timer' },
  { to: '/rooms', label: 'Rooms', desktopLabel: 'Study Rooms', icon: 'groups' },
];

const SECONDARY_NAV = [
  { to: '/tasks', label: 'Tasks & Plan', icon: 'check_circle' },
  { to: '/community', label: 'Community', icon: 'forum' },
  { to: '/resources', label: 'Resources', icon: 'bookmarks' },
  { to: '/career', label: 'Career', icon: 'work' },
  { to: '/profile', label: 'Profile & Settings', icon: 'settings' },
];

export function AppShell({ title, subtitle, headerRight, children, hideBottomNav = false }: AppShellProps) {
  const { user, logout } = useAuth();
  const { running, remainingSec, formatDisplay } = useTimer();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<any[]>(
    () => peekApiCache<{ notifications: any[] }>('/notifications', 30000)?.notifications || []
  );

  const loadNotifs = async () => {
    try {
      const data = await apiFetch<{ notifications: any[] }>('/notifications');
      setNotifs(data.notifications || []);
    } catch {}
  };

  useEffect(() => {
    loadNotifs();
  }, [location.pathname]);

  const unreadCount = notifs.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      setNotifs((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch {}
  };

  return (
    <div className="min-h-screen bg-void text-primary-text flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] lg:shrink-0 bg-surface/95 border-r border-white/[0.10] px-md py-xl justify-between sticky top-0 h-screen">
        <div className="flex flex-col gap-xl overflow-y-auto no-scrollbar">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-sm px-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan rounded-control"
          >
            <img
              src="/images/learn-imbe-logo.png"
              alt="Learn Imbe"
              className="w-9 h-9 rounded-control object-cover border border-white/15 shadow-[0_6px_18px_rgba(40,107,255,0.35)] shrink-0"
            />
            <span className="font-headline text-title-md text-primary-text">Learn Imbe</span>
          </button>

          <nav aria-label="Primary workspace navigation" className="flex flex-col gap-xs">
            {[...PRIMARY_NAV, ...SECONDARY_NAV.filter((i) => i.to !== '/profile')].map((item) => {
              const active =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname === item.to || location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={() =>
                    `relative flex items-center gap-md px-md py-sm rounded-control font-label text-label-lg transition-all duration-nav-switch ease-spring imbe-press ${
                      active
                        ? 'glass-active text-primary-text shadow-[0_6px_18px_rgba(40,107,255,0.18)]'
                        : 'text-secondary-text hover:text-primary-text hover:bg-white/[0.05] hover:translate-x-[2px]'
                    }`
                  }
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-pill bg-cyan shadow-[0_0_8px_rgba(67,217,255,0.8)]"
                    />
                  )}
                  <span className={`material-symbols-outlined text-[20px] transition-transform duration-nav-switch ${active ? 'text-cyan scale-105' : ''}`}>
                    {item.icon}
                  </span>
                  <span>{(item as any).desktopLabel || item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="flex flex-col gap-sm pt-md border-t border-white/[0.08]">
            <span className="px-md font-label text-label-sm text-secondary-text uppercase tracking-wider">
              Pinned spaces
            </span>
            <button
              type="button"
              onClick={() => navigate('/focus')}
              className="flex items-center justify-between px-md py-xs rounded-control text-body-md text-secondary-text hover:text-primary-text hover:bg-white/[0.04]"
            >
              <span className="truncate">Organic Chem · Ch. 4</span>
              <span className={`w-2 h-2 rounded-pill ${running ? 'bg-cyan animate-pulse' : 'bg-cyan/70'}`} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/rooms')}
              className="flex items-center justify-between px-md py-xs rounded-control text-body-md text-secondary-text hover:text-primary-text hover:bg-white/[0.04]"
            >
              <span className="truncate">Quiet STEM Room</span>
              <span className="font-label text-label-sm text-secondary-text tabular-nums">Live</span>
            </button>
          </div>
        </div>

        <div className="pt-md border-t border-white/[0.08] flex items-center justify-between gap-sm px-xs">
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="flex items-center gap-sm min-w-0 text-left hover:opacity-90"
          >
            <img
              src={user?.avatarUrl || '/images/avatar-maya.png'}
              alt={user?.name || 'Student'}
              className="w-9 h-9 rounded-pill object-cover border border-white/[0.18]"
            />
            <div className="min-w-0">
              <div className="font-label text-label-md text-primary-text truncate">{user?.name}</div>
              <div className="font-body text-label-sm text-secondary-text truncate">{user?.major}</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            aria-label="Profile and settings"
            className="w-8 h-8 rounded-pill flex items-center justify-center text-secondary-text hover:text-primary-text hover:bg-white/[0.06]"
          >
            <span className="material-symbols-outlined text-[18px]">settings</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        {/* Atmospheric Aurora Glows */}
        <div aria-hidden="true" className="pointer-events-none fixed -top-20 -left-16 w-72 h-72 rounded-pill bg-electric-blue/15 blur-3xl imbe-aurora-float" />
        <div aria-hidden="true" className="pointer-events-none fixed top-24 -right-16 w-80 h-80 rounded-pill bg-aurora-purple/15 blur-3xl imbe-aurora-float" />
        <div aria-hidden="true" className="pointer-events-none fixed top-[420px] left-1/2 -translate-x-1/2 w-64 h-64 rounded-pill bg-cyan/10 blur-3xl" />

        <div className="relative z-10 max-w-[460px] md:max-w-[760px] lg:max-w-[1160px] mx-auto px-lg lg:px-2xl pt-xl lg:pt-2xl pb-[112px] lg:pb-3xl flex flex-col gap-xl">
          {/* Top Utility Header */}
          <header className="flex items-start justify-between gap-md">
            <div className="flex items-center gap-sm min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open all modules menu"
                className="lg:hidden inline-flex items-center justify-center w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-pill glass-primary text-primary-text shrink-0"
              >
                <span className="material-symbols-outlined text-[19px]">menu</span>
              </button>
              <div className="flex flex-col gap-xs min-w-0">
                <h1 className="font-headline text-[19px] leading-[24px] sm:text-headline-lg-mobile lg:text-headline-lg text-primary-text truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="font-body text-[13px] leading-[18px] sm:text-body-md text-secondary-text tabular-nums truncate">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-xs sm:gap-sm shrink-0">
              {running && location.pathname !== '/focus' && (
                <button
                  type="button"
                  onClick={() => navigate('/focus')}
                  className="hidden sm:inline-flex items-center gap-xs px-md h-[40px] rounded-pill glass-active font-label text-label-md text-primary-text tabular-nums"
                >
                  <span className="w-2 h-2 rounded-pill bg-cyan animate-pulse" />
                  <span>{formatDisplay(remainingSec)}</span>
                </button>
              )}
              {headerRight}
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Open notifications"
                className="relative inline-flex items-center justify-center w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-pill glass-primary text-primary-text hover:bg-white/[0.12] active:scale-[0.98] transition-transform duration-button-press"
              >
                <span className="material-symbols-outlined text-[19px]">notifications</span>
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 inline-block w-2 h-2 rounded-pill bg-cyan shadow-[0_0_8px_rgba(67,217,255,0.7)]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                aria-label="Open profile"
                className="inline-flex items-center justify-center w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-pill border border-white/[0.18] overflow-hidden hover:border-cyan/60"
              >
                <img
                  src={user?.avatarUrl || '/images/avatar-maya.png'}
                  alt={user?.name || 'Profile'}
                  className="w-full h-full object-cover"
                />
              </button>
            </div>
          </header>

          <div key={location.pathname} className="imbe-enter flex flex-col gap-xl">
            {children}
          </div>
        </div>
      </div>

      {/* Mobile Floating Pill Bottom Navigation */}
      {!hideBottomNav && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[406px] rounded-pill bg-surface-elevated/90 backdrop-blur-2xl border border-white/[0.16] shadow-[0_14px_32px_rgba(0,0,0,0.55)] px-sm py-xs grid grid-cols-5 gap-xs"
        >
          {PRIMARY_NAV.map((item) => {
            const active =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname === item.to || location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={() =>
                  `flex flex-col items-center justify-center py-xs rounded-pill transition-all duration-nav-switch ease-spring imbe-press ${
                    active
                      ? 'bg-electric-blue/[0.22] border border-electric-blue/45 text-primary-text shadow-[0_4px_14px_rgba(40,107,255,0.24)]'
                      : 'text-secondary-text hover:text-primary-text'
                  }`
                }
              >
                <span className={`material-symbols-outlined text-[20px] transition-transform duration-nav-switch ${active ? 'text-cyan scale-110' : ''}`}>
                  {item.icon}
                </span>
                <span className="font-label text-[11px] leading-tight mt-[2px]">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      {/* Mobile All-Modules Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm imbe-backdrop-in" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 w-[280px] max-w-[82vw] h-full bg-surface border-r border-white/[0.14] p-lg flex flex-col justify-between imbe-drawer-in">
            <div className="flex flex-col gap-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-sm">
                  <img
                    src="/images/learn-imbe-logo.png"
                    alt="Learn Imbe"
                    className="w-8 h-8 rounded-control object-cover border border-white/15 shadow-[0_6px_18px_rgba(40,107,255,0.35)] shrink-0"
                  />
                  <span className="font-headline text-title-md text-primary-text">Learn Imbe</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="w-9 h-9 rounded-pill glass-primary flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
              <div className="flex flex-col gap-xs">
                {[...PRIMARY_NAV, ...SECONDARY_NAV].map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-md px-md py-sm rounded-control font-label text-label-lg ${
                        isActive ? 'glass-active text-primary-text' : 'text-secondary-text hover:text-primary-text'
                      }`
                    }
                  >
                    <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                    <span>{(item as any).desktopLabel || item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                logout();
              }}
              className="flex items-center justify-center gap-sm min-h-[44px] rounded-control bg-error/15 border border-error/40 text-error font-label text-label-lg"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}

      {/* Notifications Modal */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-lg">
          <div className="fixed inset-0 bg-black/65 backdrop-blur-sm imbe-backdrop-in" onClick={() => setNotifOpen(false)} />
          <div className="relative z-10 w-full max-w-[420px] rounded-hero glass-elevated p-xl flex flex-col gap-md imbe-modal-in">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md-mobile text-primary-text">Notifications</h2>
              <div className="flex items-center gap-sm">
                {unreadCount > 0 && (
                  <button type="button" onClick={markAllRead} className="font-label text-label-md text-cyan hover:underline">
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="w-9 h-9 rounded-pill glass-primary flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-sm max-h-[340px] overflow-y-auto">
              {notifs.length === 0 ? (
                <p className="text-body-md text-secondary-text py-md text-center">No notifications yet.</p>
              ) : (
                notifs.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-card p-md border ${n.is_read ? 'glass-quiet' : 'glass-active'}`}
                  >
                    <div className="font-title text-label-lg text-primary-text">{n.title}</div>
                    <p className="font-body text-body-md text-secondary-text mt-xs">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
