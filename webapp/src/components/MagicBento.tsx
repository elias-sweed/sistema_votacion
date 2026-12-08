import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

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

// Configuraciones mínimas
const MIN_CELL = 150
const MIN_PAIR = 200
const INK = { dark: [10, 16, 22], light: [244, 244, 245] }

const ROOT_CLASS =
  'magic-bento relative box-border w-full [grid-auto-flow:row-dense] text-[color:var(--mb-ink)]'
const CELL_CLASS = 'magic-bento__cell relative min-h-0 min-w-0 [--mb-delay:0ms]'

// MagicBento component
export default function MagicBento({
  items = [],
  columns = 4,
  rowHeight = 200,
  gap = 12,
  radius = 20,
  theme = 'dark',
  spotlightRadius = 300,
  onItemClick,
  className,
  style
}: MagicBentoProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const cellRefs = useRef<(HTMLDivElement | null)[]>([])
  const [cols, setCols] = useState(Math.max(1, columns))

  const palette = theme === 'light' ? 'light' : 'dark'
  const glow = INK[palette]

  const inkFor = (rgb: number[]) => {
    const [r, g, b] = rgb.map(channel => channel / 255)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#121016' : '#ffffff'
  }

  // Configurar variables CSS al montar
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    root.style.setProperty('--mb-glow-rgb', glow.join(', '))
    root.style.setProperty('--mb-accent-rgb', glow.join(', '))
    root.style.setProperty('--mb-accent-ink', inkFor(glow))
    root.style.setProperty('--mb-radius', `${radius}px`)
    root.style.setProperty('--mb-inner-radius', `${Math.round(radius * 0.5)}px`)
    root.style.setProperty('--mb-pad', `${Math.round(radius * 0.85)}px`)
    root.style.setProperty('--mb-spot-size', `${spotlightRadius}px`)
    root.style.setProperty('--mb-border-size', `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`)
  }, [glow, radius, spotlightRadius, theme])

  // Configurar columnas basadas en el ancho disponible
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const width = root.clientWidth || 400
    const cellWidth = (width - gap * (columns - 1)) / columns
    const nextCols = cellWidth >= MIN_CELL ? columns : columns >= 2 && (width - gap) / 2 >= MIN_PAIR ? 2 : 1

    setCols(nextCols)
  }, [items.length, gap, columns])

  // Renderizar celdas
  const renderCells = () => {
    const span = Math.max(1, cols)
    return items.map((item, index) => {
      const entry = item || {}
      const clickable = Boolean(entry.href || entry.onClick || onItemClick)
      const handleClick = (event: React.MouseEvent<HTMLElement>) => {
        entry.onClick?.(event)
        onItemClick?.(entry, index)
      }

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
    const { icon, image, title, description, visual } = entry

    let visualElement: ReactNode = null
    if (visual && typeof visual === 'string') {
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
        ...(palette === 'dark'
          ? {
              '--mb-glow-rgb': glow.join(', '),
              '--mb-accent-rgb': glow.join(', '),
              '--mb-accent-ink': inkFor(glow),
              '--mb-radius': `${radius}px`,
              '--mb-inner-radius': `${Math.round(radius * 0.5)}px`,
              '--mb-pad': `${Math.round(radius * 0.85)}px`,
              '--mb-spot-size': `${spotlightRadius}px`,
              '--mb-border-size': `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`,
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridAutoRows: `${rowHeight}px`,
              gap: `${gap}px`
            }
          : {
              '--mb-glow-rgb': INK.light.join(', '),
              '--mb-accent-rgb': INK.light.join(', '),
              '--mb-accent-ink': inkFor(INK.light),
              '--mb-radius': `${radius}px`,
              '--mb-inner-radius': `${Math.round(radius * 0.5)}px`,
              '--mb-pad': `${Math.round(radius * 0.85)}px`,
              '--mb-spot-size': `${spotlightRadius}px`,
              '--mb-border-size': `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`,
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridAutoRows: `${rowHeight}px`,
              gap: `${gap}px`
            }
        ),
        ...style
      }}
    >
      {renderCells()}
    </div>
  )
}
