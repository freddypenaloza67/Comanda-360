import { LogOut } from 'lucide-react';
import { ROL_LABELS, useAuth } from '../store/authStore';

interface OperationalHeaderProps {
  activePath: '/caja' | '/cocina' | '/administracion' | '/resumen';
  onNavigate: (path: string) => void;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  dark?: boolean;
}

export function OperationalHeader({
  activePath,
  onNavigate,
  primaryActionLabel,
  onPrimaryAction,
  dark = false,
}: OperationalHeaderProps) {
  const { user, logout } = useAuth();
  const rol = user?.rol ?? 'cajero';

  const navItems: {
    path: '/caja' | '/cocina' | '/administracion' | '/resumen' | '/mesa/1';
    label: string;
  }[] = [
    ...(rol !== 'cocina' ? [{ path: '/caja' as const, label: 'Caja' }] : []),
    { path: '/cocina' as const, label: 'Cocina' },
    ...(rol !== 'cocina' ? [{ path: '/administracion' as const, label: 'Compras y Stock' }] : []),
    ...(rol === 'admin' ? [{ path: '/resumen' as const, label: 'Resumen' }] : []),
    ...(rol !== 'cocina' ? [{ path: '/mesa/1' as const, label: 'Carta QR' }] : []),
  ];

  const ocultarAccionCajaParaCocina = rol === 'cocina' && activePath === '/cocina';

  return (
    <header
      className={`border-b transition-colors ${
        dark
          ? 'bg-[#0B1120] border-[#1E293B] text-[#F8FAFC]'
          : 'bg-[#FAF9F6]/95 backdrop-blur-md border-[#E4E0D8] text-[#1C1917]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zona 1: Marca */}
        <button
          type="button"
          onClick={() => onNavigate(rol === 'cocina' ? '/cocina' : '/caja')}
          className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-left"
        >
          Comanda 360
        </button>

        {/* Zona 2: Enlaces permitidos para el rol */}
        <nav className="flex items-center gap-4 sm:gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activePath === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isActive
                    ? dark
                      ? 'border-[#F59E0B] text-white'
                      : 'border-[#B45309] text-[#1C1917]'
                    : dark
                      ? 'border-transparent text-[#94A3B8] hover:text-white'
                      : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zona 3: Usuario activo + salir + acción primaria */}
        <div className="flex items-center gap-2 shrink-0">
          {user && (
            <div
              className={`hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs border ${
                dark
                  ? 'bg-[#111827] border-[#1E293B] text-[#CBD5E1]'
                  : 'bg-white border-[#E4E0D8] text-[#57534E]'
              }`}
            >
              <span className="font-semibold">{user.nombre}</span>
              <span className="opacity-60">·</span>
              <span className={dark ? 'text-[#F59E0B]' : 'text-[#B45309] font-semibold'}>
                {ROL_LABELS[user.rol]}
              </span>
            </div>
          )}

          {!ocultarAccionCajaParaCocina && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                dark
                  ? 'bg-[#1E293B] text-[#F8FAFC] border border-[#334155] hover:bg-[#334155]'
                  : 'bg-[#1C1917] text-white hover:bg-[#B45309]'
              }`}
            >
              {primaryActionLabel}
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={logout}
              title="Cerrar sesión / Bloquear pantalla"
              aria-label="Cerrar sesión / Bloquear pantalla"
              className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                dark
                  ? 'bg-[#111827] border-[#334155] text-[#CBD5E1] hover:text-white hover:border-[#F59E0B]'
                  : 'bg-white border-[#E4E0D8] text-[#57534E] hover:text-[#DC2626] hover:border-red-200'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
