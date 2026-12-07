import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { mensajeDeError } from '../../lib/supabaseErrors'
import { CLAVES_CACHE, guardarCache, leerCache } from '../../lib/panelCache'
import { RevealSection } from '../../components/ui/RevealSection'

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
  eleccionAbierta: boolean
  actualizadoEn: number
}

type Evento = { clave: string; nombre: string; delta: number; hora: number; color: string }
type Grafico = 'barras' | 'columnas' | 'pastel' | 'dona'

type ResultadosPageProps = {
  onNavigate?: (vista: string) => void
}

/* ───────────── Constantes ───────────── */

const INTERVALO_SONDEO_MS = 20000
const ESPERA_REALTIME_MS = 1200
const DURACION_DESTELLO_MS = 2200
const ALTO_FILA = 76

const PALETA = ['#fbbf24', '#34d399', '#38bdf8', '#fb7185', '#a78bfa', '#2dd4bf', '#fb923c', '#a3e635']

const GRAFICOS: { id: Grafico; etiqueta: string }[] = [
  { id: 'barras', etiqueta: 'Barras' },
  { id: 'columnas', etiqueta: 'Columnas' },
  { id: 'pastel', etiqueta: 'Pastel' },
  { id: 'dona', etiqueta: 'Dona' }
]

const PREGUNTAS = [
  {
    p: '¿Cada cuánto se actualizan los resultados?',
    r: 'Cuando alguien vota, la página se actualiza sola en un par de segundos. Si la conexión en vivo se corta, se refresca cada 20 segundos y al volver a esta pestaña.'
  },
  {
    p: '¿Cómo se calcula el porcentaje de cada candidato?',
    r: 'Se divide los votos del candidato entre el total de votos emitidos y se multiplica por 100. Los porcentajes siempre suman 100 %.'
  },
  {
    p: '¿Qué significa la participación?',
    r: 'Es el porcentaje de votantes habilitados que ya emitió su voto. Si no aparece, aún no se cargó la lista de votantes.'
  },
  {
    p: '¿Qué pasa si hay empate?',
    r: 'Mientras los dos primeros tengan los mismos votos se muestra “Empate”. No se declara ganador hasta que la elección cierre y haya diferencia.'
  },
  {
    p: '¿Estos resultados son finales?',
    r: 'Solo cuando el estado indique “Elección cerrada”. Mientras esté abierta, los números pueden cambiar con cada voto.'
  }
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
  const texto =
    decimales > 0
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

/* ───────────── Gráficos ───────────── */

type DatosGrafico = {
  lista: Resultado[] // orden estable (color fijo por candidato)
  ranking: Map<string, number>
  colores: Map<string, string>
  porcentaje: Map<string, number>
  total: number
  destello: Record<string, number>
  resaltado: string | null
  onResaltar: (id: string | null) => void
}

function Destello({ marca, delta }: { marca?: number; delta?: number }) {
  if (!marca) return null
  return (
    <span
      key={marca}
      className="rv-flotar pointer-events-none absolute -top-1 right-2 text-sm font-bold text-emerald-300"
    >
      +{delta ?? 1}
    </span>
  )
}

function BarrasHorizontales({ d, deltas }: { d: DatosGrafico; deltas: Record<string, number> }) {
  return (
    <div className="relative" style={{ height: d.lista.length * ALTO_FILA }}>
      {d.lista.map((c) => {
        const pos = d.ranking.get(c.id) ?? 0
        const color = d.colores.get(c.id) ?? '#fff'
        const pct = d.porcentaje.get(c.id) ?? 0
        const activo = d.resaltado === c.id
        const marca = d.destello[c.id]
        return (
          <div
            key={c.id}
            onMouseEnter={() => d.onResaltar(c.id)}
            onMouseLeave={() => d.onResaltar(null)}
            style={{ transform: `translateY(${pos * ALTO_FILA}px)`, height: ALTO_FILA - 10 }}
            className={`absolute inset-x-0 top-0 flex items-center gap-3 rounded-xl border px-3 transition-[transform,background-color,border-color] duration-700 ease-out ${
              activo ? 'border-white/25 bg-white/8' : 'border-white/8 bg-white/3'
            } ${marca ? 'rv-brillo' : ''}`}
          >
            <span className="w-5 text-center text-sm font-semibold text-slate-400">{pos + 1}</span>
            <Avatar c={c} color={color} tam={44} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium text-slate-100">{c.nombre}</span>
                <span className="shrink-0 text-sm tabular-nums text-slate-300">
                  <Numero valor={c.votos} /> {c.votos === 1 ? 'voto' : 'votos'} ·{' '}
                  <span className="font-semibold text-white"><Numero valor={pct} decimales={1} sufijo=" %" /></span>
                </span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/8">
                <div
                  className="h-full rounded-full transition-[width] duration-1000 ease-out"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>
            </div>
            <Destello marca={marca} delta={deltas[c.id]} />
          </div>
        )
      })}
    </div>
  )
}

function Columnas({ d, deltas }: { d: DatosGrafico; deltas: Record<string, number> }) {
  const maximo = Math.max(...d.lista.map((c) => c.votos), 1)
  return (
    <div className="flex h-72 items-end justify-around gap-3 border-b border-white/10 px-2 pt-6">
      {d.lista.map((c) => {
        const color = d.colores.get(c.id) ?? '#fff'
        const pct = d.porcentaje.get(c.id) ?? 0
        const alto = (c.votos / maximo) * 100
        const marca = d.destello[c.id]
        return (
          <div
            key={c.id}
            onMouseEnter={() => d.onResaltar(c.id)}
            onMouseLeave={() => d.onResaltar(null)}
            className="relative flex h-full min-w-0 max-w-28 flex-1 flex-col items-center justify-end"
          >
            <Destello marca={marca} delta={deltas[c.id]} />
            <span className="mb-1 text-xs tabular-nums text-slate-300">
              <Numero valor={c.votos} />
            </span>
            <div
              className={`w-full rounded-t-lg transition-[height,opacity] duration-1000 ease-out ${
                d.resaltado && d.resaltado !== c.id ? 'opacity-40' : 'opacity-100'
              } ${marca ? 'rv-brillo' : ''}`}
              style={{ height: `${Math.max(alto, 2)}%`, backgroundColor: color }}
            />
            <span className="mt-2 w-full truncate text-center text-xs text-slate-400" title={c.nombre}>
              {c.nombre.split(' ')[0]}
            </span>
            <span className="mb-2 text-xs font-semibold text-slate-200">{formatearPorcentaje(pct)} %</span>
          </div>
        )
      })}
    </div>
  )
}

function Circular({ d, dona }: { d: DatosGrafico; dona: boolean }) {
  const radio = dona ? 70 : 35
  const grosor = dona ? 28 : 70
  const circ = 2 * Math.PI * radio
  const total = useNumeroAnimado(d.total)
  let acumulado = 0

  const segmentos = d.lista.map((c) => {
    const fraccion = d.total > 0 ? c.votos / d.total : 0
    const largo = fraccion * circ
    const seg = { c, largo, desfase: acumulado }
    acumulado += largo
    return seg
  })

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-center sm:gap-10">
      <div className="relative h-60 w-60 shrink-0">
        <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" role="img" aria-label="Distribución de votos">
          <circle cx="100" cy="100" r={radio} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={grosor} />
          {segmentos.map(({ c, largo, desfase }) => {
            const activo = d.resaltado === c.id
            return (
              <circle
                key={c.id}
                cx="100"
                cy="100"
                r={radio}
                fill="none"
                stroke={d.colores.get(c.id)}
                strokeWidth={activo ? grosor + 6 : grosor}
                strokeDasharray={`${Math.max(largo - (d.total > 0 && largo > 2 ? 1.5 : 0), 0)} ${circ}`}
                strokeDashoffset={-desfase}
                opacity={d.resaltado && !activo ? 0.35 : 1}
                style={{ transition: 'stroke-dasharray 1s ease-out, stroke-dashoffset 1s ease-out, stroke-width .25s, opacity .25s' }}
                onMouseEnter={() => d.onResaltar(c.id)}
                onMouseLeave={() => d.onResaltar(null)}
              />
            )
          })}
        </svg>
        {dona && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-4xl font-bold tabular-nums text-white">{Math.round(total).toLocaleString('es-PE')}</span>
            <span className="text-xs text-slate-400">{d.total === 1 ? 'voto' : 'votos'}</span>
          </div>
        )}
      </div>
      <Leyenda d={d} />
    </div>
  )
}

function Leyenda({ d }: { d: DatosGrafico }) {
  return (
    <ul className="w-full max-w-xs space-y-1.5">
      {[...d.lista]
        .sort((a, b) => (d.ranking.get(a.id) ?? 0) - (d.ranking.get(b.id) ?? 0))
        .map((c) => (
          <li
            key={c.id}
            onMouseEnter={() => d.onResaltar(c.id)}
            onMouseLeave={() => d.onResaltar(null)}
            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors ${
              d.resaltado === c.id ? 'bg-white/10' : ''
            }`}
          >
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: d.colores.get(c.id) }} />
            <span className="min-w-0 flex-1 truncate text-slate-200">{c.nombre}</span>
            <span className="tabular-nums text-slate-400">{c.votos}</span>
            <span className="w-14 text-right font-semibold tabular-nums text-white">
              {formatearPorcentaje(d.porcentaje.get(c.id) ?? 0)} %
            </span>
          </li>
        ))}
    </ul>
  )
}

/* ───────────── Página ───────────── */

export default function ResultadosPublicoPage({ onNavigate }: ResultadosPageProps) {
  const [datosIniciales] = useState(() => leerCache<Datos>(CLAVES_CACHE.resultados))
  const [datos, setDatos] = useState<Datos | null>(datosIniciales)
  const [cargando, setCargando] = useState(datosIniciales === null)
  const [actualizando, setActualizando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enVivo, setEnVivo] = useState(false)

  const [grafico, setGrafico] = useState<Grafico>('barras')
  const [resaltado, setResaltado] = useState<string | null>(null)
  const [destello, setDestello] = useState<Record<string, number>>({})
  const [deltas, setDeltas] = useState<Record<string, number>>({})
  const [eventos, setEventos] = useState<Evento[]>([])
  const [votosSesion, setVotosSesion] = useState(0)
  const [preguntaAbierta, setPreguntaAbierta] = useState<number | null>(0)

  const datosRef = useRef<Datos | null>(datosIniciales)

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) {
      setCargando(true)
      setActualizando(true)
    }
    setError(null)

    const [resultados, configuracion, votantes] = await Promise.all([
      supabase.from('resultados').select('id, nombre, votos, foto_url'),
      supabase.from('configuracion').select('titulo, centro, eleccion_abierta').eq('id', 1).maybeSingle(),
      // Ajusta el nombre de la tabla de votantes habilitados. Si no existe, la participación se oculta.
      supabase.from('votantes').select('id', { count: 'exact', head: true })
    ])

    if (resultados.error) {
      setError(mensajeDeError(resultados.error, 'No se pudieron cargar los resultados.'))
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

    const totalVotos = filas.reduce((suma, fila) => suma + fila.votos, 0)
    const totalVotantes = votantes.error ? 0 : votantes.count ?? 0
    const participacion = totalVotantes > 0 ? Math.min((totalVotos / totalVotantes) * 100, 100) : 0

    // Detectar quién recibió votos nuevos para animarlo
    const previo = datosRef.current
    if (previo) {
      const ahora = Date.now()
      const nuevosDestellos: Record<string, number> = {}
      const nuevosDeltas: Record<string, number> = {}
      const nuevosEventos: Evento[] = []
      let ganados = 0

      filas.forEach((fila, i) => {
        const antes = previo.resultados.find((r) => r.id === fila.id)?.votos ?? fila.votos
        const delta = fila.votos - antes
        if (delta > 0) {
          nuevosDestellos[fila.id] = ahora
          nuevosDeltas[fila.id] = delta
          ganados += delta
          nuevosEventos.push({
            clave: `${fila.id}-${ahora}`,
            nombre: fila.nombre,
            delta,
            hora: ahora,
            color: PALETA[i % PALETA.length]
          })
        }
      })

      if (ganados > 0) {
        setDestello((a) => ({ ...a, ...nuevosDestellos }))
        setDeltas((a) => ({ ...a, ...nuevosDeltas }))
        setEventos((a) => [...nuevosEventos, ...a].slice(0, 6))
        setVotosSesion((a) => a + ganados)
        window.setTimeout(() => {
          setDestello((a) => {
            const copia = { ...a }
            Object.keys(nuevosDestellos).forEach((id) => {
              if (copia[id] === nuevosDestellos[id]) delete copia[id]
            })
            return copia
          })
        }, DURACION_DESTELLO_MS)
      }
    }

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

    datosRef.current = nuevo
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

  // Sondeo de respaldo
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

  const resultados = datos?.resultados ?? []
  const totalVotos = datos?.totalVotos ?? 0
  const hayResultados = resultados.length > 0
  const ordenados = [...resultados].sort((a, b) => b.votos - a.votos)
  const lista = [...resultados].sort((a, b) => a.id.localeCompare(b.id)) // orden estable para colores

  const lider = hayResultados ? ordenados[0] ?? null : null
  const segundo = ordenados[1] ?? null
  const empatado = hayResultados && ordenados.length > 1 && ordenados[0].votos === ordenados[1].votos && ordenados[0].votos > 0
  const sinGanadorReal = hayResultados && lider !== null && lider.votos === 0
  const ventaja = lider && segundo ? lider.votos - segundo.votos : lider?.votos ?? 0
  const hayParticipacion = (datos?.totalVotantes ?? 0) > 0

  const colores = new Map(lista.map((c, i) => [c.id, PALETA[i % PALETA.length]]))
  const ranking = new Map(ordenados.map((c, i) => [c.id, i]))
  const porcentaje = new Map(resultados.map((c) => [c.id, totalVotos > 0 ? (c.votos / totalVotos) * 100 : 0]))

  const datosGrafico: DatosGrafico = {
    lista,
    ranking,
    colores,
    porcentaje,
    total: totalVotos,
    destello,
    resaltado,
    onResaltar: setResaltado
  }

  const podio = ordenados.slice(0, 3)
  // Orden visual del podio: 2º, 1º, 3º
  const podioVisual = podio.length === 3 ? [podio[1], podio[0], podio[2]] : podio
  const alturasPodio: Record<number, string> = { 0: 'h-32', 1: 'h-24', 2: 'h-16' }

  const participacionAnimada = datos?.participacion ?? 0

  return (
    <RevealSection className="space-y-6">
      <style>{`
        @keyframes rv-flotar { 0%{opacity:0;transform:translateY(8px) scale(.8)} 20%{opacity:1;transform:translateY(0) scale(1.15)} 100%{opacity:0;transform:translateY(-30px) scale(1)} }
        @keyframes rv-brillo { 0%{box-shadow:0 0 0 0 rgba(52,211,153,.55)} 100%{box-shadow:0 0 0 16px rgba(52,211,153,0)} }
        @keyframes rv-entrar { from{opacity:0;transform:translateX(-14px)} to{opacity:1;transform:none} }
        @keyframes rv-subir { from{transform:scaleY(0)} to{transform:scaleY(1)} }
        .rv-flotar{animation:rv-flotar 1.8s ease-out forwards}
        .rv-brillo{animation:rv-brillo 1.4s ease-out}
        .rv-entrar{animation:rv-entrar .45s ease-out}
        .rv-subir{transform-origin:bottom;animation:rv-subir .9s cubic-bezier(.2,.8,.2,1) both}
        @media (prefers-reduced-motion: reduce){
          .rv-flotar,.rv-brillo,.rv-entrar,.rv-subir{animation:none}
        }
      `}</style>

      {/* Estado */}
      <section>
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                {enVivo && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                )}
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${enVivo ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              </span>
              {enVivo ? 'En vivo' : `Se actualiza cada ${INTERVALO_SONDEO_MS / 1000} s`}
            </span>
            {datos && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  datos.eleccionAbierta ? 'bg-emerald-400/15 text-emerald-300' : 'bg-slate-500/20 text-slate-300'
                }`}
              >
                Elección {datos.eleccionAbierta ? 'abierta' : 'cerrada'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            {actualizando && <span>Actualizando…</span>}
            {datos && (
              <span>
                Última actualización: {new Date(datos.actualizadoEn).toLocaleTimeString('es-PE')}
              </span>
            )}
          </div>
        </div>
      </section>

      {(datos?.titulo || datos?.centro) && (
        <header>
          {datos.titulo && <h2 className="text-2xl font-bold text-white">{datos.titulo}</h2>}
          {datos.centro && <p className="text-sm text-slate-400">{datos.centro}</p>}
        </header>
      )}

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
        <div className="space-y-3 pt-4" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-white/5" />
          ))}
          <p className="text-center text-sm text-slate-400">Cargando resultados…</p>
        </div>
      ) : !hayResultados ? (
        <div className="pt-8 text-center">
          <h3 className="text-xl font-medium text-slate-300">Aún no hay resultados</h3>
          <p className="text-slate-500">Registra candidatos para empezar a ver los votos.</p>
          {onNavigate && (
            <button
              className="mt-3 rounded bg-slate-800 px-4 py-2 text-sm text-slate-300 hover:bg-slate-700"
              onClick={() => onNavigate('candidatos')}
            >
              Registrar candidatos
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Ganador / líder */}
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/3 p-6">
            <div
              className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-20 blur-3xl transition-colors duration-1000"
              style={{ backgroundColor: lider ? colores.get(lider.id) : '#fbbf24' }}
            />
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
              {lider && !empatado && !sinGanadorReal && <Avatar c={lider} color={colores.get(lider.id) ?? '#fbbf24'} tam={72} />}
              <div className="min-w-0 flex-1">
                {sinGanadorReal ? (
                  <>
                    <p className="text-xl font-bold text-white">Todavía no hay votos</p>
                    <p className="text-sm text-slate-400">Los resultados aparecerán cuando se emita el primer voto.</p>
                  </>
                ) : empatado ? (
                  <>
                    <p className="text-xl font-bold text-white">Empate en el primer lugar</p>
                    <p className="text-sm text-slate-400">
                      {ordenados
                        .filter((c) => c.votos === ordenados[0].votos)
                        .map((c) => c.nombre)
                        .join(' y ')}{' '}
                      tienen {ordenados[0].votos} {ordenados[0].votos === 1 ? 'voto' : 'votos'} cada uno.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-slate-400">{datos?.eleccionAbierta ? 'Va ganando' : 'Ganador'}</p>
                    <p className="truncate text-2xl font-bold text-white">{lider?.nombre}</p>
                    <p className="text-sm text-slate-300">
                      <Numero valor={lider?.votos ?? 0} /> {lider?.votos === 1 ? 'voto' : 'votos'} ·{' '}
                      <Numero valor={lider ? porcentaje.get(lider.id) ?? 0 : 0} decimales={1} sufijo=" %" />
                      {segundo && ` · ${ventaja} ${ventaja === 1 ? 'voto' : 'votos'} de ventaja`}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Indicadores */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { etiqueta: 'Votos emitidos', valor: <Numero valor={totalVotos} /> },
              { etiqueta: 'Candidatos', valor: <Numero valor={resultados.length} /> },
              {
                etiqueta: 'Participación',
                valor: hayParticipacion ? <Numero valor={participacionAnimada} decimales={1} sufijo=" %" /> : '—'
              },
              { etiqueta: 'Votos desde que abriste la página', valor: <Numero valor={votosSesion} /> }
            ].map((k) => (
              <div key={k.etiqueta} className="rounded-xl border border-white/10 bg-white/3 p-4">
                <p className="text-2xl font-bold tabular-nums text-white">{k.valor}</p>
                <p className="mt-1 text-xs text-slate-400">{k.etiqueta}</p>
              </div>
            ))}
          </div>

          {hayParticipacion && (
            <div>
              <div className="mb-1.5 flex justify-between text-xs text-slate-400">
                <span>
                  {totalVotos} de {datos?.totalVotantes} votantes ya votaron
                </span>
                <span>Faltan {Math.max((datos?.totalVotantes ?? 0) - totalVotos, 0)}</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-white/8">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-[width] duration-1000 ease-out"
                  style={{ width: `${participacionAnimada}%` }}
                />
              </div>
            </div>
          )}

          {/* Podio */}
          {podio.length >= 2 && totalVotos > 0 && (
            <section>
              <h3 className="mb-4 text-lg font-semibold text-slate-100">Podio</h3>
              <div className="flex items-end justify-center gap-3">
                {podioVisual.map((c) => {
                  const pos = ranking.get(c.id) ?? 0
                  const color = colores.get(c.id) ?? '#fff'
                  return (
                    <div key={c.id} className="relative flex w-28 flex-col items-center sm:w-36">
                      <Destello marca={destello[c.id]} delta={deltas[c.id]} />
                      <Avatar c={c} color={color} tam={pos === 0 ? 64 : 52} />
                      <p className="mt-2 w-full truncate text-center text-sm font-medium text-slate-100" title={c.nombre}>
                        {c.nombre}
                      </p>
                      <p className="mb-2 text-xs tabular-nums text-slate-400">
                        <Numero valor={c.votos} /> {c.votos === 1 ? 'voto' : 'votos'}
                      </p>
                      <div
                        className={`rv-subir flex w-full items-start justify-center rounded-t-xl pt-2 text-2xl font-bold text-slate-900 transition-[height] duration-1000 ${alturasPodio[pos] ?? 'h-12'}`}
                        style={{ backgroundColor: color }}
                      >
                        {pos + 1}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Gráficos */}
          <section>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-lg font-semibold text-slate-100">Distribución de votos</h3>
              <div role="tablist" aria-label="Tipo de gráfico" className="inline-flex rounded-xl border border-white/10 bg-white/3 p-1">
                {GRAFICOS.map((g) => (
                  <button
                    key={g.id}
                    role="tab"
                    aria-selected={grafico === g.id}
                    onClick={() => setGrafico(g.id)}
                    className={`rounded-lg px-3 py-1.5 text-sm transition ${
                      grafico === g.id ? 'bg-white/12 font-medium text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {g.etiqueta}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/3 p-4 sm:p-6">
              {grafico === 'barras' && <BarrasHorizontales d={datosGrafico} deltas={deltas} />}
              {grafico === 'columnas' && (
                <>
                  <Columnas d={datosGrafico} deltas={deltas} />
                  <div className="mt-4 flex justify-center">
                    <Leyenda d={datosGrafico} />
                  </div>
                </>
              )}
              {grafico === 'pastel' && <Circular d={datosGrafico} dona={false} />}
              {grafico === 'dona' && <Circular d={datosGrafico} dona />}
            </div>
          </section>

          {/* Actividad reciente */}
          <section>
            <h3 className="mb-3 text-lg font-semibold text-slate-100">Votos recientes</h3>
            {eventos.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-sm text-slate-500">
                Cuando alguien vote, aparecerá aquí al instante.
              </p>
            ) : (
              <ul className="space-y-2">
                {eventos.map((e) => (
                  <li
                    key={e.clave}
                    className="rv-entrar flex items-center gap-3 rounded-xl border border-white/8 bg-white/3 px-4 py-2.5 text-sm"
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: e.color }} />
                    <span className="flex-1 text-slate-200">
                      {e.delta === 1 ? 'Nuevo voto para' : `${e.delta} votos nuevos para`}{' '}
                      <span className="font-semibold text-white">{e.nombre}</span>
                    </span>
                    <span className="text-xs text-slate-500">{new Date(e.hora).toLocaleTimeString('es-PE')}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Preguntas frecuentes */}
          <section>
            <h3 className="mb-3 text-lg font-semibold text-slate-100">Preguntas frecuentes</h3>
            <div className="divide-y divide-white/8 overflow-hidden rounded-2xl border border-white/10 bg-white/3">
              {PREGUNTAS.map((item, i) => {
                const abierta = preguntaAbierta === i
                return (
                  <div key={item.p}>
                    <button
                      type="button"
                      aria-expanded={abierta}
                      onClick={() => setPreguntaAbierta(abierta ? null : i)}
                      className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left text-sm font-medium text-slate-100 transition hover:bg-white/4"
                    >
                      {item.p}
                      <span className={`text-slate-400 transition-transform duration-300 ${abierta ? 'rotate-180' : ''}`} aria-hidden="true">
                        ▾
                      </span>
                    </button>
                    <div className={`grid transition-[grid-template-rows] duration-300 ${abierta ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                      <div className="overflow-hidden">
                        <p className="px-4 pb-4 text-sm leading-relaxed text-slate-400">{item.r}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Pie */}
          <div className="border-t border-white/10 pt-4 text-sm text-slate-400">
            Total: {totalVotos.toLocaleString('es-PE')} {totalVotos === 1 ? 'voto' : 'votos'}
          </div>
        </div>
      )}
    </RevealSection>
  )
}

// Exportar types
export type { Datos, Resultado, ResultadosPageProps }