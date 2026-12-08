import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { gsap } from 'gsap'
import ElectricBorder from '../../components/ui/ElectricBorder'
import ChromaGrid from '../../components/ui/ChromaGrid'
import type { ChromaItem } from '../../components/ui/ChromaGrid'
import {
  castVote,
  isValidDni,
  loadActiveCandidates,
  loadElectionStatus,
  verifyVoter,
  VotingError,
} from './votingService'
import type { ElectionStatus } from './votingService'
import KioskHeader from './KioskHeader'
import { useOnlineStatus } from '../../lib/useOnlineStatus'
import { esVotoBlanco, IMAGEN_VOTO_BLANCO, ordenarOpciones } from '../../lib/votoBlanco'

type Candidate = Awaited<ReturnType<typeof loadActiveCandidates>>[number]
type Step = 'dni' | 'candidates' | 'confirm' | 'success' | 'notice' | 'ambiguous' | 'already-voted'

/** CONFIGURACIÓN FÁCIL - Edita estos valores para tu colegio */
const COLEGIO_NOMBRE = 'I.E. Jimenez Pimentel'
const ANO_ELECCION = '2026'
const CORREO_CONTACTO = 'secretaria@iejimenezpimentel.edu.pe'

type DniResult = {
  tone: 'error' | 'warning' | 'success'
  title: string
  detail: string
}

const toneStyles: Record<DniResult['tone'], { panel: string; title: string; detail: string; icon: string }> = {
  error: {
    panel: 'border-rose-400/30 bg-rose-500/10',
    title: 'text-rose-200',
    detail: 'text-rose-100/80',
    icon: '✕',
  },
  warning: {
    panel: 'border-amber-400/30 bg-amber-500/10',
    title: 'text-amber-200',
    detail: 'text-amber-100/80',
    icon: '!',
  },
  success: {
    panel: 'border-emerald-400/30 bg-emerald-500/10',
    title: 'text-emerald-200',
    detail: 'text-emerald-100/80',
    icon: '✓',
  },
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('')
}

/** Imagen de respaldo para candidatos sin foto: nunca se ve un <img> roto. */
function fotoOColor(candidate: Candidate): string {
  if (esVotoBlanco(candidate.id, candidate.nombre)) return IMAGEN_VOTO_BLANCO
  if (candidate.foto_url) return candidate.foto_url
  const siglas = initials(candidate.nombre)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0c4a6e"/><stop offset="1" stop-color="#1e3a8a"/>
    </linearGradient></defs>
    <rect width="640" height="480" fill="url(#g)"/>
    <circle cx="320" cy="240" r="150" fill="#7dd3fc" opacity="0.18"/>
    <text x="320" y="290" fill="#e0f2fe" font-family="monospace" font-size="150" font-weight="bold" text-anchor="middle">${siglas}</text>
  </svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function dniResultFromError(error: unknown): DniResult {
  const votingError = error instanceof VotingError ? error : null
  switch (votingError?.kind) {
    case 'already-voted':
      return {
        tone: 'warning',
        title: 'Ya votó',
        detail: 'Este DNI ya tiene un voto registrado. Gracias por participar.',
      }
    case 'not-found':
      return {
        tone: 'error',
        title: 'No existe',
        detail: 'Ese DNI no está en el padrón. Revisa los 8 números o pide ayuda al personal.',
      }
    case 'rate-limited':
      return {
        tone: 'warning',
        title: 'Espera un momento',
        detail: 'Se hicieron muchos intentos. Espera unos segundos o pide ayuda al personal.',
      }
    case 'invalid-mesa':
      return {
        tone: 'error',
        title: 'Enlace no válido',
        detail: 'Este enlace de mesa no sirve. Avisa al personal electoral.',
      }
    case 'unavailable':
    case 'network':
      return {
        tone: 'error',
        title: 'Sin conexión',
        detail: 'No se pudo conectar con el sistema. Inténtalo otra vez.',
      }
    default:
      return {
        tone: 'error',
        title: 'No se pudo verificar',
        detail: votingError?.message ?? 'Inténtalo otra vez o pide ayuda al personal.',
      }
  }
}

export default function VotingKioskPage() {
  const { token: tokenParam } = useParams<{ token: string }>()
  const token = tokenParam?.trim() ?? ''
  const dniRef = useRef('')
  const submittingRef = useRef(false)
  const checkingRef = useRef(false)
  const lastCheckedDni = useRef<string | null>(null)
  const requestIdRef = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const cardRefs = useRef<Record<string, HTMLElement | null>>({})
  const marcandoTimerRef = useRef<number | null>(null)
  const successTimerRef = useRef<number | null>(null)
  const [status, setStatus] = useState<ElectionStatus | null>(null)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [step, setStep] = useState<Step>('dni')
  const [dniInput, setDniInput] = useState('')
  const [dniResult, setDniResult] = useState<DniResult | null>(null)
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null)
  const [marcando, setMarcando] = useState(false)
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [aceptoPolitica, setAceptoPolitica] = useState(false)
  const enLinea = useOnlineStatus()

  const eleccionLista = !loading && !loadError && status?.open && candidates.length > 0
  const canStart = enLinea && eleccionLista
  const mensajePrivacy = `En ${COLEGIO_NOMBRE}, protegemos tu privacidad. Tus datos se usan únicamente para validar tu identidad, evitar votos duplicados y garantizar la transparencia de las elecciones escolares ${ANO_ELECCION}. Tu voto es 100% secreto, no se comparte con terceros y los datos de validación se eliminan al finalizar el proceso. Contacto: ${CORREO_CONTACTO}`

  async function loadOptions() {
    if (!token) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      const [electionStatus, activeCandidates] = await Promise.all([
        loadElectionStatus(token),
        loadActiveCandidates(token),
      ])
      setStatus(electionStatus)
      setCandidates(ordenarOpciones(activeCandidates))
    } catch (error) {
      const kind = error instanceof VotingError ? error.kind : 'unknown'
      setLoadError(
        kind === 'invalid-mesa'
          ? 'Este enlace no es válido o la mesa está inactiva. Pide al administrador que genere uno nuevo.'
          : kind === 'unavailable'
            ? 'El servicio de votación no está disponible: la función voting-proxy aún no está desplegada en Supabase. Avisa al administrador.'
            : 'No se pudo cargar la información electoral. Revisa la conexión y vuelve a intentarlo.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }
    void loadOptions()
  }, [token])

  useEffect(() => {
    if (step === 'dni' && !loading) inputRef.current?.focus()
  }, [step, loading])

  function clearVoterState() {
    if (marcandoTimerRef.current !== null) {
      window.clearTimeout(marcandoTimerRef.current)
      marcandoTimerRef.current = null
    }
    dniRef.current = ''
    lastCheckedDni.current = null
    requestIdRef.current += 1
    checkingRef.current = false
    setDniInput('')
    setDniResult(null)
    setSelectedCandidateId(null)
    setMarcando(false)
    setChecking(false)
  }

  function handleDniChange(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 8)
    setDniInput(digits)
    setDniResult(null)
    if (digits !== lastCheckedDni.current) lastCheckedDni.current = null
    requestIdRef.current += 1
    if (checkingRef.current) {
      checkingRef.current = false
      setChecking(false)
    }
  }

  async function verifyDni(dni: string) {
    if (checkingRef.current || !isValidDni(dni) || !canStart) return
    const requestId = ++requestIdRef.current
    checkingRef.current = true
    lastCheckedDni.current = dni
    setChecking(true)
    setDniResult(null)
    try {
      const verification = await verifyVoter(token, dni)
      if (requestId !== requestIdRef.current) return
      if (!verification.canVote) {
        setStep('already-voted')
        return
      }
      dniRef.current = dni
      setSelectedCandidateId(null)
      setStep('candidates')
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      if (error instanceof VotingError && error.kind === 'already-voted') {
        setStep('already-voted')
        return
      }
      setDniResult(dniResultFromError(error))
      requestAnimationFrame(() => inputRef.current?.select())
    } finally {
      if (requestId === requestIdRef.current) {
        checkingRef.current = false
        setChecking(false)
      }
    }
  }

  useEffect(() => {
    if (step !== 'dni' || !canStart || checking) return
    if (dniInput.length !== 8 || lastCheckedDni.current === dniInput) return
    void verifyDni(dniInput)
  }, [dniInput, step, canStart, checking])

  function chooseCandidate(candidateId: string) {
    if (marcando || submitting) return
    setSelectedCandidateId(candidateId)
    setMarcando(true)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (marcandoTimerRef.current !== null) window.clearTimeout(marcandoTimerRef.current)
    marcandoTimerRef.current = window.setTimeout(() => {
      marcandoTimerRef.current = null
      setMarcando(false)
      setStep('confirm')
    }, reduce ? 0 : 1200)
  }

  // Un realce breve con GSAP acompaña al borde eléctrico de la tarjeta elegida.
  useEffect(() => {
    if (!marcando || !selectedCandidateId) return
    const card = cardRefs.current[selectedCandidateId]
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduce || !card) return

    const tl = gsap.timeline()
    tl.fromTo(card, { scale: 1 }, { scale: 1.035, duration: 0.25, ease: 'power2.out' })
      .to(card, { scale: 1, duration: 0.45, ease: 'elastic.out(1, 0.65)' })

    return () => {
      tl.kill()
      gsap.set(card, { clearProps: 'transform' })
    }
  }, [marcando, selectedCandidateId])

  useEffect(() => {
    if (step !== 'success') return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    successTimerRef.current = window.setTimeout(() => {
      successTimerRef.current = null
      clearVoterState()
      setStep('dni')
    }, reduce ? 0 : 1800)
    return () => {
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current)
        successTimerRef.current = null
      }
    }
  }, [step])

  useEffect(() => () => {
    if (marcandoTimerRef.current !== null) window.clearTimeout(marcandoTimerRef.current)
    if (successTimerRef.current !== null) window.clearTimeout(successTimerRef.current)
  }, [])

  async function submitVote() {
    if (submittingRef.current || submitting || step !== 'confirm') return
    if (!aceptoPolitica) {
      setMessage('Debes aceptar la Política de Seguridad y Privacidad de Datos para poder votar.')
      return
    }
    const candidateId = selectedCandidateId
    const dni = dniRef.current
    if (!candidateId || !dni) return
    if (!enLinea) {
      setMessage('Sin conexión. Tu selección sigue en pantalla: espera a que vuelva internet y confirma de nuevo.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setMessage(null)
    try {
      await castVote(token, dni, candidateId)
      clearVoterState()
      setStep('success')
    } catch (error) {
      const votingError = error instanceof VotingError
        ? error
        : new VotingError('No se pudo confirmar el resultado. Solicita asistencia al personal electoral.', 'unknown')
      clearVoterState()
      if (votingError.kind === 'already-voted') {
        setMessage(null)
        setStep('already-voted')
        return
      }
      setMessage(votingError.message)
      setStep(votingError.kind === 'unknown' || votingError.kind === 'network' ? 'ambiguous' : 'notice')
      if (votingError.kind === 'closed') setStatus(current => current ? { ...current, open: false } : current)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  function cancelConfirmation() {
    setMessage(null)
    setSelectedCandidateId(null)
    setMarcando(false)
    setStep('candidates')
  }

  function abrirModalPolitica() {
    // Remover modal previo si existe
    const modalPrevio = document.querySelector('.politica-modal')
    if (modalPrevio) modalPrevio.remove()

    // Crear y mostrar el modal de política de privacidad
    const modal = document.createElement('div')
    modal.className = 'politica-modal fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-xl focus:outline-none focus:bg-black/80 focus:ring-2 focus:ring-black/40'
    modal.setAttribute('aria-modal', 'dialog')
    modal.setAttribute('role', 'dialog')
    modal.innerHTML = `
      <div className="relative max-w-lg mx-4 m-6 rounded-2xl bg-navy-950 p-6 backdrop-blur-xl">
        <button
          type="button"
          className="absolute right-4 top-4 text-slate-400 hover:text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-white/50 focus:ring-offset-2"
          aria-label="Cerrar modal"
          onClick={() => modal.remove()}
        >
          <span aria-hidden="true" className="text-2xl">×</span>
        </button>
        <h2 className="text-xl font-bold text-white mb-6">Política de Seguridad y Privacidad de Datos</h2>
        <div className="space-y-6 text-slate-300">
          <h3 className="text-base font-semibold text-gold-300 mb-3">Responsable del tratamiento</h3>
          <p>{COLEGIO_NOMBRE}</p>
          <p>Av. ..., Urbanización ..., {CIUDAD}</p>

          <h3 className="text-base font-semibold text-gold-300 mb-3">Datos recopilados y finalidad</h3>
          <ul className="list-disc list-inside space-y-2">
            <li>DNI: Para validar la identidad del estudiante y evitar votos duplicados.</li>
            <li>Código de elección: Para identificar la mesa y elección asociada.</li>
          </ul>

          <h3 className="text-base font-semibold text-gold-300 mb-3">Secreto del voto y seguridad técnica</h3>
          <p>El voto es 100% anónimo. No se asocia el DNI con el voto en la base de datos. Los votos se cuentan mediante agregados RPC seguros. No se exponen datos individuales a anon usuarios.</p>

          <h3 className="text-base font-semibold text-gold-300 mb-3">Consentimiento parental</h3>
          <p>Los estudiantes menores de edad requieren la autorización escrita de padres, madres o apoderados para participar en la votación escolar. El checkbox confirma este consentimiento.</p>

          <h3 className="text-base font-semibold text-gold-300 mb-3">Conservación y eliminación de datos</h3>
          <p>Los datos de validación (DNI) se eliminan al finalizar el proceso de votación. Los resultados agregados se conservan según la política de la institución.</p>

          <h3 className="text-base font-semibold text-gold-300 mb-3">Contacto</h3>
          <p>Para dudas o consultas sobre el tratamiento de datos, contacta a: {CORREO_CONTACTO}</p>
        </div>
      </div>
    `
    document.body.appendChild(modal)
  }

  function resetFlow() {
    clearVoterState()
    setMessage(null)
    setStep('dni')
    void loadOptions()
  }

  function siguienteEstudiante() {
    clearVoterState()
    setMessage(null)
    setStep('dni')
  }

  const selectedCandidate = candidates.find(candidate => candidate.id === selectedCandidateId) ?? null
  const indiceSeleccionado = candidates.findIndex(candidate => candidate.id === selectedCandidateId)

  const itemsCandidatos: ChromaItem[] = candidates.map(candidate => ({
    image: fotoOColor(candidate),
    title: candidate.nombre,
    alt: candidate.nombre,
    accent: '#7df9ff'
  }))

  if (!token) {
    return (
      <main className="relative flex h-dvh w-full items-center justify-center overflow-hidden px-4 py-6 text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(37,99,235,0.18),transparent_55%)]" />
        <section className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-slate-950/80 p-8 text-center shadow-2xl backdrop-blur-xl">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-400/15 text-2xl text-amber-200" aria-hidden="true">!</span>
          <h1 className="mt-5 font-display text-2xl font-bold">Abre el enlace de tu mesa</h1>
          <p className="mt-3 text-sm text-slate-300">
            Este equipo necesita el enlace de acceso asignado a su salón. Pídelo al administrador
            y ábrelo en este navegador.
          </p>
          <p className="mt-4 text-xs text-slate-500">
            Cada enlace identifica la mesa donde se registran los votos. No compartas el enlace de otra mesa.
          </p>
        </section>
      </main>
    )
  }

  // Hasta 6 candidatos en 2 columnas; con menos, más separación entre tarjetas.
  const separacion =
    candidates.length <= 2
      ? 40
      : candidates.length <= 4
        ? 24
        : 12

  // Confirmación a pantalla completa: la foto del candidato primero y sí/no abajo.
  if (eleccionLista && step === 'confirm' && selectedCandidate) {
    return (
      <main className="relative flex h-dvh w-full flex-col items-center justify-center overflow-hidden p-4 text-white">
        <button
          type="button"
          onClick={cancelConfirmation}
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-30 focus:rounded-xl focus:bg-slate-950/90 focus:px-4 focus:py-2 focus:text-sm"
        >
          Volver
        </button>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(56,189,248,0.16),transparent_60%)]"
        />
        <img
          src={fotoOColor(selectedCandidate)}
          alt={`Foto de ${selectedCandidate.nombre}`}
          referrerPolicy="no-referrer"
          className="relative max-h-[58dvh] w-[min(90vw,900px)] max-w-full rounded-3xl object-contain shadow-[0_25px_80px_-30px_rgba(0,0,0,0.9)]"
        />
        <p className="relative mt-4 text-center text-2xl font-bold drop-shadow-lg sm:text-3xl">
          {selectedCandidate.nombre}
        </p>
        {message && <p className="relative mt-3 max-w-xl text-center text-base text-rose-200">{message}</p>}
        <div className="relative mt-8 flex w-full max-w-3xl flex-col gap-4 sm:flex-row sm:items-stretch">
          <button
            type="button"
            onClick={cancelConfirmation}
            className="flex min-h-20 flex-1 items-center justify-center gap-3 rounded-3xl border-2 border-red-400/70 bg-red-500/15 px-8 py-5 text-2xl font-bold text-red-100 transition hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-400/40 active:scale-[0.99] disabled:opacity-60 sm:text-3xl"
          >
            <span aria-hidden="true" className="text-4xl leading-none sm:text-5xl">❌</span>
            <span>No</span>
          </button>
          <button
            type="button"
            disabled={submitting || !enLinea}
            onClick={() => void submitVote()}
            className="flex min-h-20 flex-[1.4] items-center justify-center gap-3 rounded-3xl border-2 border-emerald-300/70 bg-emerald-500 px-8 py-5 text-2xl font-bold text-emerald-950 shadow-[0_18px_50px_-20px_rgba(16,185,129,0.9)] transition hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300/50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:text-3xl"
          >
            <span aria-hidden="true" className="text-4xl leading-none sm:text-5xl">✅</span>
            <span>{submitting ? 'Guardando…' : 'Sí, confirmar'}</span>
          </button>
        </div>
      </main>
    )
  }

  // Pantalla de candidatos a pantalla completa: sin títulos ni panel central.
  if (eleccionLista && step === 'candidates') {
    return (
      <main className="relative h-dvh w-full overflow-hidden text-white">
        <button
          type="button"
          onClick={resetFlow}
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-30 focus:rounded-xl focus:bg-slate-950/90 focus:px-4 focus:py-2 focus:text-sm"
        >
          Volver
        </button>
        <p className="sr-only" aria-live="polite">
          {marcando ? 'Opción marcada. Preparando la confirmación…' : 'Toca la opción que prefieras: candidato o voto en blanco.'}
        </p>
        <div className="relative h-full w-full">
          <ChromaGrid
            items={itemsCandidatos}
            columns={candidates.length === 1 ? 1 : 2}
            minCardWidth={0}
            gap={separacion}
            radius={260}
            softness={0.6}
            damping={0.45}
            fadeOut={0.6}
            grayscale={0.18}
            dim={0.04}
            glow={0.5}
            borderGlow={1}
            reveal="spotlight"
            aspectRatio="auto"
            cardRadius={24}
            showInfo
            frame={false}
            interactive={false}
            fill
            className="h-full"
            titleClassName="text-3xl font-bold text-white drop-shadow-lg sm:text-5xl"
            selectedIndex={indiceSeleccionado}
            onSelect={(indice) => chooseCandidate(candidates[indice].id)}
            itemRef={(indice, elemento) => {
              cardRefs.current[candidates[indice].id] = elemento
            }}
            selectedWrapper={(children) => (
              <ElectricBorder
                color="#7df9ff"
                speed={1}
                chaos={0.5}
                spread={0.6}
                strands={3}
                thickness={1.5}
                borderRadius={24}
                interactive={false}
                className="h-full w-full"
              >
                {children}
              </ElectricBorder>
            )}
          />
        </div>
      </main>
    )
  }

  return (
    <main className="relative flex h-dvh w-full flex-col items-center justify-center overflow-hidden px-4 py-3 text-white sm:px-8 sm:py-5">
      <div className="relative flex min-h-0 w-full max-w-5xl flex-col">
        <KioskHeader
          titulo={status?.title || 'Votación escolar'}
          centro={status?.centro}
          logoUrl={status?.logoUrl}
        />

        {!enLinea && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-3 text-left text-sm text-amber-100"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/25 font-bold"
            >
              !
            </span>
            <div>
              <p className="font-semibold">Sin conexión a internet</p>
              <p className="mt-0.5 text-amber-100/85">
                No se puede verificar el DNI ni registrar votos. Avisa al personal electoral y espera a
                que vuelva la conexión.
              </p>
            </div>
          </div>
        )}

        <section
          className="min-h-0 rounded-3xl border border-white/10 bg-slate-950/75 p-4 shadow-2xl backdrop-blur-xl sm:p-6 lg:p-8"
          aria-live="polite"
          aria-busy={loading || checking || submitting}
        >
          {loading && (
            <div className="py-8 text-center" role="status">
              <p className="text-slate-300">Consultando el estado de la elección…</p>
            </div>
          )}

          {!loading && loadError && (
            <div className="space-y-5 py-8 text-center">
              <p className="text-lg font-semibold text-amber-200">{loadError}</p>
              <button type="button" onClick={() => void loadOptions()} className="kiosk-button-secondary">
                Volver a consultar
              </button>
            </div>
          )}

          {!loading && !loadError && status && !status.open && (
            <div className="py-8 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-800 text-2xl" aria-hidden="true">—</span>
              <h2 className="mt-5 text-2xl font-semibold">La votación está cerrada</h2>
              <p className="mt-2 text-slate-300">No se aceptan votos en este momento. Consulta al personal electoral.</p>
            </div>
          )}

          {!loading && !loadError && status?.open && candidates.length === 0 && (
            <div className="py-8 text-center">
              <h2 className="text-2xl font-semibold">No hay opciones habilitadas</h2>
              <p className="mt-2 text-slate-300">La votación no puede continuar. Consulta al personal electoral.</p>
            </div>
          )}

          {eleccionLista && step === 'dni' && (
            <div className="mx-auto max-w-md space-y-5">
              <div className="text-center">
                <h2 className="text-2xl font-semibold">Escribe tu DNI</h2>
                <p className="mt-2 text-sm text-white/90">
                  Solo los 8 números. Apenas termines, revisamos tu DNI automáticamente.
                </p>
              </div>

              <div>
                <label htmlFor="voter-dni" className="mb-2 block text-center text-sm font-medium text-slate-200">
                  DNI
                </label>
                <input
                  ref={inputRef}
                  id="voter-dni"
                  name="dni"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={8}
                  value={dniInput}
                  onChange={event => handleDniChange(event.target.value)}
                  aria-describedby="dni-progress"
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-4 py-5 text-center font-mono text-3xl tracking-[0.35em] text-white outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/30"
                  placeholder="••••••••"
                  autoFocus
                />

                <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <span
                      key={index}
                      className={`h-1.5 w-7 rounded-full transition-colors ${
                        index < dniInput.length ? 'bg-sky-400' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>

                <p id="dni-progress" className="mt-3 text-center text-sm text-slate-200" aria-live="polite">
                  {checking
                    ? 'Revisando tu DNI…'
                    : dniInput.length === 8
                      ? 'DNI completo'
                      : `Faltan ${8 - dniInput.length} ${8 - dniInput.length === 1 ? 'número' : 'números'}`}
                </p>
              </div>

              {dniResult && (
                <div
                  role="alert"
                  className={`rounded-2xl border p-5 ${toneStyles[dniResult.tone].panel}`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/30 text-lg font-bold ${toneStyles[dniResult.tone].title}`}
                    >
                      {toneStyles[dniResult.tone].icon}
                    </span>
                    <div>
                      <p className={`text-lg font-bold ${toneStyles[dniResult.tone].title}`}>{dniResult.title}</p>
                      <p className={`mt-1 text-sm ${toneStyles[dniResult.tone].detail}`}>{dniResult.detail}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'dni' && eleccionLista && ((
            <div className="mb-6 rounded-2xl border border-gold-300/20 bg-gold-400/10 p-5 backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold-300/80">Protección de datos</p>
              <p className="mt-2 text-sm text-white">{mensajePrivacy}</p>
              <div className="mt-4">
                <input
                  type="checkbox"
                  id="politica-checkbox"
                  checked={aceptoPolitica}
                  onChange={(e) => setAceptoPolitica(e.target.checked)}
                  className="rounded border-white/10 bg-white/5 text-slate-200 hover:bg-white/[0.04] cursor-pointer"
                  disabled={false}
                />
                <label htmlFor="politica-checkbox" className="ml-2 text-sm text-slate-300 cursor-pointer">
                  He leído y acepto la <a href="javascript:void(0)" onClick={abrirModalPolitica} className="text-gold-200 font-medium">Política de Seguridad y Privacidad de Datos</a>, y cuento con la autorización de mi padre, madre o apoderado.
                </label>
              </div>
              <p className="mt-3 text-xs text-slate-400">En {COLEGIO_NOMBRE}, protegemos tu privacidad. Tus datos se usan únicamente para validar tu identidad, evitar votos duplicados y garantizar la transparencia de las elecciones escolares {ANO_ELECCION}. Tu voto es 100% secreto, no se comparte con terceros y los datos de validación se eliminan al finalizar el proceso.</p>
            </div>
          ))}

          {step === 'success' && (
            <div className="py-8 text-center" aria-live="polite">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-3xl text-emerald-300" aria-hidden="true">✓</span>
              <h2 className="mt-5 text-2xl font-bold text-emerald-200">Tu voto fue registrado</h2>
              <p className="mt-2 text-slate-300">Volviendo al ingreso del DNI para el siguiente votante…</p>
            </div>
          )}

          {step === 'already-voted' && (
            <div className="mx-auto max-w-lg space-y-5 py-6 text-center" role="alert">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-400/15 text-4xl font-bold text-amber-200" aria-hidden="true">!</span>
              <div>
                <h2 className="text-2xl font-bold text-amber-100">Este DNI ya votó</h2>
                <p className="mt-2 text-slate-200">
                  El sistema ya tiene registrado un voto con este DNI. Por seguridad, no se puede votar dos veces.
                </p>
              </div>
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-left text-sm text-amber-100/90">
                <p className="font-semibold">¿Crees que es un error?</p>
                <p className="mt-1">
                  Avisa al personal electoral para que revise tu DNI en el padrón antes de continuar.
                </p>
              </div>
              <button type="button" onClick={siguienteEstudiante} className="kiosk-button-secondary">
                Siguiente estudiante
              </button>
            </div>
          )}

          {step === 'notice' && (
            <div className="mx-auto max-w-md space-y-5 py-8 text-center">
              <h2 className="text-2xl font-semibold">No se pudo completar la votación</h2>
              <p className="text-slate-200">{message}</p>
              <button type="button" onClick={resetFlow} className="kiosk-button-secondary">Volver al inicio</button>
            </div>
          )}

          {step === 'ambiguous' && (
            <div className="mx-auto max-w-lg space-y-5 py-8 text-center">
              <h2 className="text-2xl font-semibold text-amber-100">No pudimos confirmar tu voto</h2>
              <p className="text-slate-200">
                La conexión falló justo cuando se enviaba el voto. Puede que se haya registrado, pero no recibimos la confirmación final.
              </p>
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-left text-sm text-amber-100/90">
                <p className="font-semibold">Qué hacer ahora:</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>No intentes votar otra vez.</li>
                  <li>Pide al personal electoral que revise tu DNI en el padrón.</li>
                  <li>Si tu DNI aparece como “ya votó”, tu voto quedó registrado.</li>
                </ol>
              </div>
              <p className="text-xs text-slate-400">
                Por seguridad, esta pantalla no volverá a enviar el voto automáticamente.
              </p>
              <button type="button" onClick={resetFlow} className="kiosk-button-secondary">
                Volver al inicio (personal electoral)
              </button>
            </div>
          )}
        </section>

        <footer className="mt-3 text-center text-xs text-slate-300">
          Si necesitas ayuda, no compartas tu DNI en voz alta y consulta al personal electoral.
        </footer>
      </div>
    </main>
  )
}
