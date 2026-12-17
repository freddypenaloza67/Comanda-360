import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Plus, Shield, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { ROL_LABELS, useAuth } from '../store/authStore';
import type { RolStaff, StaffUserPublic } from '../types/restaurant';

interface StaffManagerModalProps {
  onClose: () => void;
}

const DESCRIPCION_PRIVILEGIOS: Record<RolStaff, string> = {
  admin:
    'Control total: Caja, Cocina, Resumen, editar Carta/Mesas, ajustar BCV manual, respaldos .db, usuarios y reinicio.',
  cajero:
    'Operación en Caja y Cocina: aprobar/rechazar, cobrar, imprimir QR, marcar agotados, sincronizar BCV y cierre diario.',
  cocina:
    'Solo Pantalla de Cocina (KDS): ver comandas aprobadas, iniciar preparación y marcar platos listos.',
};

export function StaffManagerModal({ onClose }: StaffManagerModalProps) {
  const { token, user: currentUser } = useAuth();
  const [users, setUsers] = useState<StaffUserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exitoMsg, setExitoMsg] = useState<string | null>(null);

  // Nuevo usuario
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoRol, setNuevoRol] = useState<RolStaff>('cajero');
  const [nuevoPin, setNuevoPin] = useState('');
  const [creando, setCreando] = useState(false);

  // Cambio rápido de PIN
  const [pinEditId, setPinEditId] = useState<string | null>(null);
  const [pinEditVal, setPinEditVal] = useState('');

  const cargarUsuarios = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        ok: boolean;
        users?: StaffUserPublic[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo cargar la lista de usuarios.');
      } else {
        setUsers(data.users ?? []);
      }
    } catch {
      setErrorMsg('Sin conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargarUsuarios();
  }, [cargarUsuarios]);

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg(null);
    setExitoMsg(null);
    if (!nuevoNombre.trim()) {
      setErrorMsg('Escribe el nombre del integrante del equipo.');
      return;
    }
    if (!/^\d{4,8}$/.test(nuevoPin.trim())) {
      setErrorMsg('El PIN debe tener entre 4 y 8 dígitos numéricos.');
      return;
    }

    setCreando(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          nombre: nuevoNombre.trim(),
          rol: nuevoRol,
          pin: nuevoPin.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        users?: StaffUserPublic[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo crear el usuario.');
        return;
      }
      setUsers(data.users ?? []);
      setExitoMsg(`Usuario "${nuevoNombre.trim()}" (${ROL_LABELS[nuevoRol]}) creado.`);
      setNuevoNombre('');
      setNuevoPin('');
    } catch {
      setErrorMsg('Error de red al crear usuario.');
    } finally {
      setCreando(false);
    }
  };

  const handleActualizarUsuario = async (
    targetId: string,
    patch: { rol?: RolStaff; activo?: boolean; pin?: string }
  ) => {
    if (!token) return;
    setErrorMsg(null);
    setExitoMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(targetId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as {
        ok: boolean;
        users?: StaffUserPublic[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo actualizar el usuario.');
        return;
      }
      setUsers(data.users ?? []);
      setExitoMsg('Permisos o PIN actualizados correctamente.');
      if (patch.pin) {
        setPinEditId(null);
        setPinEditVal('');
      }
    } catch {
      setErrorMsg('Error de red al actualizar usuario.');
    }
  };

  const handleEliminar = async (target: StaffUserPublic) => {
    if (!token) return;
    setErrorMsg(null);
    setExitoMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok: boolean;
        users?: StaffUserPublic[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo eliminar el usuario.');
        return;
      }
      setUsers(data.users ?? []);
      setExitoMsg(`Usuario "${target.nombre}" eliminado.`);
    } catch {
      setErrorMsg('Error de red al eliminar usuario.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#E4E0D8] rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E0D8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#B45309]" />
            <div>
              <h2 className="text-lg font-bold text-[#1C1917]">
                Usuarios, PINs y Privilegios
              </h2>
              <p className="text-xs text-[#57534E]">
                Cada integrante entra con su PIN personal y accede solo a su área
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-[#57534E] hover:bg-[#FAF9F6]"
            aria-label="Cerrar gestión de usuarios"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 bg-[#FAF9F6]">
          {/* Resumen de privilegios por rol */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(['admin', 'cajero', 'cocina'] as RolStaff[]).map((rol) => (
              <div key={rol} className="bg-white border border-[#E4E0D8] rounded-xl p-3 space-y-1">
                <span
                  className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md ${
                    rol === 'admin'
                      ? 'bg-amber-100 text-amber-900'
                      : rol === 'cajero'
                        ? 'bg-sky-100 text-sky-900'
                        : 'bg-emerald-100 text-emerald-900'
                  }`}
                >
                  {ROL_LABELS[rol]}
                </span>
                <p className="text-[11px] text-[#57534E] leading-relaxed">
                  {DESCRIPCION_PRIVILEGIOS[rol]}
                </p>
              </div>
            ))}
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {exitoMsg && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-4 py-2.5 text-xs text-[#166534]">
              {exitoMsg}
            </div>
          )}

          {/* Crear nuevo usuario */}
          <form onSubmit={handleCrear} className="bg-white border border-[#E4E0D8] rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#1C1917]">Agregar integrante con PIN</h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Nombre
                </label>
                <input
                  type="text"
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  placeholder="Ej: María (Caja) o Carlos (Cocina)"
                  maxLength={40}
                  className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] focus:outline-none focus:border-[#B45309]"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Rol / Privilegio
                </label>
                <select
                  value={nuevoRol}
                  onChange={(e) => setNuevoRol(e.target.value as RolStaff)}
                  className="w-full text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917]"
                >
                  <option value="cajero">Cajero</option>
                  <option value="cocina">Cocina</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  PIN (4–8 díg.)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  value={nuevoPin}
                  onChange={(e) => setNuevoPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ej: 2244"
                  className="w-full font-mono-tabular text-xs px-3 py-2.5 rounded-xl border border-[#E4E0D8] bg-[#FAF9F6] text-center"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={creando}
                  className="w-full min-h-[38px] px-3 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-xl hover:bg-[#92400E] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Crear</span>
                </button>
              </div>
            </div>
          </form>

          {/* Lista de usuarios */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#57534E]">
              Usuarios registrados ({users.length})
            </h3>
            {loading ? (
              <p className="text-xs text-[#78716C] py-4 text-center">Cargando usuarios...</p>
            ) : users.length === 0 ? (
              <p className="text-xs text-[#78716C] py-4 text-center bg-white border border-[#E4E0D8] rounded-xl">
                Solo está activo el PIN maestro de entorno. Agrega usuarios de Cajero o Cocina arriba.
              </p>
            ) : (
              <div className="space-y-2">
                {users.map((u) => {
                  const esActual = currentUser?.id === u.id;
                  const editandoPin = pinEditId === u.id;
                  return (
                    <div
                      key={u.id}
                      className="bg-white border border-[#E4E0D8] rounded-xl p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#1C1917]">{u.nombre}</span>
                          {esActual && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                              Sesión actual
                            </span>
                          )}
                          {!u.activo && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-red-50 text-red-700">
                              Desactivado
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={u.rol}
                            onChange={(e) =>
                              void handleActualizarUsuario(u.id, { rol: e.target.value as RolStaff })
                            }
                            aria-label={`Rol de ${u.nombre}`}
                            className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] font-semibold text-[#1C1917]"
                          >
                            <option value="admin">Administrador</option>
                            <option value="cajero">Cajero</option>
                            <option value="cocina">Cocina</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              setPinEditId(editandoPin ? null : u.id);
                              setPinEditVal('');
                            }}
                            className="h-8 px-2.5 text-xs font-semibold rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] text-[#1C1917] hover:border-[#B45309] inline-flex items-center gap-1"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Cambiar PIN</span>
                          </button>

                          <button
                            type="button"
                            disabled={esActual}
                            onClick={() =>
                              void handleActualizarUsuario(u.id, { activo: !u.activo })
                            }
                            className="h-8 px-2.5 text-xs font-semibold rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] text-[#57534E] hover:text-[#1C1917] disabled:opacity-40 inline-flex items-center gap-1"
                            title={u.activo ? 'Desactivar usuario' : 'Reactivar usuario'}
                          >
                            {u.activo ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Desactivar</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Activar</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={esActual}
                            onClick={() => void handleEliminar(u)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg border border-[#E4E0D8] text-[#DC2626] hover:bg-red-50 disabled:opacity-35"
                            title={`Eliminar a ${u.nombre}`}
                            aria-label={`Eliminar a ${u.nombre}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {editandoPin && (
                        <div className="flex items-center gap-2 pt-2 border-t border-[#F3F1EC]">
                          <input
                            type="password"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            value={pinEditVal}
                            onChange={(e) => setPinEditVal(e.target.value.replace(/\D/g, ''))}
                            placeholder="Nuevo PIN (4–8 dígitos)"
                            className="w-44 font-mono-tabular text-xs px-3 py-1.5 rounded-lg border border-[#E4E0D8] bg-[#FAF9F6]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleActualizarUsuario(u.id, { pin: pinEditVal })}
                            className="h-8 px-3 bg-[#1C1917] text-white text-xs font-semibold rounded-lg hover:bg-[#B45309]"
                          >
                            Guardar PIN
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPinEditId(null);
                              setPinEditVal('');
                            }}
                            className="h-8 px-2.5 text-xs text-[#57534E]"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
