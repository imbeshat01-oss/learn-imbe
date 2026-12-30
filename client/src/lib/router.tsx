import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';

interface RouterContextValue {
  pathname: string;
  search: string;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterContextValue>({
  pathname: '/',
  search: '',
  navigate: () => {}
});

function parseHash(): { pathname: string; search: string } {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const qIdx = raw.indexOf('?');
  if (qIdx === -1) return { pathname: raw.startsWith('/') ? raw : `/${raw}`, search: '' };
  const p = raw.slice(0, qIdx);
  return { pathname: p.startsWith('/') ? p : `/${p}`, search: raw.slice(qIdx) };
}

export function HashRouter({ children }: { children: React.ReactNode }) {
  const [loc, setLoc] = useState(parseHash);

  useEffect(() => {
    const onHash = () => {
      setLoc(parseHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    const target = to.startsWith('/') ? `#${to}` : `#/${to}`;
    if (opts?.replace) {
      window.location.replace(target);
      setLoc(parseHash());
    } else {
      window.location.hash = target;
    }
  }, []);

  return (
    <RouterContext.Provider value={{ pathname: loc.pathname, search: loc.search, navigate }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useLocation() {
  const { pathname, search } = useContext(RouterContext);
  return { pathname, search };
}

export function useNavigate() {
  return useContext(RouterContext).navigate;
}

export function useSearchParams(): [URLSearchParams, (next: Record<string, string>) => void] {
  const { pathname, search, navigate } = useContext(RouterContext);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const setParams = useCallback((next: Record<string, string>) => {
    const sp = new URLSearchParams(next);
    const qs = sp.toString();
    navigate(qs ? `${pathname}?${qs}` : pathname, { replace: true });
  }, [pathname, navigate]);
  return [params, setParams];
}

export function Route(_props: { path: string; element: React.ReactNode }) {
  return null;
}

export function Navigate({ to, replace }: { to: string; replace?: boolean }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(to, { replace });
  }, [to, replace, navigate]);
  return null;
}

export function Routes({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const items = React.Children.toArray(children) as React.ReactElement<{ path: string; element: React.ReactNode }>[];
  const exact = items.find((c) => c.props?.path === pathname);
  const fallback = items.find((c) => c.props?.path === '*');
  const match = exact || fallback;
  return match ? <>{match.props.element}</> : null;
}

export function NavLink({
  to,
  end,
  onClick,
  className,
  children
}: {
  to: string;
  end?: boolean;
  onClick?: () => void;
  className: string | ((props: { isActive: boolean }) => string);
  children: React.ReactNode;
}) {
  const { pathname, navigate } = useContext(RouterContext);
  const isActive = end ? pathname === to : pathname === to || (to !== '/' && pathname.startsWith(to));
  const cls = typeof className === 'function' ? className({ isActive }) : className;
  return (
    <a
      href={`#${to}`}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
        navigate(to);
      }}
      className={cls}
    >
      {children}
    </a>
  );
}
