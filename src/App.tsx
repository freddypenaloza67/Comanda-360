import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { LicenseGateView } from './components/LicenseGateView';
import { LicenseManagerModal } from './components/LicenseManagerModal';
import { PinLoginGate } from './components/PinLoginGate';
import { AuthProvider, ROL_LABELS, useAuth } from './store/authStore';
import { BusinessConfigProvider } from './store/businessConfigStore';
import { LicenseProvider, useLicense } from './store/licenseStore';
import { ThemeProvider, ThemeToggleButton } from './store/themeStore';
import { AdministracionView } from './views/AdministracionView';
import { CajaView } from './views/CajaView';
import { ClienteView } from './views/ClienteView';
import { CocinaView } from './views/CocinaView';
import { ConfiguracionView } from './views/ConfiguracionView';
import { ResumenView } from './views/ResumenView';

type RouteMatch =
  | { view: 'cliente'; mesaNumero: number }
  | { view: 'caja' }
  | { view: 'cocina' }
  | { view: 'compras' }
  | { view: 'inventario' }
  | { view: 'cuentas'; initialTab?: 'cxp' | 'cxc' }
  | { view: 'resumen' }
  | { view: 'configuracion'; initialTab?: 'negocio' | 'licencia' };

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
  if (clean === '/configuracion/licencia' || clean === '/licencia') {
    return { view: 'configuracion', initialTab: 'licencia' };
  }
  if (clean === '/configuracion') {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const tab = params?.get('tab') === 'licencia' ? 'licencia' : 'negocio';
    return { view: 'configuracion', initialTab: tab };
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
    <div className="min-h-screen text-[#0F291E] dark:bg-[#160F0D] dark:text-[#F8F1E6] flex items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggleButton />
      </div>
      <div className="max-w-md w-full v60-glass rounded-2xl p-8 text-left space-y-5">
        <div className="flex items-center justify-between">
          <BrandLogo variant="mark" className="w-12 h-12" />
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E3F6EA] border border-[#CBEAD4] text-[#0E5A40] dark:bg-[#2E1F1B] dark:border-[#CE5A11]/50 dark:text-[#E5BE73] text-xs font-semibold">
            <Lock className="w-3.5 h-3.5" />
            <span>Acceso restringido</span>
          </div>
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6] leading-tight">
            Acceso restringido a {destino}
          </h1>
          <p className="text-sm text-[#3F6250] dark:text-[#D8C3B0] leading-relaxed">
            Has iniciado sesión con el perfil <strong className="text-[#0F291E] dark:text-[#F8F1E6] font-semibold">{rolActual}</strong>, el cual no tiene privilegios para acceder a esta sección.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onNavigate(rutaPermitida)}
            className="v60-btn-primary flex-1 min-h-[44px] px-4 py-2.5 text-sm font-semibold"
          >
            {labelPermitida}
          </button>
          <button
            type="button"
            onClick={onSwitchUser}
            className="v60-btn-secondary flex-1 min-h-[44px] px-4 py-2.5 text-sm font-semibold"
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
  const { license } = useLicense();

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

  // Bloqueo operativo si el licenciamiento está configurado y la licencia no es válida
  if (license?.enforced && !license.valid) {
    return <LicenseGateView onNavigate={navigate} />;
  }

  // Las vistas operativas requieren acceso con PIN
  if (!user) {
    const destinoLabel =
      route.view === 'cocina'
        ? 'Cocina (KDS)'
        : route.view === 'resumen'
          ? 'Resumen del Dueño'
          : route.view === 'configuracion'
            ? 'Configuración'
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

  if (route.view === 'configuracion') {
    if (user.rol !== 'admin') {
      return (
        <RestrictedRoleView
          destino="Configuración"
          rolActual={ROL_LABELS[user.rol]}
          rutaPermitida={user.rol === 'cocina' ? '/cocina' : '/caja'}
          labelPermitida={user.rol === 'cocina' ? 'Ir a Cocina' : 'Volver a Caja'}
          onNavigate={navigate}
          onSwitchUser={logout}
        />
      );
    }
    return <ConfiguracionView initialTab={route.initialTab} onNavigate={navigate} />;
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
      <LicenseProvider>
        <BusinessConfigProvider>
          <AuthProvider>
            <AppRouter />
            <LicenseManagerModal />
          </AuthProvider>
        </BusinessConfigProvider>
      </LicenseProvider>
    </ThemeProvider>
  );
}
