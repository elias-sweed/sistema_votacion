import { useEffect, useRef } from 'react'

type Props = {
  activo: boolean
  /** Cambia cuando hay un ganador nuevo para relanzar el efecto. */
  clave: string
  colores: string[]
}

type Particula = {
  x: number
  y: number
  vx: number
  vy: number
  ancho: number
  alto: number
  color: string
  rot: number
  velocidadRot: number
  vida: number
}

const DURACION_MS = 7200
const GRAVEDAD = 0.16
const ROCE = 0.994
const COLORES_EXTRA = ['#ffffff', '#fde68a', '#fbbf24', '#f59e0b']

function crearParticula(
  x: number,
  y: number,
  anguloMin: number,
  anguloMax: number,
  velocidadMin: number,
  velocidadMax: number,
  colores: string[]
): Particula {
  const angulo = (anguloMin + Math.random() * (anguloMax - anguloMin)) * (Math.PI / 180)
  const velocidad = velocidadMin + Math.random() * (velocidadMax - velocidadMin)
  return {
    x,
    y,
    vx: Math.cos(angulo) * velocidad,
    vy: Math.sin(angulo) * velocidad,
    ancho: 6 + Math.random() * 7,
    alto: 8 + Math.random() * 10,
    color: colores[Math.floor(Math.random() * colores.length)] ?? '#fbbf24',
    rot: Math.random() * Math.PI * 2,
    velocidadRot: (Math.random() - 0.5) * 0.28,
    vida: 0
  }
}

/**
 * Confeti ligero en canvas, sin dependencias. Se dibuja por encima de la
 * página, no captura clics y se desactiva con prefers-reduced-motion.
 */
export function ConfettiCelebracion({ activo, clave, colores }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const claveRef = useRef<string | null>(null)
  const coloresRef = useRef(colores)
  coloresRef.current = colores

  useEffect(() => {
    if (!activo) {
      claveRef.current = null
      return
    }
    if (claveRef.current === clave) return
    if (typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    claveRef.current = clave

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let ancho = window.innerWidth
    let alto = window.innerHeight

    const ajustar = () => {
      ancho = window.innerWidth
      alto = window.innerHeight
      canvas.width = Math.floor(ancho * dpr)
      canvas.height = Math.floor(alto * dpr)
      canvas.style.width = `${ancho}px`
      canvas.style.height = `${alto}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    ajustar()
    window.addEventListener('resize', ajustar)

    const paleta = coloresRef.current.length > 0
      ? [...coloresRef.current, ...COLORES_EXTRA]
      : COLORES_EXTRA
    const particulas: Particula[] = []

    // Dos ráfagas desde las esquinas inferiores y una lluvia central.
    for (let i = 0; i < 90; i += 1) {
      particulas.push(crearParticula(ancho * 0.04, alto * 0.92, -78, -32, 15, 24, paleta))
      particulas.push(crearParticula(ancho * 0.96, alto * 0.92, -148, -102, 15, 24, paleta))
    }
    for (let i = 0; i < 70; i += 1) {
      particulas.push(crearParticula(ancho * 0.5, alto * 0.18, 20, 160, 4, 11, paleta))
    }

    const inicio = performance.now()
    let frame = 0

    const dibujar = (ahora: number) => {
      const transcurrido = ahora - inicio
      ctx.clearRect(0, 0, ancho, alto)

      for (const p of particulas) {
        p.vx *= ROCE
        p.vy = p.vy * ROCE + GRAVEDAD
        p.x += p.vx
        p.y += p.vy
        p.rot += p.velocidadRot
        p.vida = transcurrido

        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.globalAlpha = transcurrido > DURACION_MS - 1200
          ? Math.max(0, (DURACION_MS - transcurrido) / 1200)
          : 1
        ctx.fillStyle = p.color
        ctx.fillRect(-p.ancho / 2, -p.alto / 2, p.ancho, p.alto)
        ctx.restore()
      }

      if (transcurrido < DURACION_MS) {
        frame = requestAnimationFrame(dibujar)
      } else {
        ctx.clearRect(0, 0, ancho, alto)
      }
    }

    frame = requestAnimationFrame(dibujar)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', ajustar)
      ctx.clearRect(0, 0, ancho, alto)
    }
  }, [activo, clave])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[80]"
    />
  )
}

export default ConfettiCelebracion
