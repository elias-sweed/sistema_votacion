import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { CLAVES_CACHE, guardarCache, leerCache } from '../../lib/panelCache'
import { esVotoBlanco } from '../../lib/votoBlanco'
import { ConfettiCelebracion } from '../../components/ui/ConfettiCelebracion'
import KioskHeader from '../voting/KioskHeader'

/* ───────────── Tipos ───────────── */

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
  logoUrl: string | null
  eleccionAbierta: boolean
  actualizadoEn: number
}

type ResultadosPageProps = {
  onNavigate?: (vista: string) => void
}

type ResultadosPublicosRpc = {
  resultados?: unknown
  total_votantes?: unknown
  titulo?: unknown
  centro?: unknown
  logo_url?: unknown
  eleccion_abierta?: unknown
}

function esRegistro(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsearResultados(value: unknown): Resultado[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((fila) => {
    if (!esRegistro(fila) || typeof fila.id !== 'string' || typeof fila.nombre !== 'string') return []
    return [{
      id: fila.id,
      nombre: fila.nombre,
      votos: Number(fila.votos) || 0,
      foto_url: typeof fila.foto_url === 'string' ? fila.foto_url : null
    }]
  })
}

/* ───────────── Constantes ───────────── */

const INTERVALO_SONDEO_MS = 20000
const ESPERA_REALTIME_MS = 1200
const PALETA = ['#fbbf24', '#34d399', '#38bdf8', '#fb7185', '#a78bfa', '#2dd4bf', '#fb923c', '#a3e635']

const MEDALLAS = [
  'border-amber-300/50 bg-amber-400/15 text-amber-200',
  'border-slate-300/40 bg-slate-300/10 text-slate-200',
  'border-orange-300/40 bg-orange-400/10 text-orange-200'
]

/* ───────────── Utilidades ───────────── */

function formatearPorcentaje(valor: number): string {
  return valor.toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function useNumeroAnimado(objetivo: number, duracion = 800): number {
  const [valor, setValor] = useState(objetivo)
  const actual = useRef(objetivo)

  useEffect(() => {
    const inicio = actual.current
    if (inicio === objetivo) return
    const t0 = performance.now()
    let raf = 0
    const paso = (t: number) => {
      const p = Math.min((t - t0) / duracion, 1)
      const suave = 1 - Math.pow(1 - p, 3)
      const v = inicio + (objetivo - inicio) * suave
      actual.current = v
      setValor(v)
      if (p < 1) raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [objetivo, duracion])

  return valor
}

function Numero({ valor, decimales = 0, sufijo = '' }: { valor: number; decimales?: number; sufijo?: string }) {
  const animado = useNumeroAnimado(valor)
  const texto = decimales > 0
    ? formatearPorcentaje(animado)
    : Math.round(animado).toLocaleString('es-PE')
  return <>{texto}{sufijo}</>
}

function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

function Avatar({ c, color, tam = 48 }: { c: Resultado; color: string; tam?: number }) {
  return c.foto_url ? (
    <img
      src={c.foto_url}
      alt={c.nombre}
      style={{ width: tam, height: tam, borderColor: color }}
      className="shrink-0 rounded-full border-2 object-cover"
    />
  ) : (
    <div
      style={{ width: tam, height: tam, borderColor: color, color }}
      className="flex shrink-0 items-center justify-center rounded-full border-2 bg-white/5 text-sm font-bold"
    >
      {iniciales(c.nombre)}
    </div>
  )
}

function Destello({ visible, delta }: { visible: boolean; delta?: number }) {
  if (!visible) return null
  return (
    <span className="pointer-events-none absolute -top-2 right-3 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300 shadow-[0_6px_18px_-8px_rgba(16,185,129,0.8)]">
      +{delta ?? 1}
    </span>
  )
}

/* ───────────── Página ───────────── */

export default function ResultadosPublicoPage(_props: ResultadosPageProps) {
  const [datosIniciales] = useState(() => leerCache<Datos>(CLAVES_CACHE.resultados))
  const [datos, setDatos] = useState<Datos | null>(datosIniciales)
  const [cargando, setCargando] = useState(datosIniciales === null)
  const [actualizando, setActualizando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enVivo, setEnVivo] = useState(false)
  const [destello, setDestello] = useState<Record<string, number>>({})
  const [deltas, setDeltas] = useState<Record<string, number>>({})

  const datosRef = useRef<Datos | null>(datosIniciales)

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) {
      setCargando(true)
      setActualizando(true)
    }
    setError(null)

    // Camino público: la función de Supabase devuelve solo agregados y
    // funciona sin sesión, sin exponer votantes ni votos individuales.
    const publico = await supabase.rpc('resultados_publicos')
    const filaPublica: unknown = Array.isArray(publico.data) ? publico.data[0] : publico.data

    let filas: Resultado[] = []
    let totalVotantes = 0
    let titulo = ''
    let centro = ''
    let logoUrl: string | null = null
    let eleccionAbierta = false

    if (!publico.error && esRegistro(filaPublica)) {
      const datosRpc = filaPublica as ResultadosPublicosRpc
      filas = parsearResultados(datosRpc.resultados)
      totalVotantes = Number(datosRpc.total_votantes) || 0
      titulo = typeof datosRpc.titulo === 'string' ? datosRpc.titulo : ''
      centro = typeof datosRpc.centro === 'string' ? datosRpc.centro : ''
      logoUrl = typeof datosRpc.logo_url === 'string' ? datosRpc.logo_url : null
      eleccionAbierta = datosRpc.eleccion_abierta === true
    } else {
      // Respaldo para administradores o bases donde aún no se aplicó la 027.
      const [resultados, configuracion, votantes] = await Promise.all([
        supabase.from('resultados').select('id, nombre, votos, foto_url'),
        supabase.from('configuracion').select('titulo, centro, logo_url, eleccion_abierta').eq('id', 1).maybeSingle(),
        // La clave primaria del padrón es `dni`; contar `id` siempre fallaba.
        supabase.from('votantes').select('dni', { count: 'exact', head: true })
      ])

      if (resultados.error) {
        console.error(
          '[sistema-votacion] No se pudieron cargar los resultados públicos',
          publico.error ?? resultados.error
        )
        setError('No se pudieron cargar los resultados. Inténtalo de nuevo en unos segundos.')
        setCargando(false)
        setActualizando(false)
        return
      }

      filas = ((resultados.data ?? []) as Resultado[]).map((fila) => ({
        id: fila.id,
        nombre: fila.nombre,
        votos: Number(fila.votos) || 0,
        foto_url: fila.foto_url ?? null
      }))
      totalVotantes = votantes.error ? 0 : votantes.count ?? 0
      titulo = configuracion?.data?.titulo || ''
      centro = configuracion?.data?.centro || ''
      logoUrl = configuracion?.data?.logo_url ?? null
      eleccionAbierta = configuracion?.data?.eleccion_abierta === true
    }

    const totalVotos = filas.reduce((suma, fila) => suma + fila.votos, 0)
    const participacion = totalVotantes > 0 ? Math.min((totalVotos / totalVotantes) * 100, 100) : 0

    // Detectar votos nuevos para animar la carrera.
    const previo = datosRef.current
    const resultadosPrevios = Array.isArray(previo?.resultados) ? previo.resultados : []
    if (previo) {
      const ahora = Date.now()
      const nuevosDestellos: Record<string, number> = {}
      const nuevosDeltas: Record<string, number> = {}

      filas.forEach((fila) => {
        const antes = resultadosPrevios.find((r) => r.id === fila.id)?.votos ?? fila.votos
        const delta = fila.votos - antes
        if (delta > 0) {
          nuevosDestellos[fila.id] = ahora
          nuevosDeltas[fila.id] = delta
        }
      })

      if (Object.keys(nuevosDestellos).length > 0) {
        setDestello((a) => ({ ...a, ...nuevosDestellos }))
        setDeltas((a) => ({ ...a, ...nuevosDeltas }))
        window.setTimeout(() => {
          setDestello((a) => {
            const copia = { ...a }
            Object.keys(nuevosDestellos).forEach((id) => {
              if (copia[id] === nuevosDestellos[id]) delete copia[id]
            })
            return copia
          })
        }, 2200)
      }
    }

    const nuevo: Datos = {
      resultados: filas.sort((a, b) => b.votos - a.votos),
      totalVotos,
      totalVotantes,
      totalVotaron: totalVotos,
      participacion,
      titulo,
      centro,
      logoUrl,
      eleccionAbierta,
      actualizadoEn: Date.now()
    }

    datosRef.current = nuevo
    setDatos(nuevo)
    guardarCache(CLAVES_CACHE.resultados, nuevo)
    setCargando(false)
    setActualizando(false)
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  // Realtime: cada voto nuevo refresca la carrera.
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

  // Sondeo de respaldo.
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

  /* ───── Derivados ───── */

  const resultados = Array.isArray(datos?.resultados) ? datos.resultados : []
  const totalVotos = datos?.totalVotos ?? 0
  const totalVotantes = datos?.totalVotantes ?? 0
  const hayParticipacion = totalVotantes > 0

  const ordenados = [...resultados].sort((a, b) => b.votos - a.votos || a.nombre.localeCompare(b.nombre))
  const reales = ordenados.filter((c) => !esVotoBlanco(c.id))
  const blanco = ordenados.find((c) => esVotoBlanco(c.id)) ?? null

  const lider = reales.find((c) => c.votos > 0) ?? null
  const segundo = lider ? reales.find((c) => c.id !== lider.id && c.votos > 0) ?? null : null
  const empate = Boolean(
    reales.length > 1 &&
    reales[0].votos === reales[1].votos &&
    reales[0].votos > 0
  )
  const sinVotos = reales.every((c) => c.votos === 0)
  const todosVotaron = hayParticipacion && totalVotos >= totalVotantes
  const ganador = todosVotaron && lider !== null && !empate
  const ventaja = lider && segundo ? lider.votos - segundo.votos : lider?.votos ?? 0

  const colores = new Map(
    [...resultados]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c, i) => [c.id, PALETA[i % PALETA.length]])
  )
  const porcentaje = new Map(resultados.map((c) => [c.id, totalVotos > 0 ? (c.votos / totalVotos) * 100 : 0]))
  const maxVotos = Math.max(...reales.map((c) => c.votos), 1)
  const colorLider = lider ? colores.get(lider.id) ?? '#fbbf24' : '#fbbf24'
  const participacionAnimada = datos?.participacion ?? 0
  const faltan = Math.max(totalVotantes - totalVotos, 0)

  return (
    <>
      <ConfettiCelebracion
        activo={ganador}
        clave={lider?.id ?? 'sin-ganador'}
        colores={lider ? [colorLider] : PALETA}
      />

      <main className="relative mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="space-y-4 sm:space-y-5">
          {/* Encabezado: mismo diseño que el kiosco */}
          <div>
            <KioskHeader
              titulo={datos?.titulo || 'Resultados de la elección'}
              centro={datos?.centro}
              logoUrl={datos?.logoUrl}
            />

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full border border-blue-300/15 bg-blue-400/6 px-3 py-1.5 text-[10px] uppercase tracking-[0.24em] text-blue-200/70">
                Resultados públicos
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/4 px-3 py-1.5 text-xs font-medium text-slate-300">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  {enVivo && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  )}
                  <span className={`relative inline-flex h-2 w-2 rounded-full ${enVivo ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                </span>
                {enVivo ? 'En vivo' : `Cada ${INTERVALO_SONDEO_MS / 1000} s`}
              </span>
              {datos && (
                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                    datos.eleccionAbierta
                      ? 'border border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
                      : 'border border-slate-400/20 bg-slate-400/10 text-slate-300'
                  }`}
                >
                  {datos.eleccionAbierta ? 'Votación abierta' : 'Votación cerrada'}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between">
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
            <div className="space-y-4" aria-busy="true">
              <div className="h-36 animate-pulse rounded-3xl border border-white/10 bg-white/4" />
              <div className="h-72 animate-pulse rounded-3xl border border-white/10 bg-white/4" />
              <p className="text-center text-sm text-slate-400">Cargando resultados…</p>
            </div>
          ) : resultados.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-slate-950/55 p-10 text-center backdrop-blur-xl">
              <h2 className="text-xl font-semibold text-slate-200">Aún no hay resultados</h2>
              <p className="mt-2 text-sm text-slate-500">Los resultados aparecerán cuando se registre el primer voto.</p>
            </div>
          ) : (
            <>
              {/* Ganador / va ganando */}
              <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-slate-950/55 p-5 shadow-[0_24px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full opacity-25 blur-3xl transition-colors duration-1000"
                  style={{ backgroundColor: colorLider }}
                />

                {sinVotos ? (
                  <div className="relative">
                    <p className="text-lg font-semibold text-white">Todavía no hay votos</p>
                    <p className="mt-1 text-sm text-slate-400">La carrera empieza con el primer voto.</p>
                  </div>
                ) : empate ? (
                  <div className="relative">
                    <p className="text-xs uppercase tracking-[0.24em] text-amber-200/70">
                      {todosVotaron ? 'Resultado final' : 'Va empatado'}
                    </p>
                    <h2 className="mt-2 text-2xl font-bold text-white">Empate en el primer lugar</h2>
                    <p className="mt-1 text-sm text-slate-400">
                      {reales
                        .filter((c) => c.votos === reales[0].votos)
                        .map((c) => c.nombre)
                        .join(' y ')}{' '}
                      tienen {reales[0].votos} {reales[0].votos === 1 ? 'voto' : 'votos'} cada uno.
                    </p>
                  </div>
                ) : lider ? (
                  <div className="relative flex items-center gap-4 sm:gap-5">
                    <Avatar c={lider} color={colorLider} tam={68} />
                    <div className="min-w-0">
                      <p className={`text-xs uppercase tracking-[0.24em] ${ganador ? 'text-amber-200/80' : 'text-blue-200/70'}`}>
                        {ganador ? 'Ganador' : 'Va ganando'}
                      </p>
                      <h2 className="mt-1 truncate text-2xl font-bold text-white sm:text-3xl">{lider.nombre}</h2>
                      <p className="mt-1 text-sm text-slate-300">
                        <span className="font-semibold text-white"><Numero valor={lider.votos} /></span>{' '}
                        {lider.votos === 1 ? 'voto' : 'votos'} ·{' '}
                        <span className="font-semibold text-white">
                          <Numero valor={porcentaje.get(lider.id) ?? 0} decimales={1} sufijo=" %" />
                        </span>
                        {segundo && ventaja > 0 && (
                          <span className="text-slate-400"> · {ventaja} {ventaja === 1 ? 'voto' : 'votos'} de ventaja</span>
                        )}
                      </p>
                    </div>
                  </div>
                ) : null}

                {ganador && (
                  <p className="relative mt-4 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-200">
                    ¡Todos los estudiantes votaron!
                  </p>
                )}
              </section>

              {/* Carrera de votos */}
              <section className="rounded-3xl border border-white/10 bg-slate-950/55 p-5 shadow-[0_24px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-6">
                <div className="mb-5 flex items-end justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-white">Carrera de votos</h2>
                    <p className="mt-0.5 text-xs text-slate-400">Quién va ganando, voto a voto.</p>
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-slate-400">
                    Meta
                  </span>
                </div>

                <ol className="space-y-2.5">
                  {reales.map((c, i) => {
                    const color = colores.get(c.id) ?? '#fff'
                    const pct = porcentaje.get(c.id) ?? 0
                    const avance = maxVotos > 0 ? (c.votos / maxVotos) * 100 : 0
                    const esLider = lider?.id === c.id && !empate
                    const mostrarDestello = Boolean(destello[c.id])

                    return (
                      <li
                        key={c.id}
                        className={`relative rounded-2xl border px-3 py-3 transition-colors sm:px-4 ${
                          esLider
                            ? 'border-white/20 bg-white/6'
                            : 'border-white/[0.07] bg-white/2.5'
                        }`}
                      >
                        <Destello visible={mostrarDestello} delta={deltas[c.id]} />

                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${
                              MEDALLAS[i] ?? 'border-white/10 bg-white/4 text-slate-400'
                            }`}
                          >
                            {i + 1}
                          </span>

                          <Avatar c={c} color={color} tam={40} />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-3">
                              <p className="truncate text-sm font-semibold text-white">{c.nombre}</p>
                              <p className="shrink-0 text-xs text-slate-400">
                                <span className="text-base font-bold tabular-nums text-white">
                                  <Numero valor={c.votos} />
                                </span>{' '}
                                {c.votos === 1 ? 'voto' : 'votos'} ·{' '}
                                <span className="font-semibold tabular-nums text-slate-200">
                                  <Numero valor={pct} decimales={1} sufijo=" %" />
                                </span>
                              </p>
                            </div>

                            <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-white/[0.07]">
                              <div
                                className="h-full rounded-full transition-[width] duration-1000 ease-out"
                                style={{
                                  width: `${c.votos > 0 ? Math.max(avance, 4) : 0}%`,
                                  background: `linear-gradient(90deg, ${color}99, ${color})`
                                }}
                              />
                              <span
                                aria-hidden="true"
                                className="absolute inset-y-0 right-0 w-1.5 opacity-40"
                                style={{
                                  backgroundImage:
                                    'repeating-linear-gradient(0deg, #fff 0, #fff 3px, transparent 3px, transparent 6px)'
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ol>

                {blanco && blanco.votos > 0 && (
                  <p className="mt-4 rounded-xl border border-white/[0.07] bg-white/2 py-2 text-xs text-slate-400">
                    Voto en blanco: <span className="font-semibold text-slate-200">{blanco.votos}</span>. No elige candidato.
                  </p>
                )}
              </section>

              {/* Participación */}
              <section className="rounded-3xl border border-white/10 bg-slate-950/55 p-5 shadow-[0_24px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-6">
                {hayParticipacion ? (
                  <>
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Participación</p>
                        <p className="mt-1 text-3xl font-bold tabular-nums text-white">
                          <Numero valor={participacionAnimada} decimales={1} sufijo=" %" />
                        </p>
                      </div>
                      <p className="text-right text-xs leading-relaxed text-slate-400">
                        <span className="block text-base font-semibold text-white">{totalVotos} de {totalVotantes}</span>
                        estudiantes ya votaron
                      </p>
                    </div>

                    <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full bg-linear-to-r from-emerald-400 to-teal-300 transition-[width] duration-1000 ease-out"
                        style={{ width: `${participacionAnimada}%` }}
                      />
                    </div>

                    <p className={`mt-3 text-xs font-medium ${todosVotaron ? 'text-emerald-300' : 'text-slate-400'}`}>
                      {todosVotaron
                        ? 'Votación completada: todos los estudiantes emitieron su voto.'
                        : `Faltan ${faltan} ${faltan === 1 ? 'estudiante' : 'estudiantes'} por votar.`}
                    </p>
                  </>
                ) : (
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400">Votos emitidos</p>
                      <p className="mt-1 text-3xl font-bold tabular-nums text-white"><Numero valor={totalVotos} /></p>
                    </div>
                    <p className="text-right text-xs text-slate-500">La participación se mostrará cuando esté disponible.</p>
                  </div>
                )}
              </section>

              <p className="text-center text-[11px] uppercase tracking-[0.24em] text-slate-600">
                {actualizando ? 'Actualizando resultados…' : 'Resultados actualizados automáticamente'}
              </p>
            </>
          )}
        </div>
      </main>
    </>
  )
}

export type { Datos, Resultado, ResultadosPageProps }
