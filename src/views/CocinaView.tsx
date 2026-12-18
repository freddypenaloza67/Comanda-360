import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Flame, UtensilsCrossed } from 'lucide-react';
import { OperationalHeader } from '../components/OperationalHeader';
import { useRestaurantStore } from '../store/restaurantStore';
import {
  AREA_DESPACHO_CORTA,
  formatHora,
  formatTiempoTranscurrido,
  getNombreMesa,
  resolveAreaDespacho,
} from '../utils/formatters';

interface CocinaViewProps {
  onNavigate: (path: string) => void;
}

export function CocinaView({ onNavigate }: CocinaViewProps) {
  const { state, iniciarPreparacion, marcarListo } = useRestaurantStore();
  const [ahoraMs, setAhoraMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setAhoraMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Solo comandas aprobadas por caja que tengan al menos 1 producto de Cocina (FIFO)
  const comandasActivas = useMemo(
    () =>
      state.pedidos
        .filter(
          (p) =>
            (p.estado === 'aprobado' || p.estado === 'en_preparacion') &&
            p.items.some((it) => resolveAreaDespacho(it, state.menu) === 'cocina')
        )
        .sort((a, b) => (a.aprobadoEn ?? a.creadoEn) - (b.aprobadoEn ?? b.creadoEn)),
    [state.pedidos, state.menu]
  );

  const conteoPorIniciar = useMemo(
    () => comandasActivas.filter((p) => p.estado === 'aprobado').length,
    [comandasActivas]
  );

  const conteoEnPrep = useMemo(
    () => comandasActivas.filter((p) => p.estado === 'en_preparacion').length,
    [comandasActivas]
  );

  const listosRecientes = useMemo(
    () =>
      state.pedidos
        .filter(
          (p) =>
            p.estado === 'listo' &&
            p.items.some((it) => resolveAreaDespacho(it, state.menu) === 'cocina')
        )
        .sort((a, b) => (b.listoEn ?? b.creadoEn) - (a.listoEn ?? a.creadoEn)),
    [state.pedidos, state.menu]
  );

  return (
    <div className="min-h-screen bg-[#FCF8F2] text-[#2A1A15] dark:bg-[#160F0D] dark:text-[#F8F1E6] flex flex-col">
      <OperationalHeader
        activePath="/cocina"
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Barra de resumen operativo KDS */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5D8C8] dark:border-[#432D26]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-wide text-[#2A1A15] dark:text-[#F8F1E6]">
              Pantalla de Cocina (KDS)
            </h1>
            <p className="text-sm text-[#6B453A] dark:text-[#D8C3B0] mt-0.5">
              Solo platos categorizados en Cocina · Mostrador y Neveras no pasan por aquí
            </p>
          </div>

          <div className="flex items-center gap-6 text-sm">
            <div>
              <span className="block text-xs text-[#8E6D61] dark:text-[#A78D80]">En espera</span>
              <span className="font-mono-tabular text-xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                {conteoPorIniciar}
              </span>
            </div>
            <div className="h-8 w-px bg-[#E5D8C8] dark:bg-[#432D26]" />
            <div>
              <span className="block text-xs text-[#8E6D61] dark:text-[#A78D80]">En preparación</span>
              <span className="font-mono-tabular text-xl font-bold text-[#CE5A11] dark:text-[#E5BE73]">
                {conteoEnPrep}
              </span>
            </div>
            <div className="h-8 w-px bg-[#E5D8C8] dark:bg-[#432D26]" />
            <div>
              <span className="block text-xs text-[#8E6D61] dark:text-[#A78D80]">Listos por entregar</span>
              <span className="font-mono-tabular text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {listosRecientes.length}
              </span>
            </div>
          </div>
        </div>

        {/* Comandas activas en cuadrícula horizontal */}
        {comandasActivas.length === 0 ? (
          <div className="border border-[#E5D8C8] bg-white dark:border-[#432D26] dark:bg-[#221714] rounded-2xl py-20 px-6 text-center space-y-3">
            <UtensilsCrossed className="w-10 h-10 text-[#8E6D61] dark:text-[#A78D80] mx-auto" />
            <h2 className="text-xl font-bold text-[#2A1A15] dark:text-[#F8F1E6]">Cocina al día</h2>
            <p className="text-sm text-[#6B453A] dark:text-[#D8C3B0] max-w-md mx-auto">
              Cuando caja apruebe un pedido con platos de cocina, aparecerá aquí automáticamente en orden de llegada.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-stretch">
            {comandasActivas.map((comanda, index) => {
              const enPreparacion = comanda.estado === 'en_preparacion';
              const desde = comanda.aprobadoEn ?? comanda.creadoEn;
              const tiempo = formatTiempoTranscurrido(desde, ahoraMs);
              const demoraAlta = tiempo.minutos >= 18;
              const demoraMedia = tiempo.minutos >= 10 && tiempo.minutos < 18;

              const itemsCocina = comanda.items.filter(
                (it) => resolveAreaDespacho(it, state.menu) === 'cocina'
              );
              const itemsExternos = comanda.items.filter(
                (it) => resolveAreaDespacho(it, state.menu) !== 'cocina'
              );

              return (
                <article
                  key={comanda.id}
                  className={`rounded-2xl border flex flex-col justify-between overflow-hidden ${
                    enPreparacion
                      ? 'bg-white border-[#CE5A11] dark:bg-[#221714] dark:border-[#E5BE73]'
                      : 'bg-white border-[#E5D8C8] dark:bg-[#221714] dark:border-[#432D26]'
                  }`}
                >
                  <div>
                    {/* Cabecera de comanda */}
                    <div className="px-5 py-4 border-b border-[#E5D8C8] dark:border-[#432D26] flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-[#8E6D61] dark:text-[#A78D80] mb-0.5">
                          <span className="font-mono-tabular font-semibold">#{index + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{comanda.codigo}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatHora(desde)}</span>
                        </div>
                        <h2 className="text-2xl font-bold text-[#2A1A15] dark:text-[#F8F1E6] tracking-wide">
                          {getNombreMesa(comanda.mesaNumero, state.mesas)}
                        </h2>
                      </div>

                      <div className="text-right">
                        <div
                          className={`inline-flex items-center gap-1.5 font-mono-tabular text-base font-bold ${
                            demoraAlta
                              ? 'text-[#CE1408] dark:text-[#FCA5A5]'
                              : demoraMedia
                                ? 'text-[#CE5A11] dark:text-[#E5BE73]'
                                : 'text-[#2A1A15] dark:text-[#F8F1E6]'
                          }`}
                        >
                          <Clock className="w-4 h-4" />
                          <span>{tiempo.texto}</span>
                        </div>
                        <span className="block text-[11px] font-medium text-[#8E6D61] dark:text-[#A78D80] mt-0.5">
                          {enPreparacion ? 'En preparación' : 'Recién aprobada'}
                        </span>
                      </div>
                    </div>

                    {/* Lista de platos de cocina y notas */}
                    <ul className="divide-y divide-[#E5D8C8]/70 dark:divide-[#432D26]/70 px-5 py-2">
                      {itemsCocina.map((item, idx) => (
                        <li key={`${item.menuItemId}-${idx}`} className="py-3 space-y-1.5">
                          <div className="flex items-start gap-3">
                            <span className="font-mono-tabular text-lg font-bold text-[#CE5A11] dark:text-[#E5BE73] shrink-0 leading-tight">
                              {item.cantidad}×
                            </span>
                            <span className="text-base font-semibold text-[#2A1A15] dark:text-[#F8F1E6] leading-snug">
                              {item.nombre}
                            </span>
                          </div>
                          {item.nota && (
                            <p className="ml-8 px-3 py-1.5 rounded-lg bg-[#E5BE73]/25 border border-[#CE5A11]/35 text-xs font-medium text-[#2A1A15] dark:bg-[#160F0D] dark:border-[#E5BE73]/40 dark:text-[#E5BE73]">
                              Nota: {item.nota}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>

                    {itemsExternos.length > 0 && (
                      <div className="mx-5 mb-3 px-3 py-2 rounded-lg bg-[#F4EDE3] border border-[#E5D8C8] text-[11px] text-[#6B453A] dark:bg-[#160F0D]/80 dark:border-[#432D26] dark:text-[#D8C3B0]">
                        <span className="font-semibold text-[#2A1A15] dark:text-[#F8F1E6]">Despacho fuera de cocina:</span>{' '}
                        {itemsExternos
                          .map(
                            (it) =>
                              `${it.cantidad}× ${it.nombre} (${AREA_DESPACHO_CORTA[resolveAreaDespacho(it, state.menu)]})`
                          )
                          .join(' · ')}
                      </div>
                    )}
                  </div>

                  {/* Botones táctiles grandes de acción */}
                  <div className="p-4 border-t border-[#E5D8C8] bg-[#FCF8F2] dark:border-[#432D26] dark:bg-[#160F0D]/70">
                    {!enPreparacion ? (
                      <button
                        type="button"
                        onClick={() => iniciarPreparacion(comanda.id)}
                        className="w-full min-h-[56px] px-4 py-3 bg-[#CE5A11] text-white text-base font-bold rounded-xl hover:bg-[#B24B0C] active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Flame className="w-5 h-5" />
                        <span>En preparación</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => marcarListo(comanda.id)}
                        className="w-full min-h-[56px] px-4 py-3 bg-emerald-600 text-white text-base font-bold rounded-xl hover:bg-emerald-700 dark:bg-emerald-500 dark:text-[#052E16] dark:hover:bg-emerald-400 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        <span>Listo para entregar</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Listos recientes esperando retiro/cobro */}
        {listosRecientes.length > 0 && (
          <section className="pt-2">
            <h3 className="text-sm font-semibold text-[#6B453A] dark:text-[#D8C3B0] mb-3">
              Listos para entregar (notificados a caja y cliente)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {listosRecientes.map((p) => {
                const countCocina = p.items
                  .filter((it) => resolveAreaDespacho(it, state.menu) === 'cocina')
                  .reduce((s, i) => s + i.cantidad, 0);
                return (
                  <div
                    key={p.id}
                    className="bg-white border border-emerald-300 dark:bg-[#221714] dark:border-emerald-700/60 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-display font-bold text-[#2A1A15] dark:text-[#F8F1E6]">
                        {getNombreMesa(p.mesaNumero, state.mesas)}
                      </p>
                      <p className="text-xs text-[#6B453A] dark:text-[#D8C3B0]">
                        {p.codigo} · {countCocina} de cocina
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Listo</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
