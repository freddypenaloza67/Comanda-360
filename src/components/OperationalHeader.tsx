interface OperationalHeaderProps {
  activePath: '/caja' | '/cocina' | '/resumen';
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
  const navItems: { path: '/caja' | '/cocina' | '/resumen' | '/mesa/1'; label: string }[] = [
    { path: '/caja', label: 'Caja' },
    { path: '/cocina', label: 'Cocina' },
    { path: '/resumen', label: 'Resumen' },
    { path: '/mesa/1', label: 'Carta QR' },
  ];

  return (
    <header
      className={`border-b transition-colors ${
        dark
          ? 'bg-[#0B1120] border-[#1E293B] text-[#F8FAFC]'
          : 'bg-[#FAF9F6]/95 backdrop-blur-md border-[#E4E0D8] text-[#1C1917]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zona 1: Marca en una sola línea sin subtítulos */}
        <button
          type="button"
          onClick={() => onNavigate('/caja')}
          className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-left"
        >
          Comanda 360
        </button>

        {/* Zona 2: Enlaces de navegación de una línea */}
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

        {/* Zona 3: Única acción primaria */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className={`px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              dark
                ? 'bg-[#1E293B] text-[#F8FAFC] border border-[#334155] hover:bg-[#334155]'
                : 'bg-[#1C1917] text-white hover:bg-[#B45309]'
            }`}
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
