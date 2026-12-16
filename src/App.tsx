import { useCallback, useEffect, useState } from 'react';
import { CajaView } from './views/CajaView';
import { ClienteView } from './views/ClienteView';
import { CocinaView } from './views/CocinaView';
import { ResumenView } from './views/ResumenView';

type RouteMatch =
  | { view: 'cliente'; mesaNumero: number }
  | { view: 'caja' }
  | { view: 'cocina' }
  | { view: 'resumen' };

function parsePathname(pathname: string): RouteMatch {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const mesaMatch = clean.match(/^\/mesa\/(\d+)$/i);
  if (mesaMatch) {
    const num = Number(mesaMatch[1]);
    return { view: 'cliente', mesaNumero: num };
  }
  if (clean === '/cocina') {
    return { view: 'cocina' };
  }
  if (clean === '/resumen' || clean === '/dueno') {
    return { view: 'resumen' };
  }
  return { view: 'caja' };
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/caja');
  const [fromCajaDemo, setFromCajaDemo] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname || '/caja');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((path: string, opts?: { fromCajaDemo?: boolean }) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setFromCajaDemo(opts?.fromCajaDemo ?? path.startsWith('/mesa/'));
    setPathname(path);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const route = parsePathname(pathname);

  if (route.view === 'cliente') {
    return (
      <ClienteView
        mesaNumero={route.mesaNumero}
        onNavigate={navigate}
        origenDemo={fromCajaDemo}
      />
    );
  }

  if (route.view === 'cocina') {
    return <CocinaView onNavigate={navigate} />;
  }

  if (route.view === 'resumen') {
    return <ResumenView onNavigate={navigate} />;
  }

  return <CajaView onNavigate={navigate} />;
}
