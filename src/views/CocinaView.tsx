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
    <div className="min-h-screen text-[#0F291E] flex flex-col dark:text-[#F8F1E6]">
      <OperationalHeader
        activePath="/cocina"
        onNavigate={onNavigate}
        primaryActionLabel="Ir a Caja"
        onPrimaryAction={() => onNavigate('/caja')}
      />

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Barra de resumen operativo KDS */}
        <div className="v60-glass p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="text-left">
            <p className="text-xs font-semibold text-[#0E5A40] mb-0.5 dark:text-[#E5BE73]">
              Estación KDS en vivo
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
              Pantalla de Cocina (KDS)
            </h1>
            <p className="text-sm text-[#3F6250] mt-0.5 dark:text-[#D8C3B0]">
              Solo platos categorizados en Cocina · Mostrador y Neveras no pasan por aquí
            </p>
          </div>

          <div className="flex flex-wrap items-stretch gap-3 text-sm">
            <div className="bg-white border border-[#CBEAD4] rounded-2xl px-4 py-2.5 min-w-[115px] shadow-[0_1px_3px_rgba(15,41,30,0.08)] dark:bg-[#221714] dark:border-[#432D26] dark:shadow-none">
              <span className="block text-xs font-medium text-[#3F6250] dark:text-[#D8C3B0]">
                En espera
              </span>
              <span className="font-mono-tabular text-2xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                {conteoPorIniciar}
              </span>
            </div>
            <div className="bg-[#FEF9E7] border border-[#FCD34D] rounded-2xl px-4 py-2.5 min-w-[125px] shadow-[0_1px_3px_rgba(15,41,30,0.08)] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40 dark:shadow-none">
              <span className="block text-xs font-medium text-[#92400E] dark:text-[#E5BE73]">
                En preparación
              </span>
              <span className="font-mono-tabular text-2xl font-bold text-[#92400E] dark:text-[#E5BE73]">
                {conteoEnPrep}
              </span>
            </div>
            <div className="bg-[#DCFCE7] border border-[#86EFAC] rounded-2xl px-4 py-2.5 min-w-[135px] shadow-[0_1px_3px_rgba(15,41,30,0.08)] dark:bg-emerald-950/40 dark:border-emerald-700/60 dark:shadow-none">
              <span className="block text-xs font-medium text-[#047857] dark:text-emerald-400">
                Listos p/ entregar
              </span>
              <span className="font-mono-tabular text-2xl font-bold text-[#047857] dark:text-emerald-400">
                {listosRecientes.length}
              </span>
            </div>
          </div>
        </div>

        {/* Comandas activas en cuadrícula horizontal (alta opacidad para lectura instantánea) */}
        {comandasActivas.length === 0 ? (
          <div className="v60-glass py-20 px-6 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E3F6EA] border border-[#CBEAD4] flex items-center justify-center dark:bg-[#E5BE73]/15 dark:border-[#432D26]">
              <UtensilsCrossed className="w-7 h-7 text-[#0E5A40] dark:text-[#E5BE73]" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#0F291E] dark:text-[#F8F1E6]">Cocina al día</h2>
            <p className="text-sm text-[#3F6250] max-w-md mx-auto dark:text-[#D8C3B0]">
              Cuando caja apruebe un pedido con platos de cocina, aparecerá aquí automáticamente en orden de llegada.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 items-stretch">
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
                  className={`bg-white dark:bg-[#221714] dark:backdrop-blur-none rounded-2xl border shadow-[0_4px_16px_-4px_rgba(15,41,30,0.12),0_1px_3px_rgba(15,41,30,0.05)] dark:shadow-none flex flex-col justify-between overflow-hidden ${
                    demoraAlta
                      ? 'border-[#FECACA] dark:border-[#CE1408]/45'
                      : enPreparacion
                        ? 'border-[#FCD34D] dark:border-[#E5BE73]/45'
                        : 'border-[#CBEAD4] dark:border-[#432D26]'
                  }`}
                >
                  <div>
                    <div
                      className={`h-1.5 w-full ${
                        demoraAlta
                          ? 'bg-[#DC2626] dark:bg-[#CE1408]'
                          : enPreparacion
                            ? 'bg-[#F59E0B] dark:from-[#CE5A11] dark:to-[#E5BE73] dark:bg-gradient-to-r'
                            : 'bg-[#10B981] dark:bg-[#6B453A]'
                      }`}
                    />
                    {/* Cabecera de comanda */}
                    <div className="px-5 py-4 border-b border-[#CBEAD4] flex items-start justify-between gap-3 dark:border-[#432D26]">
                      <div className="text-left">
                        <div className="flex items-center gap-1.5 text-xs text-[#3F6250] mb-0.5 dark:text-[#D8C3B0]">
                          <span className="font-mono-tabular font-semibold">#{index + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{comanda.codigo}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatHora(desde)}</span>
                        </div>
                        <h2 className="font-display text-2xl font-bold text-[#0F291E] tracking-tight dark:text-[#F8F1E6]">
                          {getNombreMesa(comanda.mesaNumero, state.mesas)}
                        </h2>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`inline-flex items-center gap-1.5 font-mono-tabular text-sm font-bold px-2.5 py-1 rounded-full border ${
                            demoraAlta
                              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#CE1408]/15 dark:text-[#FCA5A5] dark:border-[#CE1408]/45'
                              : demoraMedia
                                ? 'bg-[#FEF9E7] text-[#92400E] border-[#FCD34D] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border-[#E5BE73]/40'
                                : 'bg-[#DCFCE7] text-[#047857] border-[#86EFAC] dark:bg-[#E5BE73]/15 dark:text-[#E5BE73] dark:border-[#432D26]'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>{tiempo.texto}</span>
                        </div>
                        <span className="block text-[11px] font-medium text-[#3F6250] mt-1 dark:text-[#D8C3B0]">
                          {enPreparacion ? 'En preparación' : 'Recién aprobada'}
                        </span>
                      </div>
                    </div>

                    {/* Lista de platos de cocina y notas */}
                    <ul className="divide-y divide-[#D7EFE0] px-5 py-2 dark:divide-[#432D26]/70">
                      {itemsCocina.map((item, idx) => (
                        <li key={`${item.menuItemId}-${idx}`} className="py-3 space-y-1.5">
                          <div className="flex items-start gap-3">
                            <span className="font-mono-tabular text-sm font-bold bg-[#E3F6EA] text-[#0E5A40] px-2.5 py-0.5 rounded-lg shrink-0 leading-tight dark:bg-[#E5BE73]/15 dark:text-[#E5BE73]">
                              {item.cantidad}×
                            </span>
                            <span className="text-base font-semibold text-[#0F291E] leading-snug dark:text-[#F8F1E6]">
                              {item.nombre}
                            </span>
                          </div>
                          {item.nota && (
                            <p className="ml-11 px-3 py-1.5 rounded-xl bg-[#FEF9E7] border border-[#FCD34D] text-xs font-medium text-[#92400E] dark:bg-[#E5BE73]/15 dark:border-[#E5BE73]/40 dark:text-[#E5BE73]">
                              Nota: {item.nota}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>

                    {itemsExternos.length > 0 && (
                      <div className="mx-5 mb-3 px-3 py-2 rounded-xl bg-[#ECF9F0] border border-[#CBEAD4] text-[11px] text-[#3F6250] dark:bg-[#2E1F1B] dark:border-[#432D26] dark:text-[#D8C3B0]">
                        <span className="font-semibold text-[#0F291E] dark:text-[#F8F1E6]">
                          Fuera de cocina:
                        </span>{' '}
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
                  <div className="p-4 border-t border-[#CBEAD4] bg-[#ECF9F0] dark:border-[#432D26] dark:bg-[#2E1F1B]">
                    {!enPreparacion ? (
                      <button
                        type="button"
                        onClick={() => iniciarPreparacion(comanda.id)}
                        className="v60-btn-primary w-full min-h-[52px] px-4 py-3 text-sm font-semibold rounded-[10px] inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Flame className="w-5 h-5" />
                        <span>En preparación</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => marcarListo(comanda.id)}
                        className="w-full min-h-[52px] px-4 py-3 bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold rounded-[10px] shadow-[0_6px_16px_-6px_rgba(16,185,129,0.42)] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap dark:bg-emerald-500 dark:text-[#052E16] dark:hover:bg-emerald-400 dark:shadow-none"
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
            <h3 className="text-sm font-semibold text-[#0F291E] mb-3 dark:text-[#F8F1E6]">
              Listos para entregar (notificados a caja y cliente)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {listosRecientes.map((p) => {
                const countCocina = p.items
                  .filter((it) => resolveAreaDespacho(it, state.menu) === 'cocina')
                  .reduce((s, i) => s + i.cantidad, 0);
                return (
                  <div
                    key={p.id}
                    className="bg-white border border-[#86EFAC] rounded-2xl shadow-[0_4px_16px_-8px_rgba(15,41,30,0.12)] px-4 py-3 flex items-center justify-between gap-3 dark:bg-[#221714] dark:border-emerald-700/60 dark:shadow-none"
                  >
                    <div>
                      <p className="font-display font-bold text-[#0F291E] dark:text-[#F8F1E6]">
                        {getNombreMesa(p.mesaNumero, state.mesas)}
                      </p>
                      <p className="text-xs font-mono-tabular text-[#3F6250] dark:text-[#D8C3B0]">
                        {p.codigo} · {countCocina} de cocina
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#047857] border border-[#86EFAC] text-xs font-semibold inline-flex items-center gap-1 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-700/60">
                      <CheckCircle2 className="w-3.5 h-3.5" />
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
