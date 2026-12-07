import { ReactNode, CSSProperties, useEffect, useRef, useState } from 'react'

// Types from the original MagicBento component
type MagicBentoVisual = 'analytics' | 'dashboard' | 'collaboration' | 'automation' | 'integration' | 'security'

export type MagicBentoItem = {
  id?: string | number
  label?: string
  title?: string
  description?: string
  icon?: ReactNode
  image?: string
  visual?: MagicBentoVisual | ReactNode
  content?: ReactNode
  href?: string
  target?: string
  rel?: string
  onClick?: (event: React.MouseEvent<HTMLElement>) => void
  colSpan?: number
  rowSpan?: number
}

export type MagicBentoProps = {
  items?: MagicBentoItem[]
  columns?: number
  rowHeight?: number
  gap?: number
  radius?: number
  theme?: 'dark' | 'light'
  glowColor?: string
  textAutoHide?: boolean
  enableBorderGlow?: boolean
  enableSpotlight?: boolean
  spotlightRadius?: number
  enableStars?: boolean
  particleCount?: number
  enableTilt?: boolean
  enableMagnetism?: boolean
  clickEffect?: boolean
  intro?: boolean
  disableAnimations?: boolean
  onItemClick?: (item: MagicBentoItem, index: number) => void
  className?: string
  style?: CSSProperties
}

// Estado interno del componente
interface CardState {
  hot: number
  rx: number
  ry: number
  tx: number
  ty: number
  vrx: number
  vry: number
  vtx: number
  vty: number
  press: number
  vpress: number
  stars: number
  particles: any[] | null
  active: boolean
  drawn?: boolean
  written: Record<string, string>
}

const FALLOFF = [1, 0.973, 0.837, 0.593, 0.317, 0.104, 0.009]

// Tema por defecto (dark)
const THEMES = {
  dark: {
    '--mb-surface': 'linear-gradient(180deg, #1a1820 0%, #121116 100%)',
    '--mb-edge': 'rgba(255, 255, 255, 0.07)',
    '--mb-highlight': 'rgba(255, 255, 255, 0.06)',
    '--mb-shadow': '0 24px 48px -28px rgba(0, 0, 0, 0.85), 0 8px 18px -12px rgba(0, 0, 0, 0.6)',
    '--mb-tile': 'linear-gradient(180deg, #3a3644 0%, #27242f 100%)',
    '--mb-tile-edge': 'rgba(255, 255, 255, 0.07)',
    '--mb-tile-highlight': 'rgba(255, 255, 255, 0.12)',
    '--mb-tile-shadow': '0 4px 10px -4px rgba(0, 0, 0, 0.7)',
    '--mb-well': 'rgba(255, 255, 255, 0.03)',
    '--mb-well-edge': 'rgba(255, 255, 255, 0.06)',
    '--mb-ink': '#f4f4f5',
    '--mb-muted': 'rgba(244, 244, 245, 0.6)',
    '--mb-faint': 'rgba(244, 244, 245, 0.3)',
    '--mb-line': 'rgba(244, 244, 245, 0.1)',
    '--mb-secondary': '#a1a1aa',
    '--mb-secondary-ink': '#121016',
    '--mb-cursor-stroke': 'rgba(18, 16, 22, 0.9)',
    '--mb-ring': 'rgba(18, 16, 22, 0.85)',
    '--mb-focus': 'rgba(244, 244, 245, 0.5)',
    '--mb-glow-alpha': 0.85,
    '--mb-spot-alpha': 0.07
  },
  light: {
    '--mb-surface': 'linear-gradient(180deg, #ffffff 0%, #f7f7f9 100%)',
    '--mb-edge': 'rgba(24, 24, 27, 0.08)',
    '--mb-highlight': 'rgba(255, 255, 255, 1)',
    '--mb-shadow': '0 24px 48px -30px rgba(24, 24, 27, 0.28), 0 8px 18px -14px rgba(24, 24, 27, 0.16)',
    '--mb-tile': 'linear-gradient(180deg, #ffffff 0%, #f6f6f8 100%)',
    '--mb-tile-edge': 'rgba(24, 24, 27, 0.08)',
    '--mb-tile-highlight': 'rgba(255, 255, 255, 1)',
    '--mb-tile-shadow': '0 4px 10px -5px rgba(24, 24, 27, 0.22)',
    '--mb-well': 'rgba(24, 24, 27, 0.025)',
    '--mb-well-edge': 'rgba(24, 24, 27, 0.06)',
    '--mb-ink': '#18181b',
    '--mb-muted': 'rgba(24, 24, 27, 0.6)',
    '--mb-faint': 'rgba(24, 24, 27, 0.3)',
    '--mb-line': 'rgba(24, 24, 27, 0.08)',
    '--mb-secondary': '#71717a',
    '--mb-secondary-ink': '#ffffff',
    '--mb-cursor-stroke': '#ffffff',
    '--mb-ring': '#ffffff',
    '--mb-focus': 'rgba(24, 24, 27, 0.4)',
    '--mb-glow-alpha': 0.5,
    '--mb-spot-alpha': 0.035
  }
}

// Colores de tinta (para contraste)
const INK: Record<'dark' | 'light', number[]> = { dark: [244, 244, 245], light: [24, 24, 27] }

// Configuraciones mínimas
const MIN_CELL = 150
const MIN_PAIR = 200
const STAGGER = 80

const ROOT_CLASS =
  'magic-bento relative box-grid w-full [grid-auto-flow:row_dense] text-[color:var(--mb-ink)]'
const CELL_CLASS = 'magic-bento__cell relative min-h-0 min-w-0 [--mb-delay:0ms]'
const CARD_CLASS =
  'magic-bento__card relative box-border isolate flex h-full w-full select-none flex-col overflow-hidden rounded-[var(--mb-radius)] text-[color:var(--mb-ink)] no-underline outline-none [background:var(--mb-surface)] [box-shadow:var(--mb-shadow)] [transform:perspective(900px)_translate3d(var(--mb-tx,0px),var(--mb-ty,0px),0)_rotateX(var(--mb-rx,0deg))_rotateY(var(--mb-ry,0deg))_scale(var(--mb-press,1))] data-[clickable]:cursor-pointer focus-visible:[box-shadow:var(--mb-focus)]'
const IMAGE_CLASS = 'pointer-events-none absolute inset-0 z-0 h-full w-full object-cover'
const SCRIM_CLASS = 'pointer-events-none absolute inset-0 z-0'
const LIGHT_CLASS = 'pointer-events-none absolute inset-0 z-[1] rounded-[inherit]'
const RIM_CLASS =
  'pointer-events-none absolute inset-0 z-[3] rounded-[inherit] [box-shadow:inset_0_0_0_1px_var(--mb-edge),inset_0_1px_0_var(--mb-highlight)]'
const BORDER_CLASS = 'pointer-events-none absolute inset-0 z-[4] box-border rounded-[inherit] p-px'
const CONTENT_CLASS = 'relative z-[2] box-border flex min-h-0 flex-1 flex-col gap-3 p-[var(--mb-pad)]'
const HEADER_CLASS =
  'flex min-w-0 items-center gap-2 text-[12px] leading-4 font-medium text-[color:var(--mb-muted)] [[data-image]_&]:text-[rgba(244,244,245,0.72)]'
const ICON_CLASS =
  'grid h-4 w-4 flex-none place-items-center text-[color:var(--mb-ink)] [[data-image]_&]:text-[#f4f4f5]'
const LABEL_CLASS = 'overflow-hidden text-ellipsis whitespace-nowrap'
const VISUAL_CLASS = 'relative flex min-h-0 flex-1 flex-col justify-center [container-type:size]'
const TEXT_CLASS = 'mt-auto flex flex-col gap-1'
const TITLE_CLASS =
  'm-0 text-[15px] leading-5 font-semibold tracking-[-0.01em] text-[color:var(--mb-ink)] [[data-image]_&]:text-[#f4f4f5] [[data-autohide]_&]:line-clamp-1'
const DESCRIPTION_CLASS =
  'm-0 text-[13px] leading-[1.45] text-[color:var(--mb-muted)] [[data-image]_&]:text-[rgba(244,244,245,0.72)] [[data-autohide]_&]:line-clamp-2'

export default function MagicBento({
  items = [],
  columns = 4,
  rowHeight = 200,
  gap = 12,
  radius = 20,
  theme = 'dark',
  glowColor,
  textAutoHide = true,
  enableBorderGlow = true,
  enableSpotlight = true,
  spotlightRadius = 300,
  enableStars = false,
  particleCount = 24,
  enableTilt = false,
  enableMagnetism = false,
  clickEffect = true,
  intro = true,
  disableAnimations = false,
  onItemClick,
  className,
  style
}: MagicBentoProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const cellRefs = useRef<(HTMLDivElement | null)[]>([])
  const [cols, setCols] = useState(Math.max(1, columns))

  // Paleta de colores
  const palette = theme === 'light' ? 'light' : 'dark'
  const glow = glowColor ? glowColor : INK[palette]
  const accent = glow

  // Variables CSS
  const vars = (values: Record<string, string | number>) => values as CSSProperties

  const parseRgb = (value?: string | null): number[] | null => {
    if (!value) return null
    const text = String(value).trim()
    const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
    if (hex) {
      const full = hex[1].length === 3 ? hex[1].replace(/./g, digit => digit + digit) : hex[1]
      return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16))
    }
    const numbers = text.match(/[\d.]+/g)
    if (numbers && numbers.length >= 3 && /^(rgba?\(|[\d.\s,]+$)/i.test(text)) {
      return numbers.slice(0, 3).map(channel => Math.round(parseFloat(channel)))
    }
    return null
  }

  const inkFor = (rgb: number[]) => {
    const [r, g, b] = rgb.map(channel => channel / 255)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#121016' : '#ffffff'
  }

  // Configurar variables CSS al montar
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const rgbGlow = parseRgb(glowColor ?? `rgb(${INK[palette].join(',')})`)
    const rgbAccent = parseRgb(glowColor ?? `rgb(${INK[palette].join(',')})`)

    if (root.style) {
      root.style.setProperty('--mb-glow-rgb', rgbGlow ? rgbGlow.join(', ') : 'var(--mb-glow-rgb)')
      root.style.setProperty('--mb-accent-rgb', rgbAccent ? rgbAccent.join(', ') : 'var(--mb-accent-rgb)')
      root.style.setProperty('--mb-accent-ink', inkFor(rgbAccent ?? INK[palette]))
      root.style.setProperty('--mb-radius', `${radius}px`)
      root.style.setProperty('--mb-inner-radius', `${Math.round(radius * 0.5)}px`)
      root.style.setProperty('--mb-pad', `${Math.round(radius * 0.85)}px`)
      root.style.setProperty('--mb-spot-size', `${spotlightRadius}px`)
      root.style.setProperty('--mb-border-size', `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`)
    }
  }, [glowColor, radius, spotlightRadius, theme])

  // Configurar columnas basadas en el ancho disponible
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const count = items.length
    const width = root.clientWidth || 400
    const cellWidth = (width - gap * (columns - 1)) / columns
    const nextCols = cellWidth >= MIN_CELL ? columns : columns >= 2 && (width - gap) / 2 >= MIN_PAIR ? 2 : 1

    setCols(nextCols)
  }, [items.length, gap, columns])

  // Renderizar celdas
  const renderCells = () => {
    const totalItems = items.length
    const span = Math.max(1, cols)

    return items.map((item, index) => {
      const entry = item || {}
      const clickable = Boolean(entry.href || entry.onClick || onItemClick)
      const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        entry.onClick?.(event)
        onItemClick?.(entry, index)
      }

      // Determinar colspan y rowspan
      const effectiveColSpan = Math.min(span, Math.max(1, Math.round(entry.colSpan ?? 1)))
      const effectiveRowSpan = Math.max(1, Math.round(entry.rowSpan ?? 1))

      return (
        <div
          key={entry.id ?? index}
          ref={(element: HTMLDivElement | null) => {
            cellRefs.current[index] = element
          }}
          className={CELL_CLASS}
          style={{
            gridColumn: `span ${effectiveColSpan}`,
            gridRow: `span ${effectiveRowSpan}`
          }}
        >
          {entry.href ? (
            <a href={entry.href} target={entry.target} rel={entry.rel} onClick={handleClick}>
              {renderCardContent(entry)}
            </a>
          ) : (
            <div
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              onClick={handleClick}
              aria-label={entry.title ?? undefined}
            >
              {renderCardContent(entry)}
            </div>
          )}
        </div>
      )
    })
  }

  // Renderizar contenido de la tarjeta
  const renderCardContent = (entry: MagicBentoItem) => {
    const { icon, image, title, description, visual, content, ...props } = entry

    // Componente visual si se especifica
    let visualElement: ReactNode = null
    if (visual && typeof visual === 'string') {
      // En un caso real, aquí renderizaríamos los visuales predefinidos
      // Por ahora, mostramos el título y descripción
      visualElement = null
    } else if (visual && typeof visual !== 'string') {
      visualElement = visual
    }

    return (
      <div className="p-4">
        {image && <img src={image} alt={title || ''} className="w-full h-40 object-cover rounded mb-3" />}
        {title || description || visualElement || icon || entry.label || (
          <div>
            {entry.icon && <div className="text-center mb-2">{entry.icon}</div>}
            {title && <p className="text-sm font-medium truncate">{title}</p>}
            {description && <p className="text-xs text-slate-400 truncate">{description}</p>}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      ref={rootRef}
      className={`${ROOT_CLASS} ${className}`.trim()}
      style={{
        ...vars({
          ...THEMES[palette],
          '--mb-glow-rgb': glow ? glow.join(', ') : 'var(--mb-glow-rgb)',
          '--mb-accent-rgb': accent ? accent.join(', ') : 'var(--mb-accent-rgb)',
          '--mb-accent-ink': inkFor(accent ?? INK[palette]),
          '--mb-radius': `${radius}px`,
          '--mb-inner-radius': `${Math.round(radius * 0.5)}px`,
          '--mb-pad': `${Math.round(radius * 0.85)}px`,
          '--mb-spot-size': `${spotlightRadius}px`,
          '--mb-border-size': `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`,
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridAutoRows: `${rowHeight}px`,
          gap: `${gap}px`
        }),
        ...style
      }
    >
      <style>{`
        .magic-bento * { box-sizing: border-box }
        .magic-bento__cell { opacity: 0 }
        .magic-bento[data-intro] .magic-bento__cell { opacity: 0; transform: translateY(8px) }
        .magic-bento[data-intro] .magic-bento__cell[data-state='in'] { opacity: 1; transform: none; transition: opacity 300ms ease var(--mb-delay), transform 500ms cubic-bezier(0.22,1,0.36,1) var(--mb-delay) }
        .magic-bento__card { background: var(--mb-surface); border-radius: var(--mb-radius) }
        .magic-bento__card[data-clickable]:hover { background: var(--mb-surface) }
        .magic-bento__image { width: 100%; height: 120px; object-fit: cover; border-radius: calc(var(--mb-radius) - 8px) }
        .magic-bento__title { font-size: 14px; font-weight: 500; margin: 8px 0 4px }
        .magic-bento__description { font-size: 12px; color: var(--mb-muted); margin-bottom: 8px }
      `}</style>
      <div className="relative">
        {renderCells()}
      </div>
    </div>
  )
}

// Exportar types para uso externo
export type { MagicBentoItem, MagicBentoProps }