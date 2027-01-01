'use client'

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  forwardRef,
} from 'react'
import { createPortal } from 'react-dom'

type Option = { value: string; label: string; disabled: boolean }

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

function collectOptions(children: ReactNode, out: Option[] = []): Option[] {
  Children.forEach(children, child => {
    if (!isValidElement<{ children?: ReactNode; value?: string | number; disabled?: boolean }>(child)) return
    if (child.type === 'option') {
      const label = textOf(child.props.children)
      const value = child.props.value !== undefined ? String(child.props.value) : label
      out.push({ value, label, disabled: Boolean(child.props.disabled) })
    } else if (child.type === Fragment || child.props.children !== undefined) {
      collectOptions(child.props.children, out)
    }
  })
  return out
}

/*
 * Drop-in replacement for a native <select>. The real <select> stays in the DOM
 * (visually hidden) so form libraries, names and values keep working, while the
 * visible control is an ARIA combobox: focus always stays in the text input, so
 * typing and Backspace always edit the search text, even after arrowing down.
 */
const SearchableSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function SearchableSelect(props, forwardedRef) {
  const { children, className, style, value, defaultValue, onChange, disabled, id, ...rest } = props
  const options = useMemo(() => collectOptions(children), [children])
  const selectRef = useRef<HTMLSelectElement>(null)
  // react-hook-form's register() passes its ref here; it must reach the real
  // <select>, because RHF reads the submitted value from that element.
  const setSelectRef = (el: HTMLSelectElement | null) => {
    selectRef.current = el
    if (typeof forwardedRef === 'function') forwardedRef(el)
    else if (forwardedRef) forwardedRef.current = el
  }
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const autoId = useId()
  const inputId = id ?? 'searchable-' + autoId
  const listId = 'searchable-list-' + autoId

  const [current, setCurrent] = useState('')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [edited, setEdited] = useState(false)
  const [active, setActive] = useState(-1)
  const [rect, setRect] = useState<{ left: number; top: number; width: number; up: boolean; maxHeight: number } | null>(null)
  const closedByEscape = useRef(false)

  // Mirror the underlying select, which form libraries may change directly.
  useEffect(() => {
    const el = selectRef.current
    if (!el) return
    const sync = () => setCurrent(el.value)
    sync()
    el.addEventListener('change', sync)
    const form = el.form
    form?.addEventListener('reset', sync)
    return () => {
      el.removeEventListener('change', sync)
      form?.removeEventListener('reset', sync)
    }
  }, [])
  // Form libraries can also reset a field without firing an event.
  useEffect(() => {
    const el = selectRef.current
    if (el && el.value !== current) setCurrent(el.value)
  }, [current, options, value])

  const selectedLabel = options.find(o => o.value === current)?.label ?? ''

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!edited || !q) return options
    // Placeholder entries ("Select shape (optional)", "All Manufacturers") have an
    // empty value and shouldn't show up as matches for typed text.
    return options.filter(o => o.value !== '' && o.label.toLowerCase().includes(q))
  }, [options, query, edited])

  const updatePosition = useCallback(() => {
    const el = inputRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const below = window.innerHeight - r.bottom - 8
    const above = r.top - 8
    const up = below < 160 && above > below
    setRect({
      left: r.left,
      top: up ? r.top - 4 : r.bottom + 4,
      width: r.width,
      up,
      maxHeight: Math.max(120, Math.min(240, up ? above : below)),
    })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open, updatePosition])

  // If the user typed a search and leaves without pressing Enter, keep the
  // highlighted match (or the first match) instead of silently dropping it.
  const pendingRef = useRef<{ open: boolean; edited: boolean; query: string; pick: Option | undefined }>({ open: false, edited: false, query: '', pick: undefined })
  pendingRef.current = {
    open,
    edited,
    query,
    pick: active >= 0 && filtered[active] ? filtered[active] : filtered.find(o => !o.disabled),
  }
  const commitPending = () => {
    const p = pendingRef.current
    if (p.open && p.edited && p.query.trim() && p.pick && !p.pick.disabled) {
      commit(p.pick)
      return true
    }
    return false
  }

  const close = useCallback(() => {
    setOpen(false)
    setEdited(false)
    setActive(-1)
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (wrapperRef.current?.contains(t) || listRef.current?.contains(t)) return
      // Clicking elsewhere after typing accepts the highlighted match, like Enter and Tab.
      if (!commitPending()) close()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, close])

  useEffect(() => {
    if (!open || active < 0) return
    listRef.current?.querySelector<HTMLElement>('[data-index="' + active + '"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const openList = () => {
    if (disabled || open) return
    setOpen(true)
    setEdited(false)
    setQuery(selectedLabel)
    setActive(-1)
    closedByEscape.current = false
  }

  const commit = (opt: Option | undefined) => {
    const el = selectRef.current
    if (el && opt && !opt.disabled) {
      if (el.value !== opt.value) {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
        setter?.call(el, opt.value)
        el.dispatchEvent(new Event('change', { bubbles: true }))
      }
      setCurrent(el.value)
    }
    close()
  }

  const setNativeValue = (next: string) => {
    const el = selectRef.current
    if (!el || el.value === next) return
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
    setter?.call(el, next)
    el.dispatchEvent(new Event('change', { bubbles: true }))
    setCurrent(el.value)
  }

  const move = (delta: number) => {
    if (filtered.length === 0) return
    let i = active
    for (let step = 0; step <= filtered.length; step++) {
      i += delta
      if (i < 0) {
        setActive(-1)
        return
      }
      if (i >= filtered.length) return
      if (!filtered[i].disabled) {
        setActive(i)
        return
      }
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault()
        if (!open) {
          openList()
          const idx = options.findIndex(o => o.value === current)
          setActive(idx >= 0 ? idx : options.findIndex(o => !o.disabled))
          return
        }
        if (active < 0) {
          if (edited) {
            setActive(filtered.findIndex(o => !o.disabled))
          } else {
            const idx = filtered.findIndex(o => o.value === current)
            if (idx < 0) setActive(filtered.findIndex(o => !o.disabled))
            else {
              let next = -1
              for (let j = idx + 1; j < filtered.length; j++) if (!filtered[j].disabled) { next = j; break }
              setActive(next >= 0 ? next : idx)
            }
          }
          return
        }
        move(1)
        break
      }
      case 'ArrowUp':
        e.preventDefault()
        if (!open) {
          openList()
          return
        }
        move(-1)
        break
      case 'Enter':
        if (!open) return
        e.preventDefault()
        if (active >= 0 && filtered[active]) commit(filtered[active])
        else if (edited) {
          const i = filtered.findIndex(o => !o.disabled)
          if (i >= 0) commit(filtered[i])
          else close()
        } else close()
        break
      case 'Escape':
        if (open) {
          e.preventDefault()
          e.stopPropagation()
          close()
          closedByEscape.current = true
        } else if (closedByEscape.current) {
          closedByEscape.current = false
          if (options.some(o => o.value === '' && !o.disabled)) {
            e.preventDefault()
            setNativeValue('')
          }
        }
        break
      case 'Tab':
        if (open) {
          if (active >= 0 && filtered[active]) commit(filtered[active])
          else close()
        }
        break
      default:
        break
    }
  }

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value
    setQuery(v)
    setEdited(true)
    if (!open) setOpen(true)
    const q = v.trim().toLowerCase()
    const list = q ? options.filter(o => o.value !== '' && o.label.toLowerCase().includes(q)) : options
    setActive(q ? list.findIndex(o => !o.disabled) : -1)
  }

  const activeId = open && active >= 0 && filtered[active] ? listId + '-opt-' + active : undefined
  const shown = open ? query : selectedLabel

  return (
    <div ref={wrapperRef} className="relative" style={style}>
      <select
        {...rest}
        ref={setSelectRef}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      >
        {children}
      </select>
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-label={rest['aria-label']}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={shown}
        onChange={onInputChange}
        onMouseDown={() => {
          if (!open) openList()
        }}
        onFocus={e => {
          if (!open) openList()
          e.currentTarget.select()
        }}
        onClick={e => e.currentTarget.select()}
        onBlur={e => {
          const next = e.relatedTarget as Node | null
          if (next && (wrapperRef.current?.contains(next) || listRef.current?.contains(next))) return
          // Tabbing away after typing accepts the highlighted match, like Enter.
          if (!commitPending()) close()
        }}
        onKeyDown={onKeyDown}
        className={(className ?? '') + ' cursor-text'}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        onMouseDown={e => {
          e.preventDefault()
          if (disabled) return
          if (open) close()
          else {
            inputRef.current?.focus()
          }
        }}
        className="pointer-events-auto absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 cursor-pointer text-gray-500 dark:text-gray-400"
      >
        <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
      </svg>
      {open && rect && createPortal(
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          onMouseDown={e => e.preventDefault()}
          style={{
            position: 'fixed',
            left: rect.left,
            width: Math.max(rect.width, 120),
            maxHeight: rect.maxHeight,
            zIndex: 10000,
            ...(rect.up ? { bottom: window.innerHeight - rect.top } : { top: rect.top }),
          }}
          className="overflow-auto rounded-md border border-gray-300 bg-white py-1 text-sm shadow-lg dark:border-gray-600 dark:bg-gray-800"
        >
          {filtered.length === 0 && (
            <div className="px-3 py-2 text-gray-500 dark:text-gray-400">No matches</div>
          )}
          {filtered.map((opt, index) => (
            <div
              key={opt.value + '-' + index}
              id={listId + '-opt-' + index}
              data-index={index}
              role="option"
              aria-selected={opt.value === current}
              aria-disabled={opt.disabled || undefined}
              onMouseEnter={() => { if (!opt.disabled) setActive(index) }}
              onClick={() => commit(opt)}
              className={
                'cursor-pointer select-none px-3 py-2 ' +
                (index === active
                  ? 'bg-blue-600 text-white'
                  : opt.value === current
                    ? 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-gray-100'
                    : 'text-gray-900 dark:text-gray-100') +
                (opt.disabled ? ' cursor-not-allowed opacity-50' : '')
              }
            >
              {opt.label || '\u00a0'}
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  )
})

export default SearchableSelect
