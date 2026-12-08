import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { CLAVES_CACHE, guardarCache, leerCache } from '../../lib/panelCache'
import { esVotoBlanco } from '../../lib/votoBlanco'
import { ConfettiCelebracion } from '../../components/ui/ConfettiCelebracion'

/* ───────────── Tipos ───────────── */

type ModoPantalla = 'en_vivo' | 'final'

type ModoIncognito = 'oculto' | 'revelado'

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
  mostrarPodio: boolean
  mostrarCarrera: boolean
  mostrarParticipacion: boolean
  mostrarBlanco: boolean
  mostrarConfeti: boolean
  mensaje: string
  modo: ModoPantalla
  modoIncognito: ModoIncognito
  pinRevelacion?: string
}

type ResultadosPageProps = {
  onNavigate?: (vista: string) => void
}

type ResultadosPublicosRpc = {
  resultados?: unknown
  total_votos?: unknown
  total_votantes?: unknown
  titulo?: unknown
  centro?: unknown
  logo_url?: unknown
  eleccion_abierta?: unknown
  mostrar_podio?: unknown
  mostrar_carrera?: unknown
  mostrar_participacion?: unknown
  mostrar_blanco?: unknown
  mostrar_confeti?: unknown
  mensaje?: unknown
  modo?: unknown
}

type EstiloPodio = {
  anillo: string
  barra: string
  altura: string
  medalla: string
  texto: string
}

/* ───────────── Constantes ───────────── */

const INTERVALO_SONDEO_MS = 12000
const ESPERA_REALTIME_MS = 1200
const PALETA = ['#fbbf24', '#34d399', '#38bdf8', '#fb7185', '#a78bfa', '#2dd4bf', '#fb923c', '#a3e635']
const CONF_COLORES = ['#fbbf24', '#f8fafc', '#38bdf8', '#34d399', '#f472b6']

/* ───────────── Configuración del modo incógnito ───────────── */
const PIN_REVELACION = '1234'
const TIEMPO_CARRUSEL_MS = 12000

const MEDALLAS = [
  'border-gold-300/60 bg-gold-400/15 text-gold-200',
  'border-slate-300/40 bg-slate-300/10 text-slate-200',
  'border-orange-300/40 bg-orange-400/10 text-orange-200'
]

const ESTILOS_PODIO: Record<number, EstiloPodio> = {
  1: {
    anillo: 'ring-gold-300/80',
    barra: 'from-gold-200 via-gold-400 to-gold-600',
    altura: 'h-40 sm:h-56',
    medalla: 'bg-gold-400 text-navy-950 ring-navy-950',
    texto: 'text-gold-200'
  },
  2: {
    anillo: 'ring-slate-300/70',
    barra: 'from-slate-200 via-slate-300 to-slate-500',
    altura: 'h-32 sm:h-44',
    medalla: 'bg-slate-300 text-navy-950 ring-navy-950',
    texto: 'text-slate-100'
  },
  3: {
    anillo: 'ring-amber-500/70',
    barra: 'from-amber-400 via-amber-500 to-amber-700',
    altura: 'h-24 sm:h-32',
    medalla: 'bg-amber-600 text-white ring-navy-950',
    texto: 'text-amber-200'
  }
}

/* ───────────── Utilidades ───────────── */

function esRegistro(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numero(valor: unknown): number {
  const n = Number(valor)
  return Number.isFinite(n) ? n : 0
}

function parsearResultados(value: unknown): Resultado[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((fila) => {
    if (!esRegistro(fila) || typeof fila.id !== 'string' || typeof fila.nombre !== 'string') return []
    return [{
      id: fila.id,
      nombre: fila.nombre,
      votos: numero(fila.votos),
      foto_url: typeof fila.foto_url === 'string' ? fila.foto_url : null
    }]
  })
}

function normalizarDatos(value: unknown): Datos | null {
  if (!esRegistro(value)) return null
  const resultados = parsearResultados(value.resultados)
  const totalVotos = numero(value.totalVotos) || resultados.reduce((suma, fila) => suma + fila.votos, 0)
  const totalVotantes = numero(value.totalVotantes)
  const participacion = totalVotantes > 0 ? Math.min((totalVotos / totalVotantes) * 100, 100) : 0

  return {
    resultados,
    totalVotos,
    totalVotantes,
    totalVotaron: numero(value.totalVotaron) || totalVotos,
    participacion,
    titulo: typeof value.titulo === 'string' ? value.titulo : '',
    centro: typeof value.centro === 'string' ? value.centro : '',
    logoUrl: typeof value.logoUrl === 'string' ? value.logoUrl : null,
    eleccionAbierta: value.eleccionAbierta === true,
    actualizadoEn: numero(value.actualizadoEn) || Date.now(),
    mostrarPodio: value.mostrarPodio !== false,
    mostrarCarrera: value.mostrarCarrera !== false,
    mostrarParticipacion: value.mostrarParticipacion !== false,
    mostrarBlanco: value.mostrarBlanco !== false,
    mostrarConfeti: value.mostrarConfeti !== false,
    mensaje: typeof value.mensaje === 'string' ? value.mensaje : '',
    modo: value.modo === 'final' ? 'final' : 'en_vivo',
    modoIncognito: 'oculto'
  }
}

function datosDesdeRpc(fila: ResultadosPublicosRpc): Datos {
  const resultados = parsearResultados(fila.resultados)
  const totalVotos = numero(fila.total_votos) || resultados.reduce((suma, c) => suma + c.votos, 0)
  const totalVotantes = numero(fila.total_votantes)
  const participacion = totalVotantes > 0 ? Math.min((totalVotos / totalVotantes) * 100, 100) : 0

  return {
    resultados,
    totalVotos,
    totalVotantes,
    totalVotaron: totalVotos,
    participacion,
    titulo: typeof fila.titulo === 'string' ? fila.titulo : '',
    centro: typeof fila.centro === 'string' ? fila.centro : '',
    logoUrl: typeof fila.logo_url === 'string' ? fila.logo_url : null,
    eleccionAbierta: fila.eleccion_abierta === true,
    actualizadoEn: Date.now(),
    mostrarPodio: fila.mostrar_podio !== false,
    mostrarCarrera: fila.mostrar_carrera !== false,
    mostrarParticipacion: fila.mostrar_participacion !== false,
    mostrarBlanco: fila.mostrar_blanco !== false,
    mostrarConfeti: fila.mostrar_confeti !== false,
    mensaje: typeof fila.mensaje === 'string' ? fila.mensaje : '',
    modo: fila.modo === 'final' ? 'final' : 'en_vivo',
    modoIncognito: 'oculto'
  }
}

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
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? '')
    .join('')
}

function Avatar({
  nombre,
  fotoUrl,
  color,
  tam = 48,
  className = ''
}: {
  nombre: string
  fotoUrl: string | null
  color: string
  tam?: number
  className?: string
}) {
  return fotoUrl ? (
    <img
      src={fotoUrl}
      alt={nombre}
      referrerPolicy="no-referrer"
      style={{ width: tam, height: tam, borderColor: color }}
      className={`shrink-0 rounded-full border-2 object-cover ${className}`}
    />
  ) : (
    <div
      aria-hidden="true"
      style={{ width: tam, height: tam, borderColor: color, color }}
      className={`flex shrink-0 items-center justify-center rounded-full border-2 bg-white/5 font-bold ${className}`}
    >
      {iniciales(nombre) || '?'}
    </div>
  )
}

function Corona({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M2 19.5h20M3 8l4.5 4L12 5l4.5 7L21 8l-1 9.5H4L3 8Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Destello({ visible, delta }: { visible: boolean; delta?: number }) {
  if (!visible) return null
  return (
    <span className="pointer-events-none absolute -top-2 right-3 z-10 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300 shadow-[0_6px_18px_-8px_rgba(16,185,129,0.8)]">
      +{delta ?? 1}
    </span>
  )
}

/* ───────────── Fondo ───────────── */

function FondoAurora() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-navy-950">
      <div className="absolute -left-[20%] top-[-25%] h-[62rem] w-[62rem] rounded-full bg-[radial-gradient(circle,rgba(37,99,235,0.38),rgba(37,99,235,0.08)_45%,transparent_70%)] blur-3xl animate-[aurora-a_20s_ease-in-out_infinite]" />
      <div className="absolute -right-[18%] top-[8%] h-[52rem] w-[52rem] rounded-full bg-[radial-gradient(circle,rgba(201,162,39,0.28),rgba(201,162,39,0.06)_45%,transparent_70%)] blur-3xl animate-[aurora-b_24s_ease-in-out_infinite]" />
      <div className="absolute bottom-[-30%] left-[18%] h-[46rem] w-[46rem] rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.2),transparent_68%)] blur-3xl animate-[aurora-c_28s_ease-in-out_infinite]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,rgba(2,5,12,0.72)_100%)]" />
      <div
        className="absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.22) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage: 'radial-gradient(ellipse at center, black 0%, transparent 72%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 0%, transparent 72%)'
        }}
      />
    </div>
  )
}

/* ───────────── Encabezado ───────────── */

function Cabecera({
  titulo,
  centro,
  logoUrl,
  eleccionAbierta,
  modo,
  enVivo,
  pantallaCompleta,
  onPantallaCompleta
}: {
  titulo: string
  centro: string
  logoUrl: string | null
  eleccionAbierta: boolean
  modo: ModoPantalla
  enVivo: boolean
  pantallaCompleta: boolean
  onPantallaCompleta: () => void
}) {
  return (
    <header className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.035] px-5 py-5 shadow-[0_30px_100px_-55px_rgba(0,0,0,0.95)] backdrop-blur-2xl sm:px-7 sm:py-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_8%_0%,rgba(251,191,36,0.16),transparent_45%),radial-gradient(ellipse_at_92%_100%,rgba(56,189,248,0.15),transparent_45%)]"
      />
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-gold-300/25 bg-navy-900/80 shadow-[0_12px_35px_-18px_rgba(236,214,143,0.7)] sm:h-20 sm:w-20">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`Logo de ${centro || 'la institución educativa'}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain p-2"
              />
            ) : (
              <Corona className="h-9 w-9 text-gold-300 sm:h-11 sm:w-11" />
            )}
          </div>

          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.38em] text-gold-300/80">
              Resultados oficiales
            </p>
            <h1 className="mt-1 break-words font-display text-2xl leading-[1.12] text-white drop-shadow-[0_3px_16px_rgba(0,0,0,0.85)] sm:text-3xl lg:text-4xl">
              {titulo || 'Resultados de la elección'}
            </h1>
            {centro && (
              <p className="mt-1 truncate text-xs font-semibold tracking-wide text-sky-100/80 sm:text-sm">
                {centro}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-3 py-1.5 text-xs font-medium text-slate-300">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              {enVivo && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              )}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${enVivo ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            </span>
            {enVivo ? 'En vivo' : `Cada ${INTERVALO_SONDEO_MS / 1000} s`}
          </span>

          <span
            className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
              eleccionAbierta
                ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
                : 'border-slate-400/20 bg-slate-400/10 text-slate-300'
            }`}
          >
            {modo === 'final'
              ? 'Resultado final'
              : eleccionAbierta
                ? 'Votación abierta'
                : 'Votación cerrada'}
          </span>

          <button
            type="button"
            onClick={onPantallaCompleta}
            title={pantallaCompleta ? 'Salir de pantalla completa' : 'Ver en pantalla completa'}
            aria-label={pantallaCompleta ? 'Salir de pantalla completa' : 'Ver en pantalla completa'}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.045] text-slate-300 transition hover:border-gold-300/30 hover:bg-gold-400/10 hover:text-gold-200"
          >
            {pantallaCompleta ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                <path d="M9 4H4v5M15 20h5v-5M20 9V4h-5M4 15v5h5" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                <path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  )
}

/* ───────────── Título de sección ───────────── */

function TituloSeccion({ eyebrow, titulo, detalle }: { eyebrow: string; titulo: string; detalle?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.34em] text-gold-300/70">{eyebrow}</p>
        <h2 className="mt-1 text-xl font-bold text-white sm:text-2xl">{titulo}</h2>
      </div>
      {detalle && <p className="text-xs text-slate-500">{detalle}</p>}
    </div>
  )
}

/* ───────────── Hero del líder ───────────── */

function HeroLider({
  lider,
  segundo,
  color,
  porcentaje,
  ventaja,
  ganador,
  modo
}: {
  lider: Resultado
  segundo: Resultado | null
  color: string
  porcentaje: number
  ventaja: number
  ganador: boolean
  modo: ModoPantalla
}) {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-gold-300/20 bg-[linear-gradient(135deg,rgba(12,23,42,0.96),rgba(5,10,22,0.9))] p-5 shadow-[0_35px_100px_-50px_rgba(0,0,0,1)] sm:p-7">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl transition-colors duration-1000"
        style={{ backgroundColor: color }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(236,214,143,0.12),transparent_52%)]"
      />

      <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <div className="relative shrink-0">
          {ganador && (
            <Corona className="absolute -top-10 left-1/2 h-10 w-10 -translate-x-1/2 text-gold-300 drop-shadow-[0_0_18px_rgba(236,214,143,0.9)]" />
          )}
          <div className="rounded-full bg-navy-900/90 p-2 ring-2 ring-gold-300/50 shadow-[0_0_50px_-10px_rgba(236,214,143,0.55)]">
            <Avatar nombre={lider.nombre} fotoUrl={lider.foto_url} color={color} tam={112} />
          </div>
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-gold-300/40 bg-gold-400 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.18em] text-navy-950">
            {ganador ? 'Ganador' : modo === 'final' ? 'Primer lugar' : 'Va ganando'}
          </span>
        </div>

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="text-[10px] font-bold uppercase tracking-[0.38em] text-gold-300/80">
            {ganador ? 'Primer lugar de la elección' : 'Liderato en tiempo real'}
          </p>
          <h2 className="mt-2 break-words text-3xl font-black uppercase leading-[1.05] tracking-tight text-white sm:text-4xl lg:text-5xl">
            {lider.nombre}
          </h2>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-start">
            <p className="text-2xl font-black tabular-nums text-gold-300 sm:text-3xl">
              <Numero valor={lider.votos} />
              <span className="ml-1.5 text-xs font-bold uppercase tracking-widest text-gold-200/70">
                {lider.votos === 1 ? 'voto' : 'votos'}
              </span>
            </p>
            <span className="hidden h-5 w-px bg-white/15 sm:block" />
            <p className="text-lg font-bold tabular-nums text-white">
              <Numero valor={porcentaje} decimales={1} sufijo=" %" />
            </p>
            {segundo && ventaja > 0 && (
              <p className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                +{ventaja} {ventaja === 1 ? 'voto' : 'votos'} de ventaja
              </p>
            )}
          </div>

          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full transition-[width] duration-1000 ease-out"
              style={{
                width: `${Math.max(porcentaje, 4)}%`,
                background: `linear-gradient(90deg, ${color}99, ${color})`
              }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

/* ───────────── Estado sin votos / empate ───────────── */

function HeroVacio({
  soloBlancos,
  totalVotantes,
  totalVotos
}: {
  soloBlancos: boolean
  totalVotantes: number
  totalVotos: number
}) {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.035] p-7 text-center shadow-[0_30px_90px_-55px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:p-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(236,214,143,0.14),transparent_60%)]"
      />
      <div className="relative mx-auto grid h-20 w-20 place-items-center rounded-full border border-gold-300/30 bg-gold-400/10 shadow-[0_0_45px_-12px_rgba(236,214,143,0.65)]">
        <Corona className="h-10 w-10 text-gold-300" />
      </div>
      <p className="relative mt-5 text-[10px] font-bold uppercase tracking-[0.38em] text-gold-300/80">
        {soloBlancos ? 'Voto en blanco' : 'La votación está en marcha'}
      </p>
      <h2 className="relative mt-2 text-2xl font-bold text-white sm:text-3xl">
        {soloBlancos ? 'Aún no hay votos para los candidatos' : 'La carrera empieza con el primer voto'}
      </h2>
      <p className="relative mx-auto mt-2 max-w-xl text-sm text-slate-400">
        {soloBlancos
          ? 'Los votos registrados hasta ahora fueron en blanco. La tabla se actualizará automáticamente.'
          : 'Los resultados aparecerán aquí y se actualizarán solos. No hace falta recargar la página.'}
      </p>
      <p className="relative mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-4 py-1.5 text-xs font-medium text-slate-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        <Numero valor={totalVotos} /> de <Numero valor={totalVotantes} /> estudiantes ya votaron
      </p>
    </section>
  )
}

function HeroEmpate({
  empatados,
  votos,
  modo
}: {
  empatados: Resultado[]
  votos: number
  modo: ModoPantalla
}) {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-gold-300/25 bg-[linear-gradient(135deg,rgba(12,23,42,0.96),rgba(5,10,22,0.9))] p-7 text-center shadow-[0_30px_90px_-50px_rgba(0,0,0,1)] sm:p-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(236,214,143,0.16),transparent_62%)]"
      />
      <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-full border border-gold-300/30 bg-gold-400/10">
        <Corona className="h-8 w-8 text-gold-300" />
      </div>
      <p className="relative mt-4 text-[10px] font-bold uppercase tracking-[0.38em] text-gold-300/80">
        {modo === 'final' ? 'Resultado final' : 'Conteo en vivo'}
      </p>
      <h2 className="relative mt-2 text-2xl font-bold text-white sm:text-3xl">Empate en el primer lugar</h2>
      <div className="relative mt-4 flex flex-wrap items-center justify-center gap-2">
        {empatados.map((c) => (
          <span
            key={c.id}
            className="rounded-full border border-gold-300/20 bg-gold-400/10 px-4 py-2 text-sm font-semibold text-gold-100"
          >
            {c.nombre}
          </span>
        ))}
      </div>
      <p className="relative mt-3 text-sm text-slate-400">
        Tienen <span className="font-bold text-white">{votos}</span> {votos === 1 ? 'voto' : 'votos'} cada uno.
      </p>
    </section>
  )
}

/* ───────────── Podio ───────────── */

function Podio({
  candidatos,
  totalVotos,
  colores
}: {
  candidatos: Resultado[]
  totalVotos: number
  colores: Map<string, string>
}) {
  const top = candidatos.slice(0, 3)
  if (top.length === 0) return null

  const columnas: Array<{ candidato: Resultado; lugar: number }> = []
  if (top[1]) columnas.push({ candidato: top[1], lugar: 2 })
  columnas.push({ candidato: top[0], lugar: 1 })
  if (top[2]) columnas.push({ candidato: top[2], lugar: 3 })

  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.03] p-5 shadow-[0_30px_90px_-55px_rgba(0,0,0,0.95)] backdrop-blur-2xl sm:p-6">
      <TituloSeccion eyebrow="Podio oficial" titulo="Los tres primeros lugares" detalle="Ordenado por votos" />

      <div
        className={`mx-auto grid items-end gap-2 sm:gap-4 ${
          columnas.length === 1 ? 'max-w-xs grid-cols-1' : columnas.length === 2 ? 'max-w-lg grid-cols-2' : 'max-w-3xl grid-cols-3'
        }`}
      >
        {columnas.map(({ candidato, lugar }) => {
          const estilo = ESTILOS_PODIO[lugar]
          const color = colores.get(candidato.id) ?? '#fbbf24'
          const pct = totalVotos > 0 ? (candidato.votos / totalVotos) * 100 : 0
          return (
            <div key={candidato.id} className="flex min-w-0 flex-col items-center">
              {lugar === 1 && (
                <Corona className="mb-1 h-7 w-7 text-gold-300 drop-shadow-[0_0_12px_rgba(236,214,143,0.85)] sm:h-9 sm:w-9" />
              )}
              <div className={`relative rounded-full bg-navy-900/90 p-1 ring-2 ${estilo.anillo} shadow-[0_0_35px_-12px_rgba(255,255,255,0.4)]`}>
                <Avatar
                  nombre={candidato.nombre}
                  fotoUrl={candidato.foto_url}
                  color={color}
                  tam={lugar === 1 ? 96 : 72}
                  className={lugar === 1 ? 'sm:h-28 sm:w-28' : 'sm:h-20 sm:w-20'}
                />
                <span
                  className={`absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ring-2 ${estilo.medalla}`}
                >
                  {lugar}º lugar
                </span>
              </div>

              <p className={`mt-5 line-clamp-2 break-words text-center text-sm font-black uppercase leading-tight tracking-wide sm:text-base ${estilo.texto}`}>
                {candidato.nombre}
              </p>
              <p className="mt-1 text-center text-[11px] font-semibold text-slate-400">
                <span className="text-white"><Numero valor={candidato.votos} /></span> votos ·{' '}
                <span className="tabular-nums"><Numero valor={pct} decimales={1} sufijo="%" /></span>
              </p>

              <div className={`mt-3 flex w-full items-end justify-center rounded-t-2xl bg-linear-to-t pb-2 ${estilo.barra} ${estilo.altura}`}>
                <span className="text-xl font-black tabular-nums text-white drop-shadow sm:text-3xl">
                  <Numero valor={candidato.votos} />
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/* ───────────── Tabla de posiciones ───────────── */

function Ranking({
  candidatos,
  totalVotos,
  colores,
  maxVotos,
  liderId,
  empate,
  destello,
  deltas
}: {
  candidatos: Resultado[]
  totalVotos: number
  colores: Map<string, string>
  maxVotos: number
  liderId: string | null
  empate: boolean
  destello: Record<string, number>
  deltas: Record<string, number>
}) {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.03] p-5 shadow-[0_30px_90px_-55px_rgba(0,0,0,0.95)] backdrop-blur-2xl sm:p-6">
      <TituloSeccion
        eyebrow="Conteo general"
        titulo="Tabla de posiciones"
        detalle={`${candidatos.length} ${candidatos.length === 1 ? 'candidato' : 'candidatos'}`}
      />

      <ol className="grid gap-2.5 lg:grid-cols-2">
        {candidatos.map((candidato, indice) => {
          const color = colores.get(candidato.id) ?? '#fbbf24'
          const pct = totalVotos > 0 ? (candidato.votos / totalVotos) * 100 : 0
          const avance = maxVotos > 0 ? (candidato.votos / maxVotos) * 100 : 0
          const esLider = liderId === candidato.id && !empate

          return (
            <li
              key={candidato.id}
              className={`relative overflow-hidden rounded-2xl border px-3.5 py-3 transition-colors ${
                esLider ? 'border-gold-300/25 bg-gold-400/[0.07]' : 'border-white/[0.07] bg-white/[0.025]'
              }`}
            >
              <Destello visible={Boolean(destello[candidato.id])} delta={deltas[candidato.id]} />

              <div className="flex items-center gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${
                    MEDALLAS[indice] ?? 'border-white/10 bg-white/[0.04] text-slate-400'
                  }`}
                >
                  {indice + 1}
                </span>

                <Avatar nombre={candidato.nombre} fotoUrl={candidato.foto_url} color={color} tam={40} />

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-semibold text-white">{candidato.nombre}</p>
                    <p className="shrink-0 text-xs text-slate-400">
                      <span className="text-base font-bold tabular-nums text-white"><Numero valor={candidato.votos} /></span>{' '}
                      {candidato.votos === 1 ? 'voto' : 'votos'}
                    </p>
                  </div>

                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full transition-[width] duration-1000 ease-out"
                      style={{
                        width: `${candidato.votos > 0 ? Math.max(avance, 4) : 0}%`,
                        background: `linear-gradient(90deg, ${color}99, ${color})`
                      }}
                    />
                  </div>
                </div>

                <span className="w-12 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-300">
                  <Numero valor={pct} decimales={1} sufijo="%" />
                </span>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/* ───────────── Participación ───────────── */

function Participacion({
  participacion,
  totalVotos,
  totalVotantes,
  faltan,
  todosVotaron
}: {
  participacion: number
  totalVotos: number
  totalVotantes: number
  faltan: number
  todosVotaron: boolean
}) {
  const radio = 52
  const circunferencia = 2 * Math.PI * radio
  const avance = Math.max(0, Math.min(participacion, 100))
  const disponible = totalVotantes > 0

  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.035] p-5 shadow-[0_30px_90px_-55px_rgba(0,0,0,0.9)] backdrop-blur-2xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(52,211,153,0.18),transparent_68%)] blur-2xl"
      />
      <p className="text-[10px] font-bold uppercase tracking-[0.34em] text-emerald-300/70">Participación</p>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative grid h-32 w-32 shrink-0 place-items-center">
          <svg viewBox="0 0 128 128" className="absolute inset-0 h-full w-full -rotate-90">
            <circle cx="64" cy="64" r={radio} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
            <circle
              cx="64"
              cy="64"
              r={radio}
              fill="none"
              stroke="url(#anillo-participacion)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circunferencia}
              strokeDashoffset={circunferencia - (avance / 100) * circunferencia}
              className="transition-[stroke-dashoffset] duration-1000 ease-out"
            />
            <defs>
              <linearGradient id="anillo-participacion" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#34d399" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
            </defs>
          </svg>
          <div className="relative text-center">
            <p className="text-3xl font-black tabular-nums text-white">
              <Numero valor={participacion} decimales={1} sufijo="%" />
            </p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">asistencia</p>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <p className="text-2xl font-black tabular-nums text-white"><Numero valor={totalVotos} /></p>
            <p className="text-xs text-slate-400">
              de <span className="font-semibold text-slate-200">{totalVotantes.toLocaleString('es-PE')}</span> estudiantes
            </p>
          </div>
          {disponible && (
            <p className={`text-xs font-medium ${todosVotaron ? 'text-emerald-300' : 'text-slate-400'}`}>
              {todosVotaron
                ? 'Votación completada: ya votaron todos.'
                : `Faltan ${faltan.toLocaleString('es-PE')} por votar.`}
            </p>
          )}
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-linear-to-r from-emerald-400 to-gold-300 transition-[width] duration-1000 ease-out"
              style={{ width: `${avance}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

/* ───────────── Voto en blanco ───────────── */

function VotoBlanco({ votos, totalVotos }: { votos: number; totalVotos: number }) {
  const pct = totalVotos > 0 ? (votos / totalVotos) * 100 : 0
  return (
    <section className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-5 backdrop-blur-2xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.34em] text-slate-500">Voto en blanco</p>
          <p className="mt-1 text-2xl font-black tabular-nums text-slate-100"><Numero valor={votos} /></p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-sm font-bold tabular-nums text-slate-300">
          <Numero valor={pct} decimales={1} sufijo="%" />
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-500">No elige a ningún candidato.</p>
    </section>
  )
}

/* ───────────── Mensaje del panel ───────────── */

function MensajePublico({ mensaje }: { mensaje: string }) {
  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-gold-300/20 bg-gold-400/[0.07] px-5 py-4 backdrop-blur-2xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_0%_0%,rgba(236,214,143,0.16),transparent_55%)]"
      />
      <p className="relative text-center text-sm font-medium leading-relaxed text-gold-100 sm:text-base">
        {mensaje}
      </p>
    </div>
  )
}

/* ───────────── Pie ───────────── */

function Pie({
  titulo,
  centro,
  logoUrl,
  actualizadoEn,
  actualizando
}: {
  titulo: string
  centro: string
  logoUrl: string | null
  actualizadoEn: number
  actualizando: boolean
}) {
  const hora = new Date(actualizadoEn).toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })

  return (
    <footer className="mt-8 border-t border-white/10 py-6">
      <div className="flex flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
        <div className="flex items-center gap-3">
          {logoUrl && (
            <img
              src={logoUrl}
              alt={centro || 'Institución educativa'}
              referrerPolicy="no-referrer"
              className="h-9 w-9 object-contain opacity-90"
            />
          )}
          <div>
            <p className="text-sm font-semibold text-white">{centro || 'Resultados oficiales'}</p>
            <p className="text-[11px] text-slate-500">{titulo || 'Resultados de la elección'}</p>
          </div>
        </div>
        <p className="text-[11px] uppercase tracking-[0.18em] text-slate-600">
          {actualizando ? 'Actualizando resultados…' : `Actualizado a las ${hora} · se actualiza solo`}
        </p>
      </div>
    </footer>
  )
}

/* ───────────── Página ───────────── */

export default function ResultadosPublicoPage(_props: ResultadosPageProps) {
  const [datosIniciales] = useState(() => normalizarDatos(leerCache<unknown>(CLAVES_CACHE.resultados)))
  const [datos, setDatos] = useState<Datos | null>(datosIniciales)
  const [cargando, setCargando] = useState(datosIniciales === null)
  const [actualizando, setActualizando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enVivo, setEnVivo] = useState(false)
  const [destello, setDestello] = useState<Record<string, number>>({})
  const [deltas, setDeltas] = useState<Record<string, number>>({})
  const [pantallaCompleta, setPantallaCompleta] = useState(false)
  const [modoIncognito, setModoIncognito] = useState<ModoIncognito>('oculto')
  const [pinIngresado, setPinIngresado] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [vistaCarrusel, setVistaCarrusel] = useState(1)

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

    let nuevo: Datos

    if (!publico.error && esRegistro(filaPublica)) {
      nuevo = datosDesdeRpc(filaPublica as ResultadosPublicosRpc)
    } else {
      // Respaldo para administradores o bases donde aún no se aplicó la 027.
      const [resultados, configuracion, votantes] = await Promise.all([
        supabase.from('resultados').select('id, nombre, votos, foto_url'),
        supabase.from('configuracion').select('*').eq('id', 1).maybeSingle(),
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

      const filas = ((resultados.data ?? []) as Resultado[]).map((fila) => ({
        id: fila.id,
        nombre: fila.nombre,
        votos: numero(fila.votos),
        foto_url: fila.foto_url ?? null
      }))
      const totalVotos = filas.reduce((suma, fila) => suma + fila.votos, 0)
      const totalVotantes = votantes.error ? 0 : votantes.count ?? 0
      const conf = esRegistro(configuracion.data) ? configuracion.data : {}

      nuevo = {
        resultados: filas.sort((a, b) => b.votos - a.votos || a.nombre.localeCompare(b.nombre)),
        totalVotos,
        totalVotantes,
        totalVotaron: totalVotos,
        participacion: totalVotantes > 0 ? Math.min((totalVotos / totalVotantes) * 100, 100) : 0,
        titulo: typeof conf.titulo === 'string' ? conf.titulo : '',
        centro: typeof conf.centro === 'string' ? conf.centro : '',
        logoUrl: typeof conf.logo_url === 'string' ? conf.logo_url : null,
        eleccionAbierta: conf.eleccion_abierta === true,
        actualizadoEn: Date.now(),
        mostrarPodio: conf.publico_mostrar_podio !== false,
        mostrarCarrera: conf.publico_mostrar_carrera !== false,
        mostrarParticipacion: conf.publico_mostrar_participacion !== false,
        mostrarBlanco: conf.publico_mostrar_blanco !== false,
        mostrarConfeti: conf.publico_mostrar_confeti !== false,
        mensaje: typeof conf.publico_mensaje === 'string' ? conf.publico_mensaje : '',
        modo: conf.publico_modo === 'final' ? 'final' : 'en_vivo',
        modoIncognito: 'oculto'
      }
    }

    // Detectar votos nuevos para animar la carrera.
    const previo = datosRef.current
    const resultadosPrevios = Array.isArray(previo?.resultados) ? previo.resultados : []
    if (previo) {
      const ahora = Date.now()
      const nuevosDestellos: Record<string, number> = {}
      const nuevosDeltas: Record<string, number> = {}

      nuevo.resultados.forEach((fila) => {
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

  // Pantalla completa para proyectar los resultados.
  useEffect(() => {
    const alCambiar = () => setPantallaCompleta(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', alCambiar)
    return () => document.removeEventListener('fullscreenchange', alCambiar)
  }, [])

  const alternarPantallaCompleta = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      void document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  // PIN para activar el Modo Revelación (solo visible cuando la votación terminó).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        if (e.key === 'Enter') {
          if (pinInput === PIN_REVELACION) {
            setPinIngresado(true)
            setModoIncognito('revelado')
            setPinInput('')
          }
        } else {
          setPinInput(prev => prev + e.key)
        }
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [pinInput, pinIngresado])

  // Carrusel automático de vistas cada TIEMPO_CARRUSEL_MS ms.
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setVistaCarrusel((v) => (v === 3 ? 1 : v + 1))
    }, TIEMPO_CARRUSEL_MS)

    const alVolver = () => {
      if (document.visibilityState === 'visible') {
        setVistaCarrusel(1)
      }
    }
    document.addEventListener('visibilitychange', alVolver)

    return () => {
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [vistaCarrusel])

  // Handler para teclado físico - solo Enter, onChange maneja la escritura
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        if (pinInput === PIN_REVELACION) {
          setPinIngresado(true)
          setModoIncognito('revelado')
          setPinInput('')
        }
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [pinInput, pinIngresado])

  const resultados = Array.isArray(datos?.resultados) ? datos.resultados : []
  const totalVotos = datos?.totalVotos ?? 0
  const totalVotantes = datos?.totalVotantes ?? 0
  const participacion = datos?.participacion ?? 0
  const faltan = Math.max(totalVotantes - totalVotos, 0)

  const ordenados = [...resultados].sort((a, b) => b.votos - a.votos || a.nombre.localeCompare(b.nombre))

  // Aplicar modo incógnito: ocultar nombres y votos reales
  const resultadosMostrar = modoIncognito === 'oculto'
    ? ordenados.map((c, i) => ({
        id: c.id,
        nombre: `Puesto #${i + 1}`,
        votos: 0,
        foto_url: null
      }))
    : ordenados

  const reales = resultadosMostrar.filter((c) => !esVotoBlanco(c.id, c.nombre))
  const blanco = resultadosMostrar.find((c) => esVotoBlanco(c.id, c.nombre)) ?? null

  const lider = reales.find((c) => c.votos > 0) ?? null
  const segundo = lider ? reales.find((c) => c.id !== lider.id && c.votos > 0) ?? null : null
  const empatados = reales[0] && reales[0].votos > 0
    ? reales.filter((c) => c.votos === reales[0].votos)
    : []
  const empate = empatados.length > 1
  const sinVotosReales = reales.every((c) => c.votos === 0)
  const soloBlancos = totalVotos > 0 && sinVotosReales
  const todosVotaron = totalVotantes > 0 && totalVotos >= totalVotantes
  const modo: ModoPantalla = datos?.modo ?? 'en_vivo'
  const ganador = Boolean(lider) && !empate && (modo === 'final' || todosVotaron)

  const colores = new Map(
    [...resultados]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c, i) => [c.id, PALETA[i % PALETA.length]])
  )
  const colorLider = lider ? colores.get(lider.id) ?? '#fbbf24' : '#fbbf24'
  const porcentajeLider = lider && totalVotos > 0 ? (lider.votos / totalVotos) * 100 : 0
  const ventaja = lider && segundo ? lider.votos - segundo.votos : lider?.votos ?? 0
  const maxVotos = Math.max(...reales.map((c) => c.votos), 1)

  const mostrarPodio = datos?.mostrarPodio !== false && !sinVotosReales
  const mostrarCarrera = datos?.mostrarCarrera !== false
  const mostrarParticipacion = datos?.mostrarParticipacion !== false
  const mostrarBlanco = datos?.mostrarBlanco !== false
  const confetiActivo = datos?.mostrarConfeti !== false && Boolean(lider) && !empate && (modo === 'final' || todosVotaron)

  return (
    <div className="relative min-h-screen overflow-hidden bg-navy-950 text-slate-100">
      <FondoAurora />

      <ConfettiCelebracion
        activo={confetiActivo}
        clave={lider?.id ?? 'sin-ganador'}
        colores={lider ? [colorLider, ...CONF_COLORES] : CONF_COLORES}
      />

      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-5 sm:px-6 sm:py-8">
        <Cabecera
          titulo={datos?.titulo ?? ''}
          centro={datos?.centro ?? ''}
          logoUrl={datos?.logoUrl ?? null}
          eleccionAbierta={datos?.eleccionAbierta ?? false}
          modo={modo}
          enVivo={enVivo}
          pantallaCompleta={pantallaCompleta}
          onPantallaCompleta={alternarPantallaCompleta}
        />

        {datos?.mensaje && (
          <div className="mt-4">
            <MensajePublico mensaje={datos.mensaje} />
          </div>
        )}

        {error && (
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between">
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

        {modoIncognito === 'oculto' && !pinIngresado && (
          <div className="mt-5 rounded-2xl border border-gold-400/30 bg-gold-400/10 px-5 py-4 text-center backdrop-blur-md">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold-300/80">Modo incógnito</p>
            <p className="mt-2 text-sm text-white">Los nombres y fotos de los candidatos están ocultos para pantalla proyectada.</p>
            <p className="mt-3 text-right">
              <span className="font-medium text-gold-200">PIN: </span>
              <input
                id="pin-input"
                type="password"
                maxLength={4}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value)
                }}
                className="mt-1 rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.04] w-24"
                aria-label="Ingrese el PIN de revelación"
              />
              <button
                id="btn-revelar"
                type="button"
                onClick={() => {
                  if (pinInput === PIN_REVELACION) {
                    setPinIngresado(true)
                    setModoIncognito('revelado')
                    setPinInput('')
                  }
                }}
                disabled={pinInput.length < 4}
                className="mt-1 rounded-xl border border-gold-400/30 bg-gold-400/10 px-3 py-2 text-xs font-medium text-gold-200 transition hover:bg-gold-400/20"
              >
                Revelar
              </button>
            </p>
          </div>
        )}

        <div className="mt-5 flex-1">
          {cargando && !datos ? (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]" aria-busy="true">
              <div className="space-y-5">
                <div className="h-64 animate-pulse rounded-[2rem] border border-white/10 bg-white/[0.035]" />
                <div className="h-80 animate-pulse rounded-[2rem] border border-white/10 bg-white/[0.035]" />
              </div>
              <div className="h-64 animate-pulse rounded-[2rem] border border-white/10 bg-white/[0.035]" />
            </div>
          ) : resultados.length === 0 ? (
            <div className="rounded-[2rem] border border-white/10 bg-white/[0.035] p-10 text-center backdrop-blur-2xl">
              <Corona className="mx-auto h-12 w-12 text-gold-300/80" />
              <h2 className="mt-4 text-xl font-semibold text-white">Aún no hay resultados</h2>
              <p className="mt-2 text-sm text-slate-500">
                Los resultados aparecerán cuando se registre el primer voto.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="min-w-0 space-y-5">
                {empate ? (
                  <HeroEmpate empatados={empatados} votos={empatados[0]?.votos ?? 0} modo={modo} />
                ) : sinVotosReales ? (
                  <HeroVacio soloBlancos={soloBlancos} totalVotantes={totalVotantes} totalVotos={totalVotos} />
                ) : lider ? (
                  <HeroLider
                    lider={lider}
                    segundo={segundo}
                    color={colorLider}
                    porcentaje={porcentajeLider}
                    ventaja={ventaja}
                    ganador={ganador}
                    modo={modo}
                  />
                ) : null}

                {mostrarPodio && <Podio candidatos={reales} totalVotos={totalVotos} colores={colores} />}

                {mostrarCarrera && (
                  <Ranking
                    candidatos={reales}
                    totalVotos={totalVotos}
                    colores={colores}
                    maxVotos={maxVotos}
                    liderId={empate ? null : lider?.id ?? null}
                    empate={empate}
                    destello={destello}
                    deltas={deltas}
                  />
                )}
              </div>

              <aside className="min-w-0 space-y-4">
                {mostrarParticipacion && (
                  <Participacion
                    participacion={participacion}
                    totalVotos={totalVotos}
                    totalVotantes={totalVotantes}
                    faltan={faltan}
                    todosVotaron={todosVotaron}
                  />
                )}

                {mostrarBlanco && blanco && blanco.votos > 0 && (
                  <VotoBlanco votos={blanco.votos} totalVotos={totalVotos} />
                )}

                {!mostrarParticipacion && (
                  <section className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-5 backdrop-blur-2xl">
                    <p className="text-[10px] font-bold uppercase tracking-[0.34em] text-slate-500">Votos emitidos</p>
                    <p className="mt-1 text-3xl font-black tabular-nums text-white"><Numero valor={totalVotos} /></p>
                    <p className="mt-1 text-xs text-slate-500">Conteo en tiempo real.</p>
                  </section>
                )}
              </aside>
            </div>
          )}
        </div>

        <Pie
          titulo={datos?.titulo ?? ''}
          centro={datos?.centro ?? ''}
          logoUrl={datos?.logoUrl ?? null}
          actualizadoEn={datos?.actualizadoEn ?? Date.now()}
          actualizando={actualizando}
        />
      </main>

      {lider && mostrarCarrera && (
        <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-8 backdrop-blur-2xl">
          <TituloSeccion
            eyebrow="Carrusel automático"
            titulo="Vistas rotativas"
            detalle="Rotación cada 12 seg. - Modo TV pantalla proyectada"
          />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {/* Vista 1: Hero del líder + Podio */}
            <div key={1} className="group hover:z-10 transition-z-10">
              <HeroLider
                lider={lider}
                segundo={segundo}
                color={colorLider}
                porcentaje={porcentajeLider}
                ventaja={ventaja}
                ganador={ganador}
                modo={modo}
              />
              {mostrarPodio && <Podio candidatos={reales} totalVotos={totalVotos} colores={colores} />}
            </div>

            {/* Vista 2: Participación */}
            <div key={2} className="group hover:z-10 transition-z-10">
              <Participacion
                participacion={participacion}
                totalVotos={totalVotos}
                totalVotantes={totalVotantes}
                faltan={faltan}
                todosVotaron={todosVotaron}
              />
            </div>

            {/* Vista 3: Ranking general */}
            <div key={3} className="group hover:z-10 transition-z-10">
              <Ranking
                candidatos={reales}
                totalVotos={totalVotos}
                colores={colores}
                maxVotos={maxVotos}
                liderId={empate ? null : lider?.id ?? null}
                empate={empate}
                destello={destello}
                deltas={deltas}
              />
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

export type { Datos, Resultado, ResultadosPageProps }
