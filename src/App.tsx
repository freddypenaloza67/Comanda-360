import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { PinLoginGate } from './components/PinLoginGate';
import { AuthProvider, ROL_LABELS, useAuth } from './store/authStore';
import { AdministracionView } from './views/AdministracionView';
import { CajaView } from './views/CajaView';
import { ClienteView } from './views/ClienteView';
import { CocinaView } from './views/CocinaView';
import { ResumenView } from './views/ResumenView';

type RouteMatch =
  | { view: 'cliente'; mesaNumero: number }
  | { view: 'caja' }
  | { view: 'cocina' }
  | { view: 'administracion' }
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
  if (
    clean === '/administracion' ||
    clean === '/compras' ||
    clean === '/inventario' ||
    clean === '/cxp' ||
    clean === '/cxc'
  ) {
    return { view: 'administracion' };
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
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1917] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white border border-[#E4E0D8] rounded-3xl p-7 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-[#B45309] flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="font-display text-xl font-bold text-[#1C1917]">
          Acceso restringido a {destino}
        </h1>
        <p className="text-xs text-[#57534E] leading-relaxed">
          Has iniciado sesión con el perfil <strong>{rolActual}</strong>, el cual no tiene privilegios para acceder a esta sección.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <button
            type="button"
            onClick={() => onNavigate(rutaPermitida)}
            className="flex-1 min-h-[42px] px-4 py-2 bg-[#1C1917] text-white text-xs font-semibold rounded-xl hover:bg-[#B45309] transition-colors"
          >
            {labelPermitida}
          </button>
          <button
            type="button"
            onClick={onSwitchUser}
            className="flex-1 min-h-[42px] px-4 py-2 bg-[#FAF9F6] border border-[#E4E0D8] text-[#1C1917] text-xs font-semibold rounded-xl hover:border-[#B45309] transition-colors"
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
          : route.view === 'administracion'
            ? 'Compras e Inventario'
            : 'Caja';
    return <PinLoginGate destinoLabel={destinoLabel} onNavigate={navigate} />;
  }

  if (route.view === 'cocina') {
    return <CocinaView onNavigate={navigate} />;
  }

  if (route.view === 'administracion') {
    if (user.rol === 'cocina') {
      return (
        <RestrictedRoleView
          destino="Compras, Inventario, CXP y CXC"
          rolActual={ROL_LABELS[user.rol]}
          rutaPermitida="/cocina"
          labelPermitida="Ir a Pantalla de Cocina"
          onNavigate={navigate}
          onSwitchUser={logout}
        />
      );
    }
    return <AdministracionView onNavigate={navigate} />;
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
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
