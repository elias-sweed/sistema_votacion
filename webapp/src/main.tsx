import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import { ErrorBoundary } from './components/ui/ErrorBoundary'

// Logs con prefijo para encontrar fallos rápido en la consola del navegador.
window.addEventListener('error', (evento) => {
  console.error('[sistema-votacion] Error global:', evento.error ?? evento.message)
})
window.addEventListener('unhandledrejection', (evento) => {
  console.error('[sistema-votacion] Promesa no manejada:', evento.reason)
})

// ===================== BLOQUEO KIOSK =====================
// Evita que el niño salga de la aplicación con atajos de teclado
// o cierre accidentalmente la pestaña/ventana.
function bloquearSalidaKiosk() {
  const teclasProhibidas = new Set(['F4', 'F11', 'Escape'])

  document.addEventListener('keydown', (e) => {
    const key = e.key

    // F4 - cierre de ventana (Alt+F4)
    if (key === 'F4') {
      e.preventDefault()
      return
    }

    // F11 - salir modo pantalla completa
    if (key === 'F11') {
      e.preventDefault()
      return
    }

    // Escape - cerrar modales/menús
    if (key === 'Escape') {
      e.preventDefault()
      return
    }
  })
}

// Evita clic derecho y menú contextual
document.addEventListener('contextmenu', (e) => e.preventDefault())

// Ejecutar bloqueo al cargar
bloquearSalidaKiosk()

// ===================== Fine-tune PWA =====================
// El service worker solo precachea el shell (HTML, JS, CSS, fuentes e iconos).
// No se cachean consultas a Supabase ni votos: el kiosco siempre vota online.
if (import.meta.env.PROD) {
  registerSW({ immediate: true })
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <StrictMode>
      <App />
    </StrictMode>
  </ErrorBoundary>,
)