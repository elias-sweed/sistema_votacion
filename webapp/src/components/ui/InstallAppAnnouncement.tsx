import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

// Aviso de instalación que aparece una sola vez por dispositivo, tanto para
// administradores como para operadores. El kiosco (/votar) se excluye para no
// interrumpir al votante.

const STORAGE_KEY = 'sistema-votacion:aviso-instalar-visto'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

// El evento beforeinstallprompt puede dispararse antes de que React monte el
// componente (la sesión de Supabase tarda en resolverse). Por eso se captura a
// nivel de módulo, en cuanto se carga el bundle.
let eventoInstalacion: BeforeInstallPromptEvent | null = null
const oyentesEvento = new Set<(evento: BeforeInstallPromptEvent | null) => void>()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    eventoInstalacion = event as BeforeInstallPromptEvent
    oyentesEvento.forEach((oyente) => oyente(eventoInstalacion))
  })
}

function yaEstaInstalada(): boolean {
  if (typeof window === 'undefined') return false
  const standalone = window.matchMedia('(display-mode: standalone)').matches
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return standalone || iosStandalone
}

function esIOS(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iphone|ipad|ipod/i.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function InstallAppAnnouncement() {
  const { pathname } = useLocation()
  const enKiosco = pathname.startsWith('/votar')

  const [abierto, setAbierto] = useState(false)
  const [evento, setEvento] = useState<BeforeInstallPromptEvent | null>(eventoInstalacion)
  const [instalando, setInstalando] = useState(false)
  const [instalada, setInstalada] = useState(false)
  const [mostrarAyuda, setMostrarAyuda] = useState(false)

  const cerrar = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // Si el navegador bloquea localStorage, el aviso simplemente volverá.
    }
    setAbierto(false)
  }, [])

  // Mostrar solo la primera vez y nunca dentro del kiosco ni con la app ya instalada.
  useEffect(() => {
    if (enKiosco || yaEstaInstalada()) return
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') return
    } catch {
      // Sin localStorage se muestra igualmente.
    }
    setAbierto(true)
  }, [enKiosco])

  // Sincronizar con el evento capturado antes del montaje y escuchar la
  // confirmación de instalación del navegador.
  useEffect(() => {
    setEvento(eventoInstalacion)
    const oyente = (nuevoEvento: BeforeInstallPromptEvent | null) => setEvento(nuevoEvento)
    oyentesEvento.add(oyente)

    const alInstalar = () => {
      setInstalada(true)
      try {
        localStorage.setItem(STORAGE_KEY, '1')
      } catch {
        // Ignorar.
      }
      setAbierto(false)
    }

    window.addEventListener('appinstalled', alInstalar)
    return () => {
      oyentesEvento.delete(oyente)
      window.removeEventListener('appinstalled', alInstalar)
    }
  }, [])

  // Bloquear el scroll de fondo mientras se muestra el anuncio.
  useEffect(() => {
    if (!abierto) return
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = anterior
    }
  }, [abierto])

  async function descargar() {
    if (instalada) return

    if (!evento) {
      setMostrarAyuda(true)
      return
    }

    setInstalando(true)
    try {
      await evento.prompt()
      const eleccion = await evento.userChoice
      setEvento(null)
      if (eleccion.outcome === 'accepted') {
        setInstalada(true)
      }
      // Se cierra igualmente: el aviso es solo para la primera visita.
      cerrar()
    } catch {
      setMostrarAyuda(true)
    } finally {
      setInstalando(false)
    }
  }

  if (enKiosco || !abierto) return null

  return (
    <div
      className="fixed inset-0 z-10000 flex items-center justify-center p-4"
      role="presentation"
    >
      <div
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-md"
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="aviso-instalar-titulo"
        aria-describedby="aviso-instalar-descripcion"
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-blue-400/25 bg-slate-900/95 p-7 text-center shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95),0_0_80px_-30px_rgba(37,99,235,0.5)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-linear-to-r from-transparent via-blue-300/60 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-blue-500/20 blur-3xl"
        />

        <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-400/30 bg-white/6 shadow-[0_0_35px_-10px_rgba(37,99,235,0.8)]">
          <img
            src="/icon-192.png"
            alt=""
            className="h-12 w-12 rounded-xl"
            draggable={false}
          />
        </div>

        <p className="mt-5 text-[10px] uppercase tracking-[0.32em] text-blue-200/60">
          Sistema de Votación
        </p>
        <h2
          id="aviso-instalar-titulo"
          className="mt-2 bg-linear-to-r from-blue-100 via-sky-300 to-blue-500 bg-clip-text text-2xl font-semibold tracking-tight text-transparent"
        >
          Descarga la app
        </h2>
        <p
          id="aviso-instalar-descripcion"
          className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-slate-400"
        >
          Instálala en este dispositivo para abrirla más rápido y usarla a pantalla completa,
          como una aplicación.
        </p>

        {instalada && (
          <p className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-200">
            La aplicación ya está instalada.
          </p>
        )}

        {mostrarAyuda && !instalada && (
          <div className="mt-4 rounded-xl border border-white/10 bg-white/4 px-4 py-3 text-left text-xs leading-relaxed text-slate-300">
            {esIOS() ? (
              <>
                En Safari, toca <strong className="text-white">Compartir</strong> y luego{' '}
                <strong className="text-white">Añadir a pantalla de inicio</strong>.
              </>
            ) : (
              <>
                Abre el menú del navegador (⋮) y elige{' '}
                <strong className="text-white">Instalar aplicación</strong> o{' '}
                <strong className="text-white">Añadir a la pantalla de inicio</strong>.
              </>
            )}
          </div>
        )}

        <div className="mt-7 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={cerrar}
            disabled={instalando}
            className="flex-1 rounded-xl border border-white/15 bg-white/6 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/12 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ahora no
          </button>
          <button
            type="button"
            onClick={descargar}
            disabled={instalando || instalada}
            className="flex-1 rounded-xl bg-linear-to-r from-blue-400 via-sky-400 to-blue-600 px-4 py-3 text-sm font-bold text-white shadow-[0_10px_30px_-10px_rgba(37,99,235,0.8)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {instalada ? 'Instalada' : instalando ? 'Abriendo…' : 'Descargar app'}
          </button>
        </div>
      </div>
    </div>
  )
}
