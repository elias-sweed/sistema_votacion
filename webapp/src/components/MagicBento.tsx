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

// Configuraciones mínimas
const MIN_CELL = 150
const MIN_PAIR = 200
const STAGGER = 80

const ROOT_CLASS =
  'magic-bento relative box-border w-full [grid-auto-flow:row_dense] text-[color:var(--mb-ink)]'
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

// Style constant - placed at top level for hoisting
const STYLE = `
.magic-bento{--mb-spring:cubic-bezier(0.34, 1.4, 0.64, 1)}
@supports (transition-timing-function: linear(0,1)){.magic-bento{--mb-spring: linear( 0,0.0603,0.2033,0.2033,0.5633,0.7258,0.8584,0.9574,1.0242,1.0634,1.0809,1.0828,1.0747,1.0613,1.046,1.0313,1.0186,1.0085,1.0012,0.9965,0.994,0.9931,0.9933,0.9941,0.9953,0.9966,0.9978,0.9988,1 )}}
.magic-bento[data-intro] .magic-bento__cell{opacity: 0;transform: translate3d(0,16px,0) scale(0.97)}
.magic-bento[data-intro] .magic-bento__cell[data-state='in']{opacity: 1;transform: none;transition: opacity 420ms cubic-bezier(0.22,1,0.36,1) var(--mb-delay),transform 760ms var(--mb-spring) var(--mb-delay)}
@container (max-height: 78px){.magic-bento__setting ~ .magic-bento__setting{display: none}}
@container (max-height: 60px){.magic-bento__hub{display: none}}
@container (max-height: 38px){.magic-bento__shield,.magic-bento__chart,.magic-bento__bars{visibility: hidden}}
.magic-bento__switch{position: relative;width: 26px;height: 16px;flex: none;margin-left: auto;border-radius: 8px;background: rgb(var(--mb-accent-rgb));transition: background-color 220ms ease}
.magic-bento__switch::after{content: '';position: absolute;top: 2px;left: 2px;width: 12px;height: 12px;border-radius: 50%;background: var(--mb-accent-ink);box-shadow: 0 1px 2px rgba(0,0,0,0.3);transform: translateX(10px);transition: transform 320ms var(--mb-spring)}
.magic-bento__switch[data-off]{background: var(--mb-line)}
.magic-bento__switch[data-off]::after{background: var(--mb-ink);transform: none}
.magic-bento[data-motion] .magic-bento__chart-line{stroke-dasharray: 1;animation: magic-bento-draw 1100ms cubic-bezier(0.65,0,0.35,1) calc(var(--mb-delay) + 220ms) both paused}
.magic-bento[data-motion] .magic-bento__chart-area{animation: magic-bento-fade 700ms ease calc(var(--mb-delay) + 700ms) both paused}
.magic-bento[data-motion] .magic-bento__bar{animation: magic-bento-grow 760ms var(--mb-spring) calc(var(--mb-delay) + 200ms + var(--i) * 55ms) both paused}
.magic-bento[data-motion] .magic-bento__cursor{animation: magic-bento-pop 420ms var(--mb-spring) calc(var(--mb-delay) + 600ms + var(--i) * 160ms) both paused,var(--path) 9s ease-in-out calc(var(--i) * -3s) infinite paused}
.magic-bento[data-motion] .magic-bento__selection{animation: magic-bento-select 900ms cubic-bezier(0.65,0,0.35,1) calc(var(--mb-delay) + 760ms) both paused}
.magic-bento[data-motion] .magic-bento__caret{animation: magic-bento-blink 1.1s steps(1) infinite paused}
.magic-bento[data-motion] .magic-bento__pending{animation: magic-bento-wait 1ms linear calc(var(--mb-delay) + 360ms + var(--i) * 520ms) both paused}
.magic-bento[data-motion] .magic-bento__spinner{animation: magic-bento-run 520ms linear calc(var(--mb-delay) + 360ms + var(--i) * 520ms) both paused,magic-bento-spin 700ms linear infinite paused}
.magic-bento[data-motion] .magic-bento__done{animation: magic-bento-check 420ms var(--mb-spring) calc(var(--mb-delay) + 880ms + var(--i) * 520ms) both paused}
.magic-bento[data-motion] .magic-bento__step-time{animation: magic-bento-fade 300ms ease calc(var(--mb-delay) + 880ms + var(--i) * 520ms) both paused}
.magic-bento[data-motion] .magic-bento__rail-fill{animation: magic-bento-rail calc(var(--n) * 520ms) linear calc(var(--mb-delay) + 360ms) both paused}
.magic-bento[data-motion] .magic-bento__hub-node{animation: magic-bento-pop 520ms var(--mb-spring) calc(var(--mb-delay) + 200ms + var(--i) * 70ms) both paused}
.magic-bento[data-motion] .magic-bento__hub-links line{stroke-dasharray: 1;animation: magic-bento-draw 700ms cubic-bezier(0.65,0,0.35,1) calc(var(--mb-delay) + 360ms) both paused}
.magic-bento[data-motion] .magic-bento__card[data-active] .magic-bento__packet{animation: magic-bento-packet 1.8s cubic-bezier(0.45,0,0.55,1) infinite}
.magic-bento[data-motion] .magic-bento__switch{animation: magic-bento-switch-track 420ms ease calc(var(--mb-delay) + 520ms + var(--i) * 200ms) both paused}
.magic-bento[data-motion] .magic-bento__switch::after{animation: magic-bento-switch-knob 520ms var(--mb-spring) calc(var(--mb-delay) + 520ms + var(--i) * 200ms) both paused}
.magic-bento[data-motion] .magic-bento__switch[data-off],.magic-bento[data-motion] .magic-bento__switch[data-off]::after{animation: none}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] :is( .magic-bento__chart-line,.magic-bento__chart-area,.magic-bento__bar,.magic-bento__selection,.magic-bento__pending,.magic-bento__spinner,.magic-bento__done,.magic-bento__step-time,.magic-bento__rail-fill,.magic-bento__hub-node,.magic-bento__hub-links line,.magic-bento__switch ){animation-play-state: running}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__switch::after{animation-play-state: running}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__cursor{animation-play-state: running,paused}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__card[data-active] .magic-bento__cursor{animation-play-state: running,running}
.magic-bento[data-motion] .magic-bento__card[data-active] .magic-bento__caret{animation-play-state: running}
.magic-bento[data-motion] .magic-bento__cell[data-state='in'] .magic-bento__spinner{animation-play-state: running,running}
@keyframes magic-bento-draw{from{stroke-dashoffset: 1}to{stroke-dashoffset: 0}}
@keyframes magic-bento-fade{from{opacity: 0}to{opacity: 1}}
@keyframes magic-bento-grow{from{transform: scaleY(0)}to{transform: scaleY(1)}}
@keyframes magic-bento-pop{from{opacity: 0;scale: 0.6}to{opacity: 1;scale: 1}}
@keyframes magic-bento-select{from{clip-path: inset(0 100% 0 0)}to{clip-path: inset(0 0 0 0)}}
@keyframes magic-bento-blink{0%{opacity: 1}50%{opacity: 0}}
@keyframes magic-bento-wait{from{opacity: 1}to{opacity: 0}}
@keyframes magic-bento-run{0%{opacity: 0}1%,92%{opacity: 1}100%{opacity: 0}}
@keyframes magic-bento-spin{to{rotate: 360deg}}
@keyframes magic-bento-check{from{opacity: 0;scale: 0.4}to{opacity: 1;scale: 1}}
@keyframes magic-bento-rail{from{transform: scaleY(0)}to{transform: scaleY(1)}}
@keyframes magic-bento-packet{0%{top: var(--y);left: var(--x);opacity: 0}15%{opacity: 1}80%{opacity: 1}100%{top: 50%;left: 50%;opacity: 0}}
@keyframes magic-bento-switch-track{from{background-color: var(--mb-line)}to{background-color: rgb(var(--mb-accent-rgb))}}
@keyframes magic-bento-switch-knob{from{background: var(--mb-ink);transform: none}to{background: var(--mb-accent-ink);transform: translateX(10px)}}
@keyframes magic-bento-path-a{0%,100%{translate: 0 0}30%{translate: 46px -18px}62%{translate: 12px 26px}}
@keyframes magic-bento-path-b{0%,100%{translate: 0 0}35%{translate: -40px 14px}70%{translate: -8px -22px}}
`

// MagicBento component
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

  // Configurar variables CSS al montar
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const rgbGlow = glow ? (glow.constructor === String ? null : glow) : null
    const rgbAccent = glow ? (glow.constructor === String ? null : glow) : null

    if (root.style) {
      if (rgbGlow) {
        root.style.setProperty('--mb-glow-rgb', rgbGlow.join(', '))
      }
      if (rgbAccent) {
        root.style.setProperty('--mb-accent-rgb', rgbAccent.join(', '))
      }
      if (accent !== null && inkFor(accent) !== undefined) {
        root.style.setProperty('--mb-accent-ink', inkFor(accent))
      }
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

  // Ink color function
  const inkFor = (rgb: number[]) => {
    const [r, g, b] = rgb.map(channel => channel / 255)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#121016' : '#ffffff'
  }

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
    const { icon, image, title, description, visual, content, ...props } = entry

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
        ...(
          palette === 'dark'
            ? {
                '--mb-glow-rgb': glow ? glow.join(', ') : 'var(--mb-glow-rgb)',
                '--mb-accent-rgb': accent ? accent.join(', ') : 'var(--mb-accent-rgb)',
                '--mb-accent-ink': inkFor(accent ?? INK.dark),
                '--mb-radius': `${radius}px`,
                '--mb-inner-radius': `${Math.round(radius * 0.5)}px`,
                '--mb-pad': `${Math.round(radius * 0.85)}px`,
                '--mb-spot-size': `${spotlightRadius}px`,
                '--mb-border-size': `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridAutoRows: `${rowHeight}px`,
                gap: `${gap}px`
              }
            : palette === 'light'
            ? {
                '--mb-glow-rgb': glow ? glow.join(', ') : 'var(--mb-glow-rgb)',
                '--mb-accent-rgb': accent ? accent.join(', ') : 'var(--mb-accent-rgb)',
                '--mb-accent-ink': inkFor(accent ?? INK.light),
                '--mb-radius': `${radius}px`,
                '--mb-inner-radius': `${Math.round(radius * 0.5)}px`,
                '--mb-pad': `${Math.round(radius * 0.85)}px`,
                '--mb-spot-size': `${spotlightRadius}px`,
                '--mb-border-size': `${Math.round(Math.max(40, spotlightRadius) * 0.75)}px`,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridAutoRows: `${rowHeight}px`,
                gap: `${gap}px`
              }
            : {}
        ),
        ...style
      }}
    >
      {renderCells()}
    </div>
  )
}

// Exportar types para uso externo
export type { MagicBentoItem, MagicBentoProps }