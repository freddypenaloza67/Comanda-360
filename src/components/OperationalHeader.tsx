import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChefHat,
  CreditCard,
  LogOut,
  Package,
  QrCode,
  Search,
  Settings,
  ShoppingCart,
  Wallet,
  X,
} from 'lucide-react';
import { ROL_LABELS, useAuth } from '../store/authStore';
import { useBusinessConfig } from '../store/businessConfigStore';
import { useLicense } from '../store/licenseStore';
import { ThemeToggleButton } from '../store/themeStore';
import { BrandLogo } from './BrandLogo';

interface OperationalHeaderProps {
  activePath:
    | '/caja'
    | '/cocina'
    | '/compras'
    | '/inventario'
    | '/cuentas'
    | '/resumen'
    | '/configuracion';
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
  '/configuracion': 'Configuración',
};

export function OperationalHeader({
  activePath,
  onNavigate,
  primaryActionLabel,
  onPrimaryAction,
}: OperationalHeaderProps) {
  const { user, logout } = useAuth();
  const { license } = useLicense();
  const { config: businessConfig } = useBusinessConfig();
  const rol = user?.rol ?? 'cajero';
  const licenseNeedsAttention =
    !license || license.status === 'expiring' || license.status === 'unconfigured' || !license.valid;
  const businessName = businessConfig?.nombreComercial?.trim() || '';
  const hasCustomBusinessName =
    Boolean(businessName) && businessName.toLowerCase() !== 'comanda 360';
  const hasBusinessLogo = Boolean(businessConfig?.logoDataUrl);
  const showBusinessBadge = hasCustomBusinessName || hasBusinessLogo;
  const businessEslogan = businessConfig?.eslogan?.trim() || '';

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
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
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('touchstart', handleWindowTouchStart, { passive: true });
    window.addEventListener('keydown', handleShortcut);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('touchstart', handleWindowTouchStart);
      window.removeEventListener('keydown', handleShortcut);
      clearCloseTimer();
    };
  }, []);

  useEffect(() => {
    if (!menuOpen && !searchOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuOpen && drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        closeImmediately(false);
      }
      if (searchOpen && searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeImmediately(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, searchOpen]);

  const navItems: {
    path:
      | '/caja'
      | '/cocina'
      | '/compras'
      | '/inventario'
      | '/cuentas'
      | '/resumen'
      | '/configuracion'
      | '/mesa/1';
    label: string;
    desc: string;
    icon: typeof CreditCard;
    attention?: boolean;
  }[] = useMemo(
    () => [
      ...(rol !== 'cocina'
        ? [
            {
              path: '/caja' as const,
              label: 'Caja',
              desc: 'Pedidos, mesas y cobros',
              icon: CreditCard,
            },
          ]
        : []),
      {
        path: '/cocina' as const,
        label: 'Cocina',
        desc: 'Pantalla táctil KDS',
        icon: ChefHat,
      },
      ...(rol !== 'cocina'
        ? [
            {
              path: '/compras' as const,
              label: 'Compras',
              desc: 'Facturas y proveedores',
              icon: ShoppingCart,
            },
            {
              path: '/inventario' as const,
              label: 'Inventario',
              desc: 'Stock, SKU y kardex',
              icon: Package,
            },
            {
              path: '/cuentas' as const,
              label: 'Cuentas',
              desc: 'Cuentas por pagar y cobrar',
              icon: Wallet,
            },
          ]
        : []),
      ...(rol === 'admin'
        ? [
            {
              path: '/resumen' as const,
              label: 'Resumen',
              desc: 'KPIs, cierres, QR y respaldo',
              icon: BarChart3,
            },
            {
              path: '/configuracion' as const,
              label: 'Configuración',
              desc: 'Negocio, logo y licencia',
              icon: Settings,
              attention: licenseNeedsAttention,
            },
          ]
        : []),
      ...(rol !== 'cocina'
        ? [
            {
              path: '/mesa/1' as const,
              label: 'Carta QR',
              desc: 'Vista pública del menú',
              icon: QrCode,
            },
          ]
        : []),
    ],
    [rol, licenseNeedsAttention]
  );

  const filteredNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.desc.toLowerCase().includes(q)
    );
  }, [navItems, searchQuery]);

  const handleSelectItem = (path: string) => {
    closeImmediately(true);
    setSearchOpen(false);
    setSearchQuery('');
    onNavigate(path);
  };

  const ocultarAccionCajaParaCocina = rol === 'cocina' && activePath === '/cocina';

  return (
    <>
      <header className="sticky top-0 z-40 v60-header text-[#0F291E] dark:text-[#F8F1E6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          {/* Zona 1 (Izquierda): Identidad fija del sistema Comanda 360 + negocio a su derecha + sección activa */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate(rol === 'cocina' ? '/cocina' : '/caja')}
              className="whitespace-nowrap shrink-0 text-left inline-flex items-center gap-3 cursor-pointer"
            >
              <BrandLogo variant="mark" className="w-14 h-14 sm:w-16 sm:h-16" />
              <span className="flex flex-col leading-none">
                <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
                  <span className="text-[#0F291E] dark:text-[#F8F1E6]">Comanda </span>
                  <span className="text-[#E8542A] dark:text-[#CE5A11]">360</span>
                </span>
                <span className="text-[9px] sm:text-[10px] font-semibold tracking-[0.18em] uppercase text-[#3F6250] dark:text-[#D8C3B0] mt-1">
                  RESTAURANT ERP &amp; POS
                </span>
              </span>
            </button>

            {showBusinessBadge && (
              <div className="hidden sm:inline-flex items-center gap-2.5 min-w-0">
                <span className="w-px h-7 bg-[#D7EFE0] dark:bg-[#432D26] shrink-0" aria-hidden="true" />
                {hasBusinessLogo && (
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#CBEAD4] p-1 flex items-center justify-center overflow-hidden shrink-0 dark:border-[#432D26]">
                    <img
                      src={businessConfig!.logoDataUrl!}
                      alt={businessName || 'Logo del negocio'}
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                {hasCustomBusinessName && (
                  <span className="flex flex-col leading-tight min-w-0 max-w-[190px]">
                    <span className="font-display text-sm font-bold text-[#0F291E] dark:text-[#F8F1E6] truncate">
                      {businessName}
                    </span>
                    {businessEslogan && (
                      <span className="text-[10px] font-medium text-[#3F6250] dark:text-[#A78D80] truncate">
                        {businessEslogan}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )}

            <span className="hidden sm:inline-flex items-center gap-2 whitespace-nowrap shrink-0">
              <span className="w-px h-5 bg-[#D7EFE0] dark:bg-[#432D26]" aria-hidden="true" />
              <span className="px-3 py-1 rounded-[10px] bg-[#E3F6EA] border border-[#A7DFB9] text-[#0E5A40] dark:bg-transparent dark:border-transparent dark:px-0 dark:text-[#E5BE73] text-xs sm:text-sm font-semibold">
                {SECTION_LABELS[activePath]}
              </span>
            </span>
          </div>

          {/* Zona 2 (Centro-Derecha): Búsqueda rápida editorial */}
          <div ref={searchRef} className="hidden lg:block relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#3F6250] dark:text-[#A78D80] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Ir a módulo… (Ctrl+K)"
              aria-label="Buscar módulo o acceso rápido"
              className="w-full h-9 pl-9 pr-8 text-xs rounded-full bg-[#ECF9F0] border border-[#CBEAD4] text-[#0F291E] placeholder:text-[#5C7E6C] focus:bg-white dark:bg-[#221714] dark:border-[#432D26] dark:text-[#F8F1E6] dark:placeholder:text-[#A78D80] dark:focus:bg-[#2E1F1B] dark:focus:border-[#E5BE73] transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#3F6250] hover:text-[#0F291E] dark:text-[#A78D80] dark:hover:text-[#F8F1E6]"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {searchOpen && (
              <div className="absolute left-0 right-0 top-full mt-2 z-50 rounded-2xl bg-white border border-[#CBEAD4] shadow-[0_18px_40px_-12px_rgba(15,41,30,0.18),0_4px_12px_-2px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-2xl p-1.5 space-y-0.5">
                {filteredNavItems.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-[#3F6250] dark:text-[#A78D80] text-center">
                    Sin módulos coincidentes
                  </p>
                ) : (
                  filteredNavItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePath === item.path;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => handleSelectItem(item.path)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs transition-colors ${
 isActive
 ? 'bg-[#E3F6EA] text-[#0E5A40] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] font-semibold'
 : 'text-[#0F291E] hover:bg-[#E3F6EA] dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B]'
 }`}
                      >
                        <Icon className="w-4 h-4 shrink-0 text-[#0E5A40] dark:text-[#E5BE73]" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.label}</span>
                          <span className="block truncate text-[11px] text-[#3F6250] dark:text-[#A78D80] font-normal">
                            {item.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Zona 3 (Derecha): Usuario activo + acción primaria + tema + salir */}
          <div className="flex items-center gap-2 shrink-0">
            {user && (() => {
              const rolLabel = ROL_LABELS[user.rol];
              const sameAsName =
                user.nombre.trim().toLowerCase() === rolLabel.trim().toLowerCase();
              return (
                <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full text-xs border border-[#CBEAD4] bg-white text-[#3F6250] dark:rounded-lg dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0]">
                  <span className="w-2 h-2 rounded-full bg-[#0E5A40] dark:bg-[#E5BE73] shrink-0" />
                  <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                    {user.nombre}
                  </span>
                  {!sameAsName && (
                    <>
                      <span className="opacity-40">·</span>
                      <span className="text-[#0E5A40] dark:text-[#E5BE73] font-semibold">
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
                className="v60-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px]"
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
                className="v60-btn-secondary min-h-[38px] px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:!text-[#B91C1C] hover:!border-[#FCA5A5] hover:!bg-[#FEE2E2] dark:hover:!text-[#CE1408] dark:hover:!border-[#CE1408]/60 dark:hover:!bg-[#2E1F1B]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Indicador sutil en el borde izquierdo para recordar la navegación lateral */}
      {!menuOpen && (
        <div
          aria-hidden="true"
          onMouseEnter={openMenu}
          className="fixed left-0 top-1/2 -translate-y-1/2 z-30 w-1.5 h-16 rounded-r-full bg-[#0E5A40]/45 hover:w-2.5 hover:bg-[#0A422F] dark:bg-[#E5BE73]/35 dark:hover:bg-[#E5BE73] transition-all cursor-pointer shadow-sm"
        />
      )}

      {/* Navegación lateral ligera: se despliega al acercar el cursor al extremo izquierdo */}
      {menuOpen && (
        <div
          ref={drawerRef}
          role="menu"
          aria-label="Secciones de Comanda 360"
          onMouseEnter={openMenu}
          onMouseLeave={scheduleCloseMenu}
          className="fixed left-0 top-[86px] z-50 w-68 bg-white border-y border-r border-[#CBEAD4] rounded-r-2xl shadow-[0_24px_56px_-16px_rgba(24,24,27,0.18)] dark:bg-[#221714] dark:border-[#432D26] dark:rounded-r-2xl dark:shadow-2xl p-3 space-y-1"
        >
          <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#3F6250] dark:text-[#A78D80]">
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
                className={`relative w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl text-sm transition-all text-left cursor-pointer ${
 isActive
 ? 'bg-[#E3F6EA] text-[#0F291E] font-semibold dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border dark:border-[#E5BE73]/30'
 : 'text-[#234737] hover:bg-[#E3F6EA] hover:text-[#0E5A40] font-medium dark:text-[#F8F1E6] dark:hover:bg-[#2E1F1B] dark:hover:text-[#E5BE73] dark:border dark:border-transparent'
 }`}
              >
                {isActive && (
                  <span
                    className="absolute left-1 top-2.5 bottom-2.5 w-1 rounded-full bg-[#0E5A40] dark:bg-[#E5BE73]"
                    aria-hidden="true"
                  />
                )}
                <span className="inline-flex items-center gap-3 pl-1">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
 isActive
 ? 'bg-[#0E5A40] text-white shadow-[0_4px_12px_-4px_rgba(255,90,54,0.45)] dark:bg-[#CE5A11] dark:shadow-none'
 : 'bg-[#ECF9F0] text-[#0E5A40] dark:bg-[#2E1F1B] dark:text-[#E5BE73]'
 }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate leading-tight inline-flex items-center gap-1.5">
                      <span>{item.label}</span>
                      {item.attention && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            license?.status === 'expiring' || license?.status === 'unconfigured'
                              ? 'bg-[#F59E0B]'
                              : 'bg-[#DC2626]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="block truncate text-[11px] text-[#3F6250] dark:text-[#A78D80] font-normal">
                      {item.desc}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
