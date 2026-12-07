import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { mensajeDeError } from '../../lib/supabaseErrors'
import { CLAVES_CACHE, guardarCache, leerCache } from '../../lib/panelCache'
import { RevealSection } from '../../components/ui/RevealSection'

type Resultado = {
  id: string
  nombre: string
  votos: number
  foto_url: string | null
}

type Datos = {
  resultados: Resultado[]
  totalVotos: number
  totalVotantes: number
  totalVotaron: number
  participacion: number
  titulo: string
  centro: string
  eleccionAbierta: boolean
  actualizadoEn: number
}

type ResultadosPageProps = {
  onNavigate?: (vista: string) => void
}

const INTERVALO_SONDEO_MS = 20000
const ESPERA_REALTIME_MS = 1200

function formatearPorcentaje(valor: number): string {
  return valor.toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

export default function ResultadosPublicoPage({ onNavigate }: ResultadosPageProps) {
  const [datosIniciales] = useState(() => leerCache<Datos>(CLAVES_CACHE.resultados))
  const [datos, setDatos] = useState<Datos | null>(datosIniciales)
  const [cargando, setCargando] = useState(datosIniciales === null)
  const [actualizando, setActualizando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enVivo, setEnVivo] = useState(false)

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) {
      setCargando(true)
      setActualizando(true)
    }
    setError(null)

    const [resultados, configuracion] = await Promise.all([
      supabase.from('resultados').select('id, nombre, votos, foto_url'),
      supabase.from('configuracion').select('titulo, centro, eleccion_abierta').eq('id', 1).maybeSingle()
    ])

    const primerError = resultados.error
    if (primerError) {
      setError(mensajeDeError(primerError, 'No se pudieron cargar los resultados.'))
      setCargando(false)
      setActualizando(false)
      return
    }

    const filas: Resultado[] = ((resultados.data ?? []) as Resultado[]).map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      votos: Number(fila.votos) || 0,
      foto_url: fila.foto_url ?? null
    }))

    const totalVotos = filas.reduce((suma, fila) => suma + (Number(fila.votos) || 0), 0)
    const totalVotantes = 0
    const participacion = totalVotos > 0 ? ((totalVotos / (totalVotantes || 1)) * 100) : 0

    const nuevo: Datos = {
      resultados: filas.sort((a, b) => b.votos - a.votos),
      totalVotos,
      totalVotantes,
      totalVotaron: totalVotos,
      participacion,
      titulo: configuracion?.data?.titulo || '',
      centro: configuracion?.data?.centro || '',
      eleccionAbierta: configuracion?.data?.eleccion_abierta === true,
      actualizadoEn: Date.now()
    }

    setDatos(nuevo)
    guardarCache(CLAVES_CACHE.resultados, nuevo)
    setCargando(false)
    setActualizando(false)
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  // Realtime
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | null = null

    const canal = supabase
      .channel('resultados-publico-vivos')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'votos' }, () => {
        if (espera) clearTimeout(espera)
        espera = setTimeout(() => {
          void cargar(true)
        }, ESPERA_REALTIME_MS)
      })
      .subscribe((estado) => {
        setEnVivo(estado === 'SUBSCRIBED')
      })

    return () => {
      if (espera) clearTimeout(espera)
      void supabase.removeChannel(canal)
    }
  }, [cargar])

  useEffect(() => {
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === 'visible') void cargar(true)
    }, INTERVALO_SONDEO_MS)

    const alVolver = () => {
      if (document.visibilityState === 'visible') void cargar(true)
    }

    document.addEventListener('visibilitychange', alVolver)

    return () => {
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [cargar])

  const resultados = datos?.resultados ?? []
  const totalVotos = datos?.totalVotos ?? 0
  const hayResultados = resultados.length > 0
  const ordenados = [...resultados].sort((a, b) => b.votos - a.votos)

  const lider = hayResultados ? ordenados[0] ?? null : null
  const empatado = hayResultados && ordenados.length > 1 && ordenados[0].votos === ordenados[1].votos && ordenados[0].votos > 0
  const sinGanadorReal = hayResultados && lider !== null && lider.votos === 0

  // Calcular porcentajes para los gráficos
  const porcentajes = ordenados.map(c => (c.votos / Math.max(totalVotos, 1)) * 100)

  return (
    <RevealSection className="space-y-6">
      <section className="pb-6">
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {enVivo && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                )}
              </span>
              <span className={`relative inline-flex h-2 w-2 rounded-full ${enVivo ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            </span>
            <span className="text-xs text-slate-500">
              {enVivo ? 'En vivo' : `Actualización cada ${INTERVALO_SONDEO_MS / 1000} s`}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
            {datos && (
              <span className="text-sm text-slate-500">
                Elección {datos.eleccionAbierta ? 'abierta' : 'cerrada'}
              </span>
            )}
            {actualizando && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                </span>
                <span>Actualizando...</span>
              </span>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void cargar()}
            className="self-start rounded-lg border border-red-400/30 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-500/15 sm:self-auto"
          >
            Reintentar
          </button>
        </div>
      )}

      {cargando && !datos ? (
        <div className="pt-8 text-center">
          <span className="text-slate-400">Cargando resultados...</span>
        </div>
      ) : !hayResultados ? (
        <div className="pt-8 text-center">
          <span className="text-3xl font-medium text-slate-300">∎</span>
          <h3 className="text-xl font-medium text-slate-300 mt-4">Aún no hay resultados</h3>
          <p className="text-slate-500">No hay candidatos registrados aún.</p>
          {onNavigate && (
            <button className="mt-3 rounded bg-slate-800 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700" onClick={() => onNavigate('candidatos')}>
              Ir a Candidatos
            </button>
          )}
        </div>
      ) : (
        <div className="pt-8">
          {/* Sección: Ganador */}
          <div className="bg-white/3 rounded-xl p-6 mb-8">
            <div className="flex items-center gap-4">
              {lider && (
                <div className="relative w-16 h-16 rounded-full overflow-hidden bg-gradient-to-br from-amber-400/12 via-white/4 to-transparent">
                  {lider.foto_url ? (
                    <img src={lider.foto_url} alt={lider.nombre} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex items-center justify-center h-full w-full">
                      <span className="text-2xl font-bold text-amber-300">★</span>
                    </div>
                  )}
                </div>
              )}
              <div>
                <p className="text-lg font-bold text-white">{lider?.nombre || ''}</p>
                <p className="text-sm text-slate-400">{lider?.votos ?? 0} {lider?.votos === 1 ? 'voto' : 'votos'}</p>
              </div>
            </div>
          </div>

          {/* Sección: Podio con imágenes y porcentajes */}
          <h3 className="text-xl font-semibold text-slate-100 mb-4">Podio</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {ordenados.map((candidato, indice) => {
              const esPrimero = indice === 0 && !empatado && !sinGanadorReal
              return (
                <div
                  key={candidato.id}
                  className={`rounded-xl border p-4 border-slate-200 bg-white/3 transition-colors ${esPrimero ? 'border-amber-400/40' : ''} relative`}
                >
                  {/* Foto del candidato */}
                  {candidato.foto_url ? (
                    <img
                      src={candidato.foto_url}
                      alt={candidato.nombre}
                      className="w-20 h-20 rounded-lg object-cover mx-auto mb-3"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-lg bg-slate-300 mx-auto flex items-center justify-center"
                    >
                      <span className="text-2xl font-bold text-amber-300">★</span>
                    </div>
                  )}

                  {/* Nombre y votos */}
                  <div className="text-center">
                    <p className="font-bold text-white">{indice + 1}</p>
                    <p className="text-sm text-slate-300 mb-1">{candidato.nombre}</p>
                    <p className="text-2xl font-bold text-white mb-2">{candidato.votos}</p>
                    <p className="text-xs text-slate-400">{formatearPorcentaje(porcentajes[indice])}%</p>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Leyenda de participación */}
          <h3 className="text-xl font-semibold text-slate-100 mb-4">Participación</h3>
          <div className="grid grid-cols-2 gap-2">
            {ordenados.map((candidato, indice) => {
              return (
                <div key={candidato.id} className="flex items-center justify-between">
                  <span className="text-sm text-slate-300">{candidato.nombre}</span>
                  <span className="text-xs font-bold text-white">{formatearPorcentaje(porcentajes[indice])}%</span>
                </div>
              )
            })}
          </div>

          {/* Información general */}
          <div className="pt-6 border-t border-white/10">
            <div className="flex flex-col sm:flex-row justify-between items-center gap-4 text-sm text-slate-400">
              <span>Total de votos: {totalVotos} {totalVotos === 1 ? 'voto' : 'votos'}</span>
              <span>Participación: {formatearPorcentaje(datos?.participacion ?? 0)}%</span>
              <span>Actualización: {new Date().toLocaleTimeString('es-PE')}</span>
            </div>
          </div>
        </div>
      )}
    </RevealSection>
  )
}

// Exportar types
export type { Datos, Resultado, ResultadosPageProps }