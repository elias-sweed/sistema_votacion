import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { HugeiconsIcon } from '@hugeicons/react'
import Alert02Icon from '@hugeicons/core-free-icons/Alert02Icon'
import Delete02Icon from '@hugeicons/core-free-icons/Delete02Icon'
import ImageAdd01Icon from '@hugeicons/core-free-icons/ImageAdd01Icon'
import ImageUpload01Icon from '@hugeicons/core-free-icons/ImageUpload01Icon'
import Settings01Icon from '@hugeicons/core-free-icons/Settings01Icon'
import Shield01Icon from '@hugeicons/core-free-icons/Shield01Icon'
import { supabase } from '../../lib/supabase'
import { mensajeDeError } from '../../lib/supabaseErrors'
import { borrarTabla, borrarTodo, mensajeBorrado } from '../../lib/borrado'
import {
  CLAVES_CACHE,
  guardarCache,
  leerCache,
  limpiarCachePanel,
} from '../../lib/panelCache'
import { useToast } from '../../components/ui/ToastProvider'
import type { DockSide } from '../../components/ui/Dock'
import { ConfiguracionSkeleton } from '../panel/PanelSkeletons'
import { SectionHeader } from '../../components/ui/SectionHeader'
import { AdminModal } from '../../components/ui/AdminModal'
import { PasswordInput } from '../../components/ui/PasswordInput'
import { RevealSection } from '../../components/ui/RevealSection'
import candadoImg from '../../assets/candado.png'

type ModoPantallaPublica = 'en_vivo' | 'final'

type Config = {
  eleccion_abierta: boolean
  titulo: string
  centro: string
  logo_url?: string | null
  publico_modo?: ModoPantallaPublica
  publico_mostrar_podio?: boolean
  publico_mostrar_carrera?: boolean
  publico_mostrar_participacion?: boolean
  publico_mostrar_blanco?: boolean
  publico_mostrar_confeti?: boolean
  publico_mensaje?: string
}

const MAX_LOGO_BYTES = 5 * 1024 * 1024
const CANDADO_IMG = candadoImg

const POSICIONES_MENU: Array<{ value: DockSide; label: string }> = [
  { value: 'bottom', label: 'Abajo' },
  { value: 'top', label: 'Arriba' },
  { value: 'left', label: 'Izquierda' },
  { value: 'right', label: 'Derecha' }
]

type ConfiguracionPageProps = {
  posicionDock: DockSide
  onPosicionDockChange: (posicion: DockSide) => void
}

type ConfigVista = 'general' | 'seguridad' | 'peligro'

const VISTAS_CONFIGURACION: Array<{ valor: ConfigVista; etiqueta: string; icon: typeof Settings01Icon }> = [
  { valor: 'general', etiqueta: 'General', icon: Settings01Icon },
  { valor: 'seguridad', etiqueta: 'Seguridad', icon: Shield01Icon },
  { valor: 'peligro', etiqueta: 'Zona peligrosa', icon: Alert02Icon }
]

// Reduce el logo a 512 px. Se conserva PNG cuando el navegador no soporta WebP
// para no perder la transparencia del escudo o logotipo.
function comprimirLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('La imagen no es válida.'))
      img.onload = () => {
        const MAX = 512
        const escala = Math.min(1, MAX / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.width * escala))
        canvas.height = Math.max(1, Math.round(img.height * escala))
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'))
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const webp = canvas.toDataURL('image/webp', 0.9)
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function esErrorDeColumnasPublicas(mensaje: string): boolean {
  const texto = mensaje.toLowerCase()
  return texto.includes('publico_') || texto.includes('schema cache')
}

function Interruptor({
  etiqueta,
  descripcion,
  activo,
  onCambiar
}: {
  etiqueta: string
  descripcion?: string
  activo: boolean
  onCambiar: (valor: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      onClick={() => onCambiar(!activo)}
      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
        activo
          ? 'border-emerald-400/30 bg-emerald-500/10'
          : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
      }`}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-white">{etiqueta}</span>
        {descripcion && <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{descripcion}</span>}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          activo ? 'bg-emerald-400' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            activo ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  )
}

export default function ConfiguracionPage({ posicionDock, onPosicionDockChange }: ConfiguracionPageProps) {
  const toast = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const archivoRef = useRef<HTMLInputElement>(null)

  // Cada pantalla de configuración tiene su propia ruta, igual que Padrón.
  const segmentoConfiguracion = location.pathname.split('/').filter(Boolean)[2]
  const pestaniaActiva: ConfigVista =
    segmentoConfiguracion === 'seguridad' || segmentoConfiguracion === 'peligro'
      ? segmentoConfiguracion
      : 'general'

  const irAPantalla = (destino: ConfigVista) => {
    navigate(`/admin/configuracion/${destino}`)
  }

  const [configInicial] = useState<Config | null>(() => leerCache<Config>(CLAVES_CACHE.configuracion))
  const [config, setConfig] = useState<Config | null>(configInicial)
  const [titulo, setTitulo] = useState(configInicial?.titulo ?? '')
  const [centro, setCentro] = useState(configInicial?.centro ?? '')
  const [logoUrl, setLogoUrl] = useState<string | null>(configInicial?.logo_url ?? null)
  const [publicoModo, setPublicoModo] = useState<ModoPantallaPublica>(
    configInicial?.publico_modo === 'final' ? 'final' : 'en_vivo'
  )
  const [mostrarPodio, setMostrarPodio] = useState(configInicial?.publico_mostrar_podio !== false)
  const [mostrarCarrera, setMostrarCarrera] = useState(configInicial?.publico_mostrar_carrera !== false)
  const [mostrarParticipacion, setMostrarParticipacion] = useState(
    configInicial?.publico_mostrar_participacion !== false
  )
  const [mostrarBlanco, setMostrarBlanco] = useState(configInicial?.publico_mostrar_blanco !== false)
  const [mostrarConfeti, setMostrarConfeti] = useState(configInicial?.publico_mostrar_confeti !== false)
  const [publicoMensaje, setPublicoMensaje] = useState(configInicial?.publico_mensaje ?? '')
  const [nombreArchivo, setNombreArchivo] = useState<string | null>(null)
  const [arrastrando, setArrastrando] = useState(false)
  const [cargando, setCargando] = useState(configInicial === null)
  const [guardando, setGuardando] = useState(false)
  const [cambiandoEstado, setCambiandoEstado] = useState(false)
  const [confirmando, setConfirmando] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Eliminar todo (votos, votantes, candidatos, mesas, centro educativo)
  const [eliminandoTodo, setEliminandoTodo] = useState<
    'votos' | 'votantes' | 'candidatos' | 'mesas' | 'centro' | null
  >(null)
  const [passwordEliminarTodo, setPasswordEliminarTodo] = useState('')
  const [eliminandoTodoCargando, setEliminandoTodoCargando] = useState(false)
  const [errorEliminarTodo, setErrorEliminarTodo] = useState<string | null>(null)

  // Borrar TODO de todo
  const [borrandoTodo, setBorrandoTodo] = useState(false)
  const [confirmandoBorrarTodo, setConfirmandoBorrarTodo] = useState(false)
  const [passwordBorrarTodo, setPasswordBorrarTodo] = useState('')
  const [errorBorrarTodo, setErrorBorrarTodo] = useState<string | null>(null)

  // PIN de seguridad (segundo factor, aparte del login) para acciones destructivas
  const [pinSeguridad, setPinSeguridad] = useState<string | null>(() => localStorage.getItem('sv-pin-seguridad'))
  const [pinAccion, setPinAccion] = useState('')
  const [errorPin, setErrorPin] = useState<string | null>(null)

  // La pantalla activa viene de la ruta (general, seguridad o peligro).

  // Bloqueo de zona peligrosa (candado)
  const [zonaPeligroBloqueada, setZonaPeligroBloqueada] = useState(true)
  const [zonaPeligroPin, setZonaPeligroPin] = useState('')
  const [zonaPeligroEmail, setZonaPeligroEmail] = useState('')
  const [zonaPeligroPassword, setZonaPeligroPassword] = useState('')
  const [errorZonaPeligro, setErrorZonaPeligro] = useState<string | null>(null)

  async function cargar() {
    setCargando(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('configuracion')
      .select('*')
      .eq('id', 1)
      .maybeSingle()

    setCargando(false)
    if (err) {
      setError(mensajeDeError(err, 'No se pudo cargar la configuración electoral.'))
      return
    }
    if (!data) {
      setError('No existe la fila de configuración. Aplica las migraciones de Supabase.')
      return
    }

    const fila = data as Config
    setConfig(fila)
    setTitulo(fila.titulo)
    setCentro(fila.centro)
    setLogoUrl(fila.logo_url ?? null)
    setPublicoModo(fila.publico_modo === 'final' ? 'final' : 'en_vivo')
    setMostrarPodio(fila.publico_mostrar_podio !== false)
    setMostrarCarrera(fila.publico_mostrar_carrera !== false)
    setMostrarParticipacion(fila.publico_mostrar_participacion !== false)
    setMostrarBlanco(fila.publico_mostrar_blanco !== false)
    setMostrarConfeti(fila.publico_mostrar_confeti !== false)
    setPublicoMensaje(fila.publico_mensaje ?? '')
    setNombreArchivo(null)
    guardarCache(CLAVES_CACHE.configuracion, fila)
  }

  useEffect(() => {
    void cargar()
  }, [])

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setError(null)

    const tituloTrim = titulo.trim()
    const centroTrim = centro.trim()

    if (tituloTrim.length < 3) {
      setError('El título debe tener al menos 3 caracteres.')
      return
    }
    if (centroTrim.length < 3) {
      setError('El nombre del centro debe tener al menos 3 caracteres.')
      return
    }

    const cambiosBase = { titulo: tituloTrim, centro: centroTrim, logo_url: logoUrl }
    const cambiosPublicos = {
      publico_modo: publicoModo,
      publico_mostrar_podio: mostrarPodio,
      publico_mostrar_carrera: mostrarCarrera,
      publico_mostrar_participacion: mostrarParticipacion,
      publico_mostrar_blanco: mostrarBlanco,
      publico_mostrar_confeti: mostrarConfeti,
      publico_mensaje: publicoMensaje.trim().slice(0, 180)
    }

    setGuardando(true)
    let { error: err } = await supabase
      .from('configuracion')
      .update({ ...cambiosBase, ...cambiosPublicos })
      .eq('id', 1)

    // Si la migración 028 aún no está aplicada, guardamos lo básico y
    // avisamos sin bloquear el resto de la configuración.
    let soloBase = false
    if (err && esErrorDeColumnasPublicas(err.message)) {
      const respaldo = await supabase
        .from('configuracion')
        .update(cambiosBase)
        .eq('id', 1)
      err = respaldo.error
      soloBase = !respaldo.error
    }
    setGuardando(false)

    if (err) {
      setError(mensajeDeError(err, 'No se pudo guardar la configuración.'))
      toast({ title: 'No se pudo guardar', description: err.message, variant: 'error', duration: 6000 })
      return
    }

    setTitulo(tituloTrim)
    setCentro(centroTrim)
    setPublicoMensaje(publicoMensaje.trim().slice(0, 180))

    if (config) {
      const siguiente: Config = {
        ...config,
        ...cambiosBase,
        ...(soloBase ? {} : cambiosPublicos)
      }
      setConfig(siguiente)
      guardarCache(CLAVES_CACHE.configuracion, siguiente)
    }

    toast({
      title: soloBase ? 'Datos guardados' : 'Configuración guardada',
      description: soloBase
        ? 'Los datos del centro ya se guardaron. Aplica la migración 028 para activar los controles de la pantalla pública.'
        : 'Los kioscos verán los cambios al refrescar y la pantalla pública se actualizará sola.',
      variant: soloBase ? 'warning' : 'success',
      duration: soloBase ? 8000 : 3800
    })
  }

  async function cambiarEstado(abrir: boolean) {
    setCambiandoEstado(true)
    setError(null)
    const { error: err } = await supabase
      .from('configuracion')
      .update({ eleccion_abierta: abrir })
      .eq('id', 1)
    setCambiandoEstado(false)
    setConfirmando(null)

    if (err) {
      setError(mensajeDeError(err, 'No se pudo cambiar el estado de la elección.'))
      toast({ title: 'No se pudo cambiar el estado', description: err.message, variant: 'error', duration: 6000 })
      return
    }

    setConfig(current => current ? { ...current, eleccion_abierta: abrir } : current)
    toast({
      title: abrir ? 'Elección abierta' : 'Elección cerrada',
      description: abrir
        ? 'Los kioscos ya pueden registrar votos.'
        : 'Los kioscos dejaron de aceptar votos inmediatamente.',
      variant: 'success',
      duration: 4000
    })
  }

  async function autenticarAdmin(password: string): Promise<string | null> {
    const { data: userData, error: userError } = await supabase.auth.getUser()
    const email = userData.user?.email
    if (userError || !email) return null
    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password: password
    })
    if (authError) return null
    return email
  }

  async function cerrarEliminarTodo() {
    setEliminandoTodo(null)
    setPasswordEliminarTodo('')
    setErrorEliminarTodo(null)
    setPinAccion('')
  }

  async function ejecutarEliminarTodo() {
    if (!eliminandoTodo || eliminandoTodoCargando) return

    setErrorEliminarTodo(null)

    const email = await autenticarAdmin(passwordEliminarTodo)
    if (!email) {
      setErrorEliminarTodo('La contraseña no es correcta. Inténtalo otra vez.')
      return
    }

    if (!pinCorrecto(pinAccion)) {
      setErrorEliminarTodo('El PIN de seguridad no es correcto o no está configurado.')
      return
    }

    setEliminandoTodoCargando(true)
    try {
      const tabla = eliminandoTodo === 'centro' ? 'configuracion' : eliminandoTodo
      const resultado = await borrarTabla(tabla)

      if (!resultado.ok) {
        setErrorEliminarTodo(mensajeBorrado(resultado))
        return
      }

      if (eliminandoTodo === 'centro') {
        setTitulo('Elección de Municipios Escolares')
        setCentro('I.E. Jimenez Pimentel')
        setLogoUrl(null)
        setConfig(current => current ? { ...current, titulo: 'Elección de Municipios Escolares', centro: 'I.E. Jimenez Pimentel', logo_url: null } : current)
        toast({
          title: 'Centro educativo restablecido',
          description: 'Se restablecieron el título, el centro y el logo por defecto.',
          variant: 'success',
          duration: 4000
        })
      } else {
        limpiarCachePanel()
        const mensajes = {
          votos: {
            title: 'Votos eliminados',
            description: 'Se borraron todos los votos y el padrón quedó listo para volver a votar.',
          },
          votantes: {
            title: 'Votantes eliminados',
            description: 'Se borraron todos los votantes del padrón.',
          },
          candidatos: {
            title: 'Candidatos eliminados',
            description: 'Se borraron todos los candidatos y sus votos asociados.',
          },
          mesas: {
            title: 'Mesas eliminadas',
            description: 'Se borraron todas las mesas y sus votos asociados.',
          },
        } as const
        const mensaje = mensajes[eliminandoTodo]
        toast({ ...mensaje, variant: 'success', duration: 4000 })
      }

      await cerrarEliminarTodo()
    } finally {
      setEliminandoTodoCargando(false)
    }
  }

  // --- BORRAR TODO DE TODO ---

  async function cerrarBorrarTodo() {
    setConfirmandoBorrarTodo(false)
    setPasswordBorrarTodo('')
    setErrorBorrarTodo(null)
    setPinAccion('')
  }

  function guardarPinSeguridad(pin: string) {
    const pinLimpio = pin.replace(/\D/g, '').slice(0, 4)
    if (pinLimpio.length < 4) {
      setErrorPin('El PIN debe tener 4 dígitos.')
      return
    }
    setPinSeguridad(pinLimpio)
    localStorage.setItem('sv-pin-seguridad', pinLimpio)
    setErrorPin(null)
    setPinAccion('')
    toast({
      title: 'PIN configurado',
      description: 'El PIN de seguridad quedó activo para las acciones destructivas.',
      variant: 'success',
      duration: 3000,
    })
  }

  function pinCorrecto(pin: string): boolean {
    if (!pinSeguridad) {
      setErrorPin('Configura el PIN de seguridad en esta sección antes de continuar.')
      return false
    }
    if (pin !== pinSeguridad) {
      setErrorPin('El PIN de seguridad no es correcto.')
      return false
    }
    setErrorPin(null)
    return true
  }

  async function autenticarAdminBorrarTodo(): Promise<string | null> {
    const { data: userData, error: userError } = await supabase.auth.getUser()
    const email = userData.user?.email
    if (userError || !email) return null
    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password: passwordBorrarTodo,
    })
    if (authError) return null
    return email
  }

  async function ejecutarBorrarTodo() {
    if (borrandoTodo) return

    setErrorBorrarTodo(null)

    const email = await autenticarAdminBorrarTodo()
    if (!email) {
      setErrorBorrarTodo('La contraseña no es correcta. Inténtalo otra vez.')
      return
    }

    if (!pinCorrecto(pinAccion)) {
      setErrorBorrarTodo('El PIN de seguridad no es correcto o no está configurado.')
      return
    }

    setBorrandoTodo(true)
    try {
      // La utilidad intenta la RPC transaccional, luego la Edge Function
      // con la clave de servicio y, por último, el borrado directo con WHERE.
      const resultado = await borrarTodo()

      if (!resultado.ok) {
        setErrorBorrarTodo(mensajeBorrado(resultado))
        return
      }

      setTitulo('Elección de Municipios Escolares')
      setCentro('I.E. Jimenez Pimentel')
      setLogoUrl(null)
      setConfig(current => current ? { ...current, eleccion_abierta: false, titulo: 'Elección de Municipios Escolares', centro: 'I.E. Jimenez Pimentel', logo_url: null } : current)

      // Descartar los datos cacheados de las demás secciones para que
      // reflejen el borrado sin mostrar mesas, candidatos o padrón viejos.
      limpiarCachePanel()

      toast({
        title: 'Todo eliminado',
        description: 'Se borraron votos, votantes, candidatos, mesas y se restableció la configuración.',
        variant: 'success',
        duration: 5000,
      })
      await cerrarBorrarTodo()
      await cargar()
    } finally {
      setBorrandoTodo(false)
    }
  }

  // --- DESBLOQUEO DE ZONA PELIGROSA (candado) ---

  function cerrarDesbloqueo() {
    setZonaPeligroPin('')
    setZonaPeligroEmail('')
    setZonaPeligroPassword('')
    setErrorZonaPeligro(null)
  }

  async function desbloquearZonaPeligro() {
    setErrorZonaPeligro(null)

    if (!pinSeguridad) {
      setErrorZonaPeligro('Configura primero el PIN de seguridad en la pestaña Seguridad.')
      return
    }
    if (zonaPeligroPin !== pinSeguridad) {
      setErrorZonaPeligro('El PIN de seguridad no es correcto.')
      return
    }

    if (!zonaPeligroEmail.trim()) {
      setErrorZonaPeligro('Escribe el correo de tu cuenta de administrador.')
      return
    }

    const email = await autenticarAdmin(zonaPeligroPassword)
    if (!email) {
      setErrorZonaPeligro('La contraseña no es correcta. Inténtalo otra vez.')
      return
    }
    if (email.toLowerCase() !== zonaPeligroEmail.trim().toLowerCase()) {
      setErrorZonaPeligro('El usuario no coincide con la cuenta de administrador autenticada.')
      return
    }

    setZonaPeligroBloqueada(false)
    cerrarDesbloqueo()
    toast({
      title: 'Zona peligrosa desbloqueada',
      description: 'Ya puedes usar las acciones de eliminación.',
      variant: 'success',
      duration: 3500,
    })
  }

  async function seleccionarLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await procesarLogo(file)
  }

  async function soltarLogo(e: React.DragEvent<HTMLButtonElement>) {
    e.preventDefault()
    setArrastrando(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    await procesarLogo(file)
  }

  function quitarLogo() {
    setLogoUrl(null)
    setNombreArchivo(null)
  }

  async function procesarLogo(file: File) {
    setError(null)

    if (!file.type.startsWith('image/')) {
      setError('El archivo debe ser una imagen (JPG, PNG o WebP).')
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('La imagen no debe superar 5 MB.')
      return
    }

    try {
      setLogoUrl(await comprimirLogo(file))
      setNombreArchivo(file.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar la imagen.')
    }
  }

  const abierta = config?.eleccion_abierta === true

  return (
    <RevealSection className="space-y-6">
      <SectionHeader
        title="Configuración de la elección"
        description="Estado de la elección, datos del centro, seguridad y acciones destructivas."
        actions={
          <div
            role="tablist"
            aria-label="Pantallas de configuración"
            className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-black/30 p-1 backdrop-blur-xl"
          >
            {VISTAS_CONFIGURACION.map(({ valor, etiqueta, icon }) => {
              const activa = pestaniaActiva === valor
              const peligro = valor === 'peligro'
              return (
                <button
                  key={valor}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => irAPantalla(valor)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                    activa
                      ? peligro
                        ? 'bg-red-500/20 text-red-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : peligro
                        ? 'text-red-300/70 hover:text-red-200'
                        : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <HugeiconsIcon icon={icon} size={16} strokeWidth={1.8} />
                  {etiqueta}
                </button>
              )
            })}
          </div>
        }
      />

      {cargando && <ConfiguracionSkeleton />}

      {error && (
        <p className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {!cargando && config && (
        <div key={pestaniaActiva} className="seccion-entrada space-y-6">
          {/* ===== PANTALLA GENERAL ===== */}
          {pestaniaActiva === 'general' && (
            <>
              {/* Barra de estado de la elección */}
              <div
                className={`rounded-3xl border p-6 backdrop-blur-xl ${
                  abierta
                    ? 'border-emerald-400/30 bg-emerald-500/[0.07]'
                    : 'border-amber-400/30 bg-amber-500/[0.07]'
                }`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.22em] text-slate-400">Estado actual</p>
                    <p className={`mt-2 flex items-center gap-2 text-xl font-bold ${abierta ? 'text-emerald-200' : 'text-amber-200'}`}>
                      <span className={`h-2.5 w-2.5 rounded-full ${abierta ? 'bg-emerald-400' : 'bg-amber-400'}`} aria-hidden="true" />
                      {abierta ? 'Elección abierta' : 'Elección cerrada'}
                    </p>
                    <p className="mt-2 max-w-xl text-sm text-slate-300">
                      {abierta
                        ? 'Los kioscos con enlace válido pueden verificar votantes y registrar votos.'
                        : 'Ningún kiosco puede registrar votos. La verificación de votantes tampoco está disponible para votar.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmando(!abierta)}
                    disabled={cambiandoEstado}
                    className={`rounded-xl px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 ${
                      abierta
                        ? 'bg-linear-to-r from-red-500 via-rose-500 to-red-600'
                        : 'bg-linear-to-r from-emerald-400 via-teal-400 to-emerald-600'
                    }`}
                  >
                    {cambiandoEstado ? 'Aplicando…' : abierta ? 'Cerrar elección' : 'Abrir elección'}
                  </button>
                </div>
              </div>

              <form
                onSubmit={guardar}
                className="space-y-5 rounded-3xl border border-white/10 bg-white/4 p-6 shadow-[0_24px_80px_-48px_rgba(0,0,0,0.95)] backdrop-blur-xl"
              >
                <div>
                  <h3 className="text-lg font-semibold text-white">Datos que verán los votantes</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    Se muestran en la pantalla de votación y en el panel.
                  </p>
                </div>

                <div>
                  <label htmlFor="config-titulo" className="mb-1 block text-xs text-slate-400">
                    Título de la elección
                  </label>
                  <input
                    id="config-titulo"
                    value={titulo}
                    onChange={e => setTitulo(e.target.value)}
                    maxLength={120}
                    className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-white backdrop-blur-md transition focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    placeholder="Elección de Municipios Escolares"
                  />
                </div>

                <div>
                  <label htmlFor="config-centro" className="mb-1 block text-xs text-slate-400">
                    Nombre del centro educativo
                  </label>
                  <input
                    id="config-centro"
                    value={centro}
                    onChange={e => setCentro(e.target.value)}
                    maxLength={120}
                    className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-white backdrop-blur-md transition focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                    placeholder="I.E. Jimenez Pimentel"
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Imagen de la I.E</span>
                    <span className="text-[11px] text-slate-500">Opcional · se muestra en la pantalla de votación</span>
                  </div>

                  <input
                    ref={archivoRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={seleccionarLogo}
                    className="sr-only"
                    aria-label="Seleccionar imagen de la institución educativa"
                  />

                  {logoUrl ? (
                    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-center">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/95 p-1.5">
                        <img
                          src={logoUrl}
                          alt="Imagen de la institución educativa"
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">
                          {nombreArchivo ?? 'Imagen de la I.E'}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Optimizada automáticamente · 512 px · se conserva la transparencia
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => archivoRef.current?.click()}
                          className="rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/12"
                        >
                          Cambiar
                        </button>
                        <button
                          type="button"
                          onClick={quitarLogo}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-200 transition hover:bg-red-500/20"
                        >
                          <HugeiconsIcon icon={Delete02Icon} size={15} strokeWidth={1.8} />
                          Quitar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => archivoRef.current?.click()}
                      onDragEnter={(e) => {
                        e.preventDefault()
                        setArrastrando(true)
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDragLeave={(e) => {
                        const siguiente = e.relatedTarget as Node | null
                        if (!siguiente || !e.currentTarget.contains(siguiente)) setArrastrando(false)
                      }}
                      onDrop={soltarLogo}
                      className={`group flex w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed px-5 py-6 text-center transition ${
                        arrastrando
                          ? 'border-blue-400/70 bg-blue-500/10'
                          : 'border-white/15 bg-black/20 hover:border-blue-300/40 hover:bg-white/4'
                      }`}
                    >
                      <span
                        className={`grid h-11 w-11 place-items-center rounded-2xl border transition ${
                          arrastrando
                            ? 'border-blue-400/40 bg-blue-500/20 text-blue-200'
                            : 'border-white/10 bg-white/5 text-slate-300 group-hover:text-blue-200'
                        }`}
                      >
                        <HugeiconsIcon icon={ImageUpload01Icon} size={20} strokeWidth={1.7} />
                      </span>
                      <span className="space-y-1">
                        <span className="block text-sm font-medium text-white">
                          {arrastrando ? 'Suelta la imagen aquí' : 'Arrastra el logo aquí'}
                        </span>
                        <span className="block text-xs text-slate-500">
                          o selecciona un archivo desde tu equipo
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/6 px-3.5 py-2 text-xs font-medium text-slate-200 transition group-hover:bg-white/10">
                        <HugeiconsIcon icon={ImageAdd01Icon} size={15} strokeWidth={1.8} />
                        Seleccionar imagen
                      </span>
                      <span className="text-[11px] text-slate-500">JPG, PNG o WebP · máx. 5 MB</span>
                    </button>
                  )}
                </div>

                <div className="space-y-5 border-t border-white/10 pt-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-white">Pantalla pública de resultados</h3>
                      <p className="mt-1 max-w-2xl text-sm text-slate-400">
                        Elige qué se muestra en el enlace público. Los cambios se ven al guardar y la
                        pantalla se actualiza sola.
                      </p>
                    </div>
                    <a
                      href="/resultados-publicos"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-gold-400/30 bg-gold-400/10 px-4 py-2 text-xs font-semibold text-gold-200 transition hover:bg-gold-400/20"
                    >
                      Abrir pantalla pública
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </a>
                  </div>

                  <div>
                    <p className="mb-2 text-xs text-slate-400">Modo de presentación</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setPublicoModo('en_vivo')}
                        aria-pressed={publicoModo === 'en_vivo'}
                        className={`rounded-2xl border p-3.5 text-left transition ${
                          publicoModo === 'en_vivo'
                            ? 'border-emerald-400/35 bg-emerald-500/10'
                            : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className={`flex items-center gap-2 text-sm font-semibold ${publicoModo === 'en_vivo' ? 'text-emerald-200' : 'text-slate-200'}`}>
                          <span className="relative flex h-2 w-2">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                          </span>
                          En vivo
                        </span>
                        <span className="mt-1 block text-[11px] leading-snug text-slate-500">
                          Muestra “va ganando” y actualiza el conteo automáticamente.
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPublicoModo('final')}
                        aria-pressed={publicoModo === 'final'}
                        className={`rounded-2xl border p-3.5 text-left transition ${
                          publicoModo === 'final'
                            ? 'border-gold-400/35 bg-gold-400/10'
                            : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className={`flex items-center gap-2 text-sm font-semibold ${publicoModo === 'final' ? 'text-gold-200' : 'text-slate-200'}`}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                            <path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4ZM5 5H3v2a4 4 0 0 0 4 4M19 5h2v2a4 4 0 0 1-4 4" />
                          </svg>
                          Resultado final
                        </span>
                        <span className="mt-1 block text-[11px] leading-snug text-slate-500">
                          Declara al ganador y lanza el confeti al abrir la pantalla.
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <Interruptor
                      etiqueta="Podio de los 3 primeros"
                      descripcion="Fotos, medallas y barras de los primeros lugares."
                      activo={mostrarPodio}
                      onCambiar={setMostrarPodio}
                    />
                    <Interruptor
                      etiqueta="Tabla de posiciones"
                      descripcion="Lista completa de candidatos con votos y porcentaje."
                      activo={mostrarCarrera}
                      onCambiar={setMostrarCarrera}
                    />
                    <Interruptor
                      etiqueta="Participación"
                      descripcion="Porcentaje de estudiantes que ya votaron."
                      activo={mostrarParticipacion}
                      onCambiar={setMostrarParticipacion}
                    />
                    <Interruptor
                      etiqueta="Voto en blanco"
                      descripcion="Muestra el conteo de votos en blanco."
                      activo={mostrarBlanco}
                      onCambiar={setMostrarBlanco}
                    />
                    <Interruptor
                      etiqueta="Confeti del ganador"
                      descripcion="Se activa cuando hay un ganador y la elección terminó."
                      activo={mostrarConfeti}
                      onCambiar={setMostrarConfeti}
                    />
                  </div>

                  <div>
                    <label htmlFor="config-mensaje-publico" className="mb-1 block text-xs text-slate-400">
                      Mensaje para el público
                      <span className="ml-2 text-[11px] text-slate-600">Opcional</span>
                    </label>
                    <textarea
                      id="config-mensaje-publico"
                      value={publicoMensaje}
                      onChange={(e) => setPublicoMensaje(e.target.value)}
                      maxLength={180}
                      rows={3}
                      className="w-full resize-none rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white backdrop-blur-md transition focus:border-gold-400/60 focus:outline-none focus:ring-2 focus:ring-gold-400/15"
                      placeholder="Ej. ¡Gracias por participar en esta elección!"
                    />
                    <p className="mt-1 text-right text-[11px] text-slate-600">{publicoMensaje.length}/180</p>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-500">
                    Los enlaces por mesa se generan en la sección «Mesas».
                  </p>
                  <button
                    type="submit"
                    disabled={guardando}
                    className="rounded-xl bg-linear-to-r from-blue-400 via-sky-400 to-blue-600 px-6 py-2.5 text-sm font-bold text-white shadow-[0_10px_30px_-12px_rgba(37,99,235,0.7)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {guardando ? 'Guardando…' : 'Guardar cambios'}
                  </button>
                </div>
              </form>
            </>
          )}

          {/* ===== PESTAÑA SEGURIDAD ===== */}
          {pestaniaActiva === 'seguridad' && (
            <>
              {/* Configuración de PIN */}
              <div className="rounded-3xl border border-white/10 bg-white/4 p-6 shadow-[0_24px_80px_-48px_rgba(0,0,0,0.95)] backdrop-blur-xl space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="h-px w-8 bg-linear-to-r from-amber-400/80 to-transparent" />
                    <h3 className="text-lg font-semibold text-white">PIN de seguridad</h3>
                  </div>
                  <p className="text-sm text-slate-400">
                    Segundo factor para acciones destructivas (aparte del login). Configúralo una sola vez.
                  </p>

                  {pinSeguridad === null ? (
                    <div className="rounded-2xl border border-amber-400/20 bg-amber-400/6 p-4 space-y-3">
                      <p className="text-sm text-amber-100/80">
                        Configura el PIN de seguridad (doble factor de seguridad) para las acciones destructivas.
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          autoComplete="off"
                          value={pinAccion}
                          onChange={(e) => setPinAccion(e.target.value.replace(/\D/g, ''))}
                          placeholder="PIN de seguridad"
                          className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-amber-400/60 focus:outline-none focus:ring-2 focus:ring-amber-500/15"
                        />
                        <button
                          type="button"
                          onClick={() => guardarPinSeguridad(pinAccion)}
                          className="rounded-xl bg-linear-to-r from-amber-400 via-amber-500 to-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
                        >
                          Configurar PIN
                        </button>
                      </div>
                      {errorPin && <p className="text-sm text-red-400">{errorPin}</p>}
                    </div>
                  ) : (
                    <>
                      <p className="text-sm text-emerald-400">
                        ✓ PIN de seguridad configurado (doble factor activo).
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          autoComplete="off"
                          value={pinAccion}
                          onChange={(e) => setPinAccion(e.target.value.replace(/\D/g, ''))}
                          placeholder="Cambiar PIN"
                          className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-amber-400/60 focus:outline-none focus:ring-2 focus:ring-amber-500/15"
                        />
                        <button
                          type="button"
                          onClick={() => guardarPinSeguridad(pinAccion)}
                          className="rounded-xl bg-linear-to-r from-amber-400 via-amber-500 to-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
                        >
                          Actualizar PIN
                        </button>
                      </div>
                      {errorPin && <p className="text-sm text-red-400">{errorPin}</p>}
                    </>
                  )}
              </div>
            </>
          )}

          {/* ===== PESTAÑA PELIGRO (ZONA PELIGROSA) ===== */}
          {pestaniaActiva === 'peligro' && (
            <>
              <div
                className="relative rounded-3xl border border-white/10 bg-white/4 p-6 shadow-[0_24px_80px_-48px_rgba(0,0,0,0.95)] backdrop-blur-xl space-y-4"
              >
                <div className="flex items-center gap-3">
                  <span className="h-px w-8 bg-linear-to-r from-red-400/80 to-transparent" />
                  <h3 className="text-lg font-semibold text-white">⚠️ Zona peligrosa</h3>
                </div>
                <p className="text-sm text-slate-400">
                  Estas acciones borran datos permanentemente. Requieren tu contraseña de administrador y el PIN de seguridad.
                </p>

                {zonaPeligroBloqueada && (
                  <div className="flex items-center gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/6 px-4 py-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-amber-400/25 bg-amber-400/10">
                      <img src={CANDADO_IMG} alt="" className="h-6 w-6 object-contain" />
                    </span>
                    <p className="text-xs text-amber-100/70">
                      Zona bloqueada: confirma tu identidad para habilitar las acciones de eliminación.
                    </p>
                  </div>
                )}

                {/* Cuando está bloqueado, mostrar formulario de desbloqueo debajo del candado */}
                {zonaPeligroBloqueada ? (
                  <div className="rounded-2xl border border-amber-400/20 bg-amber-400/6 p-6 space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor="zona-peligro-pin" className="mb-1 block text-xs text-slate-400">PIN de seguridad</label>
                        <input
                          id="zona-peligro-pin"
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          autoComplete="off"
                          value={zonaPeligroPin}
                          onChange={(e) => setZonaPeligroPin(e.target.value.replace(/\D/g, ''))}
                          placeholder="••••"
                          className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-amber-400/60 focus:outline-none focus:ring-2 focus:ring-amber-500/15"
                        />
                      </div>
                      <div>
                        <label htmlFor="zona-peligro-email" className="mb-1 block text-xs text-slate-400">Usuario</label>
                        <input
                          id="zona-peligro-email"
                          type="email"
                          autoComplete="username"
                          value={zonaPeligroEmail}
                          onChange={(e) => setZonaPeligroEmail(e.target.value)}
                          placeholder="admin@colegio.edu.pe"
                          className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/15"
                        />
                      </div>
                      <div>
                        <label htmlFor="zona-peligro-password" className="mb-1 block text-xs text-slate-400">Contraseña</label>
                        <PasswordInput
                          id="zona-peligro-password"
                          autoComplete="current-password"
                          value={zonaPeligroPassword}
                          onChange={(e) => setZonaPeligroPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-red-400/60 focus:outline-none focus:ring-2 focus:ring-red-500/15"
                        />
                      </div>
                    </div>

                    {errorZonaPeligro && <p className="text-sm text-red-400">{errorZonaPeligro}</p>}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cerrarDesbloqueo}
                        className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-400 transition hover:text-white"
                      >
                        Limpiar
                      </button>
                      <button
                        type="button"
                        onClick={() => void desbloquearZonaPeligro()}
                        disabled={zonaPeligroPin.length < 4 || zonaPeligroEmail.trim().length === 0 || zonaPeligroPassword.length === 0}
                        className="rounded-xl bg-linear-to-r from-amber-400 via-amber-500 to-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Desbloquear zona
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => { setEliminandoTodo('votos'); setPasswordEliminarTodo(''); setErrorEliminarTodo(null); setPinAccion('') }}
                        disabled={eliminandoTodoCargando}
                        className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
                          <span>Eliminar todos los votos</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">Vacía la tabla de votos</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEliminandoTodo('votantes'); setPasswordEliminarTodo(''); setErrorEliminarTodo(null); setPinAccion('') }}
                        disabled={eliminandoTodoCargando}
                        className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
                          <span>Eliminar todos los votantes</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">Borra todo el padrón</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEliminandoTodo('candidatos'); setPasswordEliminarTodo(''); setErrorEliminarTodo(null); setPinAccion('') }}
                        disabled={eliminandoTodoCargando}
                        className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
                          <span>Eliminar todos los candidatos</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">Borra las opciones y sus votos</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEliminandoTodo('mesas'); setPasswordEliminarTodo(''); setErrorEliminarTodo(null); setPinAccion('') }}
                        disabled={eliminandoTodoCargando}
                        className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
                          <span>Eliminar todas las mesas</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">Borra las mesas y sus votos</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEliminandoTodo('centro'); setPasswordEliminarTodo(''); setErrorEliminarTodo(null); setPinAccion('') }}
                        disabled={eliminandoTodoCargando}
                        className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left transition hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
                          <span>Restablecer centro educativo</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">Título, I.E y logo por defecto</p>
                      </button>
                    </div>

                    {/* Borrar TODO de todo */}
                    <div className="flex items-center gap-3">
                      <span className="h-px w-8 bg-linear-to-r from-red-400/80 to-transparent" />
                      <h4 className="text-base font-semibold text-white">Reinicio total del sistema</h4>
                    </div>
                    <p className="text-sm text-slate-400">
                      Borra votantes, candidatos, mesas, votos y restablece la configuración. No se puede deshacer.
                    </p>
                    <button
                      type="button"
                      onClick={() => { setConfirmandoBorrarTodo(true); setPasswordBorrarTodo(''); setErrorBorrarTodo(null); setPinAccion('') }}
                      disabled={borrandoTodo}
                      className="w-full rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-left transition hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <div className="flex items-center gap-2">
                        <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={1.8} />
                        <span>Reiniciar todo el sistema</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">Padrón, candidatos, mesas, votos y configuración</p>
                    </button>
                    {errorEliminarTodo && <p className="mt-3 text-sm text-red-400">{errorEliminarTodo}</p>}

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setZonaPeligroBloqueada(true)
                          cerrarDesbloqueo()
                        }}
                        className="rounded-xl border border-white/10 bg-white/4 px-4 py-2 text-xs font-medium text-slate-400 transition hover:bg-white/8 hover:text-white"
                      >
                        Bloquear zona de nuevo
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Posición del menú: disponible aunque falle la carga de la configuración */}
      {!cargando && pestaniaActiva === 'general' && (
        <div className="rounded-3xl border border-white/10 bg-white/4 p-6 shadow-[0_24px_80px_-48px_rgba(0,0,0,0.95)] backdrop-blur-xl space-y-4">
          <div className="flex items-center gap-3">
            <span className="h-px w-8 bg-linear-to-r from-blue-400/80 to-transparent" />
            <h3 className="text-lg font-semibold text-white">Menú</h3>
          </div>
          <p className="text-sm text-slate-400">
            Elige a qué lado aparece el menú de navegación. El cambio se guarda en este navegador.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {POSICIONES_MENU.map((posicion) => {
              const activa = posicionDock === posicion.value
              return (
                <button
                  key={posicion.value}
                  type="button"
                  onClick={() => onPosicionDockChange(posicion.value)}
                  aria-pressed={activa}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                    activa
                      ? 'border-blue-400/40 bg-blue-500/20 text-blue-200'
                      : 'border-white/10 bg-white/3 text-slate-400 hover:bg-white/6 hover:text-white'
                  }`}
                >
                  {posicion.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {confirmando !== null && (
        <AdminModal
          open={confirmando !== null}
          onClose={() => setConfirmando(null)}
          title={confirmando ? 'Abrir la elección' : 'Cerrar la elección'}
          description={
            confirmando
              ? 'Los kioscos con enlace válido podrán registrar votos de inmediato.'
              : 'Los kioscos dejarán de aceptar votos de inmediato. Esta acción no borra los votos ya registrados.'
          }
          confirmLabel={confirmando ? 'Abrir elección' : 'Cerrar elección'}
          confirmVariant={confirmando ? 'primary' : 'danger'}
          loading={cambiandoEstado}
          onConfirm={() => void cambiarEstado(confirmando)}
        />
      )}

      {eliminandoTodo && (
        <AdminModal
          open={eliminandoTodo !== null}
          onClose={cerrarEliminarTodo}
          title="Confirmar eliminación masiva"
          description={
            eliminandoTodo === 'votos'
              ? 'Se borrarán todos los votos registrados. Esta acción no se puede deshacer.'
              : eliminandoTodo === 'votantes'
              ? 'Se borrarán todos los votantes del padrón. Esta acción no se puede deshacer.'
              : eliminandoTodo === 'candidatos'
              ? 'Se borrarán todos los candidatos y sus votos asociados. Esta acción no se puede deshacer.'
              : eliminandoTodo === 'mesas'
              ? 'Se borrarán todas las mesas y sus votos asociados. Esta acción no se puede deshacer.'
              : 'Se restablecerán el título, el centro educativo y el logo a los valores por defecto.'
          }
          confirmLabel="Confirmar eliminación"
          confirmVariant="danger"
          loading={eliminandoTodoCargando}
          onConfirm={() => void ejecutarEliminarTodo()}
        >
          <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/6 px-3 py-2 text-xs text-amber-100/80">
            Para confirmar, escribe la contraseña de tu cuenta de administrador.
          </p>

          <label htmlFor="password-eliminar-todo" className="mt-4 mb-1 block text-xs text-slate-400">
            Contraseña
          </label>
          <PasswordInput
            id="password-eliminar-todo"
            autoComplete="current-password"
            value={passwordEliminarTodo}
            onChange={(e) => setPasswordEliminarTodo(e.target.value)}
            autoFocus
            disabled={eliminandoTodoCargando}
            className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-red-400/60 focus:outline-none focus:ring-2 focus:ring-red-500/15 disabled:opacity-60"
          />

          {errorEliminarTodo && <p className="mt-3 text-sm text-red-400">{errorEliminarTodo}</p>}

          <label htmlFor="pin-eliminar-todo" className="mt-4 mb-1 block text-xs text-slate-400">
            PIN de seguridad
          </label>
          <input
            id="pin-eliminar-todo"
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            value={pinAccion}
            onChange={(e) => setPinAccion(e.target.value.replace(/\D/g, ''))}
            disabled={eliminandoTodoCargando}
            className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-red-400/60 focus:outline-none focus:ring-2 focus:ring-red-500/15 disabled:opacity-60"
          />
        </AdminModal>
      )}

      {confirmandoBorrarTodo && (
        <AdminModal
          open={confirmandoBorrarTodo !== null}
          onClose={cerrarBorrarTodo}
          title="Reinicio total del sistema"
          description="Se eliminarán votantes, candidatos, mesas y votos. La configuración volverá a los valores por defecto. Esta acción no se puede deshacer."
          confirmLabel="Confirmar reinicio total"
          confirmVariant="danger"
          loading={borrandoTodo}
          onConfirm={() => void ejecutarBorrarTodo()}
        >
          <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/6 px-3 py-2 text-xs text-amber-100/80">
            Para confirmar, escribe la contraseña de tu cuenta de administrador.
          </p>

          <label htmlFor="password-borrar-todo" className="mt-4 mb-1 block text-xs text-slate-400">
            Contraseña
          </label>
          <PasswordInput
            id="password-borrar-todo"
            autoComplete="current-password"
            value={passwordBorrarTodo}
            onChange={(e) => setPasswordBorrarTodo(e.target.value)}
            autoFocus
            disabled={borrandoTodo}
            className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-red-400/60 focus:outline-none focus:ring-2 focus:ring-red-500/15 disabled:opacity-60"
          />

          {errorBorrarTodo && <p className="mt-3 text-sm text-red-400">{errorBorrarTodo}</p>}

          <label htmlFor="pin-borrar-todo" className="mt-4 mb-1 block text-xs text-slate-400">
            PIN de seguridad
          </label>
          <input
            id="pin-borrar-todo"
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            value={pinAccion}
            onChange={(e) => setPinAccion(e.target.value.replace(/\D/g, ''))}
            disabled={borrandoTodo}
            className="w-full rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-white backdrop-blur-md transition focus:border-red-400/60 focus:outline-none focus:ring-2 focus:ring-red-500/15 disabled:opacity-60"
          />
        </AdminModal>
      )}
    </RevealSection>
  )
}
