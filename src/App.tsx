import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { PinLoginGate } from './components/PinLoginGate';
import { AuthProvider, ROL_LABELS, useAuth } from './store/authStore';
import { ThemeProvider, ThemeToggleButton } from './store/themeStore';
import { AdministracionView } from './views/AdministracionView';
import { CajaView } from './views/CajaView';
import { ClienteView } from './views/ClienteView';
import { CocinaView } from './views/CocinaView';
import { ResumenView } from './views/ResumenView';

type RouteMatch =
  | { view: 'cliente'; mesaNumero: number }
  | { view: 'caja' }
  | { view: 'cocina' }
  | { view: 'compras' }
  | { view: 'inventario' }
  | { view: 'cuentas'; initialTab?: 'cxp' | 'cxc' }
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
  if (clean === '/administracion' || clean === '/compras') {
    return { view: 'compras' };
  }
  if (clean === '/inventario') {
    return { view: 'inventario' };
  }
  if (clean === '/cuentas') {
    return { view: 'cuentas' };
  }
  if (clean === '/cxp') {
    return { view: 'cuentas', initialTab: 'cxp' };
  }
  if (clean === '/cxc') {
    return { view: 'cuentas', initialTab: 'cxc' };
  }
  if (clean === '/resumen' || clean === '/dueno') {
    return { view: 'resumen' };
  }
  return { view: 'caja' };
}

function RestrictedRoleView({
  destino,
  rolActual,
  rutaPermitida,
  labelPermitida,
  onNavigate,
  onSwitchUser,
}: {
  destino: string;
  rolActual: string;
  rutaPermitida: string;
  labelPermitida: string;
  onNavigate: (path: string) => void;
  onSwitchUser: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#FCF8F2] text-[#2A1A15] dark:bg-[#160F0D] dark:text-[#F8F1E6] flex items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggleButton />
      </div>
      <div className="max-w-md w-full bg-white border border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26] rounded-3xl p-7 text-center space-y-4 shadow-sm">
        <BrandLogo variant="mark" className="w-12 h-12 mx-auto" />
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E5BE73]/25 border border-[#E5BE73] text-[#CE5A11] dark:bg-[#2E1F1B] dark:border-[#CE5A11]/50 dark:text-[#E5BE73] text-[11px] font-semibold">
          <Lock className="w-3.5 h-3.5" />
          <span>Acceso restringido</span>
        </div>
        <h1 className="font-display text-xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
          Acceso restringido a {destino}
        </h1>
        <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0] leading-relaxed">
          Has iniciado sesión con el perfil <strong>{rolActual}</strong>, el cual no tiene privilegios para acceder a esta sección.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <button
            type="button"
            onClick={() => onNavigate(rutaPermitida)}
            className="flex-1 min-h-[42px] px-4 py-2 bg-[#CE5A11] text-white text-xs font-semibold rounded-xl hover:bg-[#B24B0C] transition-colors"
          >
            {labelPermitida}
          </button>
          <button
            type="button"
            onClick={onSwitchUser}
            className="flex-1 min-h-[42px] px-4 py-2 bg-[#F4EDE3] border border-[#E5D8C8] text-[#2A1A15] hover:border-[#6B453A] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#F8F1E6] dark:hover:border-[#E5BE73] text-xs font-semibold rounded-xl transition-colors"
          >
            Cambiar de PIN
          </button>
        </div>
      </div>
    </div>
  );
}

function AppRouter() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/caja');
  const [fromCajaDemo, setFromCajaDemo] = useState(false);
  const { user, logout } = useAuth();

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

  // La carta por QR en mesas es pública para los comensales
  if (route.view === 'cliente') {
    return (
      <ClienteView
        mesaNumero={route.mesaNumero}
        onNavigate={navigate}
        origenDemo={fromCajaDemo}
      />
    );
  }

  // Las vistas operativas requieren acceso con PIN
  if (!user) {
    const destinoLabel =
      route.view === 'cocina'
        ? 'Cocina (KDS)'
        : route.view === 'resumen'
          ? 'Resumen del Dueño'
          : route.view === 'compras'
            ? 'Compras'
            : route.view === 'inventario'
              ? 'Inventario'
              : route.view === 'cuentas'
                ? 'Cuentas (CXC y CXP)'
                : 'Caja';
    return <PinLoginGate destinoLabel={destinoLabel} onNavigate={navigate} />;
  }

  if (route.view === 'cocina') {
    return <CocinaView onNavigate={navigate} />;
  }

  if (route.view === 'compras' || route.view === 'inventario' || route.view === 'cuentas') {
    if (user.rol === 'cocina') {
      const destino =
        route.view === 'compras'
          ? 'Compras'
          : route.view === 'inventario'
            ? 'Inventario'
            : 'Cuentas (CXC y CXP)';
      return (
        <RestrictedRoleView
          destino={destino}
          rolActual={ROL_LABELS[user.rol]}
          rutaPermitida="/cocina"
          labelPermitida="Ir a Pantalla de Cocina"
          onNavigate={navigate}
          onSwitchUser={logout}
        />
      );
    }
    return (
      <AdministracionView
        key={route.view}
        section={route.view}
        initialCuentasTab={route.view === 'cuentas' ? route.initialTab : undefined}
        onNavigate={navigate}
      />
    );
  }

  if (route.view === 'resumen') {
    if (user.rol !== 'admin') {
      return (
        <RestrictedRoleView
          destino="Resumen del Dueño"
          rolActual={ROL_LABELS[user.rol]}
          rutaPermitida={user.rol === 'cocina' ? '/cocina' : '/caja'}
          labelPermitida={user.rol === 'cocina' ? 'Ir a Cocina' : 'Volver a Caja'}
          onNavigate={navigate}
          onSwitchUser={logout}
        />
      );
    }
    return <ResumenView onNavigate={navigate} />;
  }

  if (user.rol === 'cocina') {
    return (
      <RestrictedRoleView
        destino="Caja"
        rolActual={ROL_LABELS[user.rol]}
        rutaPermitida="/cocina"
        labelPermitida="Ir a Pantalla de Cocina"
        onNavigate={navigate}
        onSwitchUser={logout}
      />
    );
  }

  return <CajaView onNavigate={navigate} />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ThemeProvider>
  );
}
