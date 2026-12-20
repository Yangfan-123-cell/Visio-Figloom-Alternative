import { tr } from './i18n'
import { Check, ChevronDown } from 'lucide-react'
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { parseHex, toHex, toHSV, toRGB, type HSV, type RGB } from './color'
import './color-picker.css'

type Props = {
  value: string
  set: (value: string) => void
  label: string
  transparent?: boolean
  disabled?: boolean
  compact?: boolean
}

// 各列色相一致，浅色用于填充，中间色用于描边，深色用于文字。
const presets = [
  'ffffff fff1f0 fff1e3 fff9dd eef9e4 e5f9f4 e4f8ff eff6ff f6f1ff fff0f7',
  'e3e7eb ffd9df ffebca fff0a8 d9efc5 ccf3e9 c3eeff e2efff dedbfc f9d7ed',
  'bac3cf ffaeb0 ffc789 ffdf71 b1e29b 89e2d2 86d6f7 acceff c8b6f4 f4a8d5',
  '78869b f97878 fca458 fac53e 7fca68 42c6ae 41b8e7 6da7ee ac89eb e77bbd',
  '475569 dd5353 e78b33 dba50e 50a542 049d88 1d91c0 4284d4 8a62c1 c8539a',
  '1e293b b52838 a45313 9a7108 317527 007469 086989 235fae 623f92 9d306d',
  '000000 78152b 73310b 664707 1a501a 00493f 0c435a 173c6a 402662 651445',
].flatMap((row) => row.split(' ').map((hex) => `#${hex}`))

function Chip({ value }: { value: string }) {
  return (
    <span
      className={value === 'none' ? 'cp-chip cp-none' : 'cp-chip'}
      style={{ backgroundColor: value === 'none' ? undefined : value }}
    />
  )
}

type PanelProps = Props & { trigger: RefObject<HTMLButtonElement | null>; close: () => void }

function Panel({ value, label, set, transparent, close, trigger }: PanelProps) {
  const panel = useRef<HTMLDialogElement>(null)
  const [hsv, update] = useState(() => toHSV(parseHex(value) ?? [255, 255, 255]))
  const [changed, markChanged] = useState(false)
  const [input, edit] = useState<{ index: number; text: string; invalid: boolean }>()
  const rgb = toRGB(hsv)
  const hex = toHex(rgb)
  const current = value === 'none' && !changed ? 'none' : hex

  useLayoutEffect(() => {
    const popup = panel.current
    const button = trigger.current
    if (!popup || !button) return
    function position() {
      if (!popup || !button) return
      const rect = button.getBoundingClientRect()
      const { offsetWidth: w, offsetHeight: h } = popup
      const below = rect.bottom + 6
      const top =
        below + h > innerHeight - 8 && rect.top > innerHeight - rect.bottom ? rect.top - h - 6 : below
      popup.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - w - 8))}px`
      popup.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !popup?.contains(event.target) && !button?.contains(event.target))
        close()
    }
    position()
    popup.querySelector<HTMLButtonElement>('.cp-presets [tabindex="0"]')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(position)
    observer.observe(popup)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('focusin', outside, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('focusin', outside, true)
    }
  }, [close, trigger])

  function dismiss() {
    close()
    trigger.current?.focus({ preventScroll: true })
  }
  function apply(color: string) {
    if (value.toLowerCase() !== color) set(color)
    dismiss()
  }
  // 逐帧拖动只更新面板草稿，按应用时才向编辑器提交一次。
  function preview(next: HSV) {
    update(next)
    markChanged(true)
    edit(undefined)
  }
  function changeField(index: number, text: string) {
    let next: RGB | undefined
    if (index === 0) next = parseHex(text)
    else if (/^\d{1,3}$/.test(text) && Number(text) <= 255) {
      next = [...rgb]
      next[index - 1] = Number(text)
    }
    if (next) preview(toHSV(next, hsv.h))
    edit({ index, text, invalid: !next })
  }
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  function pick(event: ReactPointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    preview({
      h: hsv.h,
      s: clamp((event.clientX - rect.left) / rect.width),
      v: clamp(1 - (event.clientY - rect.top) / rect.height),
    })
  }
  const active = Math.max(0, presets.indexOf(current))
  const [r, g, b] = rgb
  return (
    <dialog
      open
      ref={panel}
      aria-label={label.toLowerCase().endsWith(tr('颜色').toLowerCase()) ? label : tr('{0}颜色', label)}
      className="cp-panel"
      onPointerDown={(e) => {
        if (e.target instanceof Element && !e.target.closest('button, input, label')) e.preventDefault()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          e.preventDefault()
          dismiss()
        }
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          if (!input?.invalid) apply(current)
        }
      }}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <div className="cp-heading">
        <strong>{tr('主题颜色')}</strong>
        {transparent && (
          <button type="button" aria-pressed={current === 'none'} onClick={() => apply('none')}>
            <Chip value="none" />
            {tr('透明')}
          </button>
        )}
      </div>
      <div className="cp-presets">
        {presets.map((color, i) => (
          <button
            type="button"
            key={color}
            aria-label={color.toUpperCase()}
            title={color.toUpperCase()}
            tabIndex={i === active ? 0 : -1}
            style={{ backgroundColor: color }}
            aria-pressed={current === color}
            onClick={() => apply(color)}
            onKeyDown={(e) => {
              const step = { ArrowUp: -10, ArrowDown: 10, ArrowLeft: -1, ArrowRight: 1 }[e.key]
              if (!step) return
              e.preventDefault()
              const target = e.currentTarget.parentElement?.children[i + step]
              if (target instanceof HTMLButtonElement) target.focus()
            }}
          >
            {current === color && (
              <Check color={r * 0.299 + g * 0.587 + b * 0.114 > 152 ? '#18243a' : 'white'} />
            )}
          </button>
        ))}
      </div>
      <div className="cp-heading">
        <strong>{tr('自定义颜色')}</strong>
        <span className="cp-preview" title={tr('原色 / 新颜色')}>
          <Chip value={value} />
          <Chip value={current} />
        </span>
      </div>
      <button
        type="button"
        className="cp-sv"
        aria-label={tr(
          '饱和度 {0}%，明度 {1}%，方向键调节',
          Math.round(hsv.s * 100),
          Math.round(hsv.v * 100),
        )}
        style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId)
            pick(e)
          }
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e)
        }}
        onKeyDown={(e) => {
          const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
          const dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')
          if (!dx && !dy) return
          e.preventDefault()
          const step = e.shiftKey ? 0.1 : 0.01
          preview({ ...hsv, s: clamp(hsv.s + dx * step), v: clamp(hsv.v + dy * step) })
        }}
        onClick={(e) => {
          if (e.detail === 0 && !input?.invalid) apply(current)
        }}
      >
        <span style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: hex }} />
      </button>
      <input
        className="cp-hue"
        type="range"
        aria-label={tr('色相')}
        min={0}
        max={360}
        value={hsv.h}
        onChange={(e) => preview({ ...hsv, h: e.currentTarget.valueAsNumber })}
      />
      <div className="cp-fields">
        {['HEX', 'R', 'G', 'B'].map((name, index) => {
          const field = input?.index === index ? input : undefined
          return (
            <label key={name}>
              {name}
              <input
                aria-label={name}
                aria-invalid={field?.invalid}
                type={index === 0 ? 'text' : 'number'}
                min={index ? 0 : undefined}
                max={index ? 255 : undefined}
                value={field?.text ?? (index === 0 ? hex.slice(1).toUpperCase() : rgb[index - 1])}
                onFocus={(e) => e.target.select()}
                onBlur={() => {
                  if (!input?.invalid) edit(undefined)
                }}
                onChange={(e) => changeField(index, e.target.value)}
              />
            </label>
          )
        })}
      </div>
      {input?.invalid && (
        <span className="cp-error" role="alert">
          {input.index === 0 ? tr('请输入六位十六进制色值') : tr('RGB 通道取值为 0 至 255 的整数')}
        </span>
      )}
      <div className="cp-actions">
        <button type="button" className="secondary" onClick={dismiss}>
          {tr('取消')}
        </button>
        <button type="button" className="primary" disabled={input?.invalid} onClick={() => apply(current)}>
          {tr('应用')}
        </button>
      </div>
    </dialog>
  )
}

export function ColorPicker(props: Props) {
  const { value, label, compact, disabled } = props
  const [open, show] = useState(false)
  const close = useCallback(() => show(false), [])
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        type="button"
        ref={trigger}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open && !disabled}
        disabled={disabled}
        className={compact ? 'cp-trigger cp-compact' : 'cp-trigger'}
        onClick={() => show(!open)}
      >
        <Chip value={value} />
        {!compact && label}
        <ChevronDown />
      </button>
      {open && !disabled && createPortal(<Panel {...props} trigger={trigger} close={close} />, document.body)}
    </>
  )
}
