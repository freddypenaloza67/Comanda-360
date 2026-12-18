import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ChefHat,
  CreditCard,
  LogOut,
  Package,
  QrCode,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import { ROL_LABELS, useAuth } from '../store/authStore';
import { ThemeToggleButton } from '../store/themeStore';
import { BrandLogo } from './BrandLogo';

interface OperationalHeaderProps {
  activePath: '/caja' | '/cocina' | '/compras' | '/inventario' | '/cuentas' | '/resumen';
  onNavigate: (path: string) => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  dark?: boolean;
}

const SECTION_LABELS: Record<OperationalHeaderProps['activePath'], string> = {
  '/caja': 'Caja',
  '/cocina': 'Cocina',
  '/compras': 'Compras',
  '/inventario': 'Inventario',
  '/cuentas': 'Cuentas',
  '/resumen': 'Resumen',
};

export function OperationalHeader({
  activePath,
  onNavigate,
  primaryActionLabel,
  onPrimaryAction,
}: OperationalHeaderProps) {
  const { user, logout } = useAuth();
  const rol = user?.rol ?? 'cajero';

  const [menuOpen, setMenuOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const mustExitLeftZoneRef = useRef(false);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openMenu = () => {
    clearCloseTimer();
    setMenuOpen(true);
  };

  const scheduleCloseMenu = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setMenuOpen(false);
      closeTimerRef.current = null;
    }, 160);
  };

  const closeImmediately = (requireExitLeftZone = false) => {
    clearCloseTimer();
    if (requireExitLeftZone) {
      mustExitLeftZoneRef.current = true;
    }
    setMenuOpen(false);
  };

  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (e.clientX > 28) {
        mustExitLeftZoneRef.current = false;
      }
      if (!mustExitLeftZoneRef.current && e.clientX <= 14) {
        openMenu();
      }
    };
    const handleWindowTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch && touch.clientX <= 20) {
        openMenu();
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('touchstart', handleWindowTouchStart, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('touchstart', handleWindowTouchStart);
      clearCloseTimer();
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        closeImmediately(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeImmediately(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const navItems: {
    path: '/caja' | '/cocina' | '/compras' | '/inventario' | '/cuentas' | '/resumen' | '/mesa/1';
    label: string;
    icon: typeof CreditCard;
  }[] = [
    ...(rol !== 'cocina'
      ? [{ path: '/caja' as const, label: 'Caja', icon: CreditCard }]
      : []),
    { path: '/cocina' as const, label: 'Cocina', icon: ChefHat },
    ...(rol !== 'cocina'
      ? [
          { path: '/compras' as const, label: 'Compras', icon: ShoppingCart },
          { path: '/inventario' as const, label: 'Inventario', icon: Package },
          { path: '/cuentas' as const, label: 'Cuentas', icon: Wallet },
        ]
      : []),
    ...(rol === 'admin'
      ? [{ path: '/resumen' as const, label: 'Resumen', icon: BarChart3 }]
      : []),
    ...(rol !== 'cocina'
      ? [{ path: '/mesa/1' as const, label: 'Carta QR', icon: QrCode }]
      : []),
  ];

  const handleSelectItem = (path: string) => {
    closeImmediately(true);
    onNavigate(path);
  };

  const ocultarAccionCajaParaCocina = rol === 'cocina' && activePath === '/cocina';

  return (
    <>
      <header className="sticky top-0 z-40 border-b transition-colors bg-[#FCF8F2]/95 backdrop-blur-md border-[#E5D8C8] text-[#2A1A15] dark:bg-[#160F0D]/95 dark:border-[#432D26] dark:text-[#F8F1E6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          {/* Zona 1 (Izquierda): Logo grande de Comanda 360 + sección activa */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate(rol === 'cocina' ? '/cocina' : '/caja')}
              className="whitespace-nowrap shrink-0 text-left inline-flex items-center gap-3 cursor-pointer"
            >
              <BrandLogo variant="mark" className="w-14 h-14 sm:w-16 sm:h-16" />
              <span className="flex flex-col leading-none">
                <span className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                  <span className="text-[#2A1A15] dark:text-[#F8F1E6]">Comanda </span>
                  <span className="text-[#CE5A11]">360</span>
                </span>
                <span className="text-[9px] sm:text-[10px] font-semibold tracking-[0.18em] uppercase text-[#6B453A] dark:text-[#D8C3B0] mt-1">
                  RESTAURANT ERP &amp; POS
                </span>
              </span>
            </button>

            <span className="hidden sm:inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#6B453A] dark:text-[#D8C3B0] whitespace-nowrap">
              <span className="opacity-40">/</span>
              <span className="text-[#CE5A11] dark:text-[#E5BE73]">
                {SECTION_LABELS[activePath]}
              </span>
            </span>
          </div>

          {/* Zona 2 (Derecha): Usuario activo + acción primaria + tema + salir */}
          <div className="flex items-center gap-2 shrink-0">
            {user && (() => {
              const rolLabel = ROL_LABELS[user.rol];
              const sameAsName =
                user.nombre.trim().toLowerCase() === rolLabel.trim().toLowerCase();
              return (
                <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs border bg-white border-[#E5D8C8] text-[#6B453A] dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0]">
                  <span className="font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">
                    {user.nombre}
                  </span>
                  {!sameAsName && (
                    <>
                      <span className="opacity-60">·</span>
                      <span className="text-[#CE5A11] dark:text-[#E5BE73] font-semibold">
                        {rolLabel}
                      </span>
                    </>
                  )}
                </div>
              );
            })()}

            {!ocultarAccionCajaParaCocina && primaryActionLabel && onPrimaryAction && (
              <button
                type="button"
                onClick={onPrimaryAction}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[38px] bg-[#CE5A11] text-white hover:bg-[#B24B0C] dark:bg-[#CE5A11] dark:text-white dark:hover:bg-[#E5BE73] dark:hover:text-[#2A1A15] cursor-pointer"
              >
                {primaryActionLabel}
              </button>
            )}

            <ThemeToggleButton />

            {user && (
              <button
                type="button"
                onClick={logout}
                title="Cerrar sesión / Bloquear pantalla"
                aria-label="Cerrar sesión / Bloquear pantalla"
                className="min-h-[38px] px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap bg-white border-[#E5D8C8] text-[#6B453A] hover:text-[#CE1408] hover:border-[#CE1408]/40 dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0] dark:hover:text-[#CE1408] dark:hover:border-[#CE1408]/60 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Panel lateral izquierdo: se despliega al acercar el cursor al extremo izquierdo */}
      {menuOpen && (
        <div
          ref={drawerRef}
          role="menu"
          aria-label="Secciones de Comanda 360"
          onMouseEnter={openMenu}
          onMouseLeave={scheduleCloseMenu}
          className="fixed left-0 top-20 z-50 w-64 bg-white dark:bg-[#221714] border-y border-r border-[#E5D8C8] dark:border-[#432D26] rounded-r-2xl shadow-2xl p-2.5 space-y-1"
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8E6D61] dark:text-[#A78D80]">
            Módulos del sistema
          </div>
          {navItems.map((item) => {
            const isActive = activePath === item.path;
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                type="button"
                role="menuitem"
                onClick={() => handleSelectItem(item.path)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left cursor-pointer ${
                  isActive
                    ? 'bg-[#CE5A11]/10 text-[#CE5A11] border border-[#CE5A11]/30 dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border-[#E5BE73]/30'
                    : 'text-[#2A1A15] hover:bg-[#FCF8F2] hover:text-[#CE5A11] border border-transparent dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B] dark:hover:text-[#E5BE73]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span
                    className="w-2 h-2 rounded-full bg-[#CE5A11] dark:bg-[#E5BE73] shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
