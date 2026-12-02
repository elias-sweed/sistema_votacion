import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { mensajeDeError } from '../../lib/supabaseErrors'
import { AdminButton } from '../../components/ui/AdminButton'
import { AdminCard } from '../../components/ui/AdminCard'
import { Badge } from '../../components/ui/Badge'
import { RevealSection } from '../../components/ui/RevealSection'

type Movimiento = {
  id: number
  creado_en: string
  actor_email: string | null
  rol: string | null
  accion: string
  entidad: string
  entidad_id: string | null
  detalle: Record<string, unknown> | null
}

// Emojis y colores por tipo de acción
const ACCION_EMOJI: Record<string, { emoji: string; color: string }> = {
  alta: { emoji: '➕', color: 'emerald' },
  editar: { emoji: '✏️', color: 'amber' },
  activar: { emoji: '🟢', color: 'emerald' },
  desactivar: { emoji: '🔴', color: 'red' },
  eliminar: { emoji: '🗑️', color: 'red' },
}

// Emojis y colores por entidad
const ENTIDAD_EMOJI: Record<string, { emoji: string; color: string }> = {
 candidato: { emoji: '👤', color: 'blue' },
 votante: { emoji: '📋', color: 'amber' },
 operador: { emoji: '👤', color: 'purple' },
}

// Etiquetas amigables
const ETIQUETAS_ACCION: Record<string, string> = {
  alta: 'Alta',
  editar: 'Edición',
  activar: 'Activación',
  desactivar: 'Desactivación',
  eliminar: 'Eliminación',
}

const ETIQUETAS_ENTIDAD: Record<string, string> = {
 candidato: 'Candidato',
 votante: 'Padrón',
 operador: 'Cuenta operador',
}

function resumenDetalle(detalle: Record<string, unknown> | null): string {
  if (!detalle) return ''
  const nombre = detalle.nombre
  const email = detalle.email
  if (typeof nombre === 'string' && nombre.trim()) return nombre
  if (typeof email === 'string' && email.trim()) return email
  return ''
}

// Paginación simple: iniciar en 0, máximo 20 por página
const REGISTROS_POR_PAGINA = 20

export default function AuditoriaPage() {
  const [movimientos, setMovimientos] = useState<Movimiento[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pagina, setPagina] = useState(1)

  const cargar = useCallback(async (p: number = pagina) => {
    setCargando(true)
    setError(null)
    const from = (p - 1) * REGISTROS_POR_PAGINA
    const to = from + REGISTROS_POR_PAGINA - 1

    const { data, error: err } = await supabase
      .from('auditoria_operador')
      .select('id, creado_en, actor_email, rol, accion, entidad, entidad_id, detalle')
      .order('creado_en', { ascending: false })
      .range(from, to)

    if (err) {
      setError(mensajeDeError(err, 'No se pudo cargar la auditoría.'))
    } else {
      setMovimientos(data ?? [])
    }
    setCargando(false)
    setPagina(p)
  }, [pagina])

  useEffect(() => { void cargar(1) }, [cargar])

  return (
    <RevealSection className="space-y-5">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="text-sm text-slate-400">
          Altas, ediciones, activaciones, desactivaciones y eliminaciones realizadas en el panel.
        </p>
        <AdminButton variant="secondary" size="sm" onClick={() => void cargar(1)} disabled={cargando}>
          {cargando ? 'Actualizando…' : 'Actualizar'}
        </AdminButton>
      </div>

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      {!cargando && movimientos.length === 0 && (
        <p className="text-sm text-slate-500">Todavía no hay movimientos registrados.</p>
      )}

      {movimientos.length > 0 && (
        <AdminCard className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-white/4 text-[10px] uppercase tracking-[0.12em] text-slate-500]">
                <tr>
                  <th className="px-4 py-3 font-medium">#</th>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Acción</th>
                  <th className="px-4 py-3 font-medium">Entidad</th>
                  <th className="px-4 py-3 font-medium">Detalle</th>
                  <th className="px-4 py-3 font-medium">Responsable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {movimientos.map((movimiento, indice) => {
                  const accionInfo = ACCION_EMOJI[movimiento.accion] ?? { emoji: '•', color: 'default' }
                  const entidadInfo = ENTIDAD_EMOJI[movimiento.entidad] ?? { emoji: '•', color: 'default' }
                  const accionEtiqueta = ETIQUETAS_ACCION[movimiento.accion] ?? movimiento.accion
                  const entidadEtiqueta = ETIQUETAS_ENTIDAD[movimiento.entidad] ?? movimiento.entidad

                  return (
                    <tr
                      key={movimiento.id}
                      className="text-slate-300 hover:bg-white/10 transition-colors"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-400">
                        {indice + 1}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">
                        {new Date(movimiento.creado_en).toLocaleString('es-PE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[14px] font-bold ${accionInfo.color}-600`}>
                            {accionInfo.emoji}
                          </span>
                          <Badge variant={movimiento.accion === 'eliminar' ? 'danger' : 'info'}>
                            {accionEtiqueta}
                          </Badge>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[12px] font-bold ${entidadInfo.color}-400`}>
                            {entidadInfo.emoji}
                          </span>
                          <span className="text-slate-400">{entidadEtiqueta}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="text-white">{resumenDetalle(movimiento.detalle)}</span>
                        {movimiento.entidad_id && (
                          <span className="ml-2 text-slate-500 text-xs">{movimiento.entidad_id}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {movimiento.actor_email ?? '—'}
                        {movimiento.rol && <span className="ml-2 text-slate-600">({movimiento.rol})</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </AdminCard>
      )}

      {/* Paginación simple */}
      {movimientos.length > 0 && (
        <div className="flex justify-center gap-2 mt-4">
          <AdminButton
            size="sm"
            onClick={() => setPagina(Math.max(1, pagina - 1))}
            disabled={pagina === 1}
          >
            Anterior
          </AdminButton>
          <span className="text-sm text-slate-500">
            Página {pagina} de {Math.max(1, Math.ceil((movimientos[0]?.id ?? 0) / REGISTROS_POR_PAGINA))}
          </span>
          <AdminButton
            size="sm"
            onClick={() => setPagina(pagina + 1)}
            disabled={movimientos.length < REGISTROS_POR_PAGINA || pagina >= Math.ceil((movimientos[0]?.id ?? 0) / REGISTROS_POR_PAGINA)}
          >
            Siguiente
          </AdminButton>
        </div>
      )}
    </RevealSection>
  )
}