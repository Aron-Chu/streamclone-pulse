import { t } from './uiText.ts'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { eventPathIncludesNode, usePulsePortalRoot } from './pulsePortalContext.ts'
import {
  computeSelectMenuPosition,
  findScrollportElement,
  isTriggerVisibleInScrollport,
  listScrollableAncestors,
} from './pulseSelectPosition.ts'
import { EXITING, useExitPresence } from './useExitPresence.ts'

export interface PulseSelectOption<T extends string = string> {
  value: T
  label: string
  /** The closed trigger's words, where the full label would crowd its row. */
  short?: string
  /** The language the label is written in, when it isn't the page's. */
  lang?: string
  disabled?: boolean
}

export interface PulseThemedSelectProps<T extends string = string> {
  value: T
  options: readonly PulseSelectOption<T>[]
  onChange: (value: T) => void
  ariaLabel: string
  label?: string
  disabled?: boolean
  /** Only for built-in choices. Channel and collection names are user data. */
  translateOptions?: boolean
  fullWidth?: boolean
  id?: string
}

function indexForValue<T extends string>(
  options: readonly PulseSelectOption<T>[],
  value: T,
): number {
  const selectedIndex = options.findIndex(option => option.value === value && !option.disabled)
  if (selectedIndex >= 0) return selectedIndex
  return Math.max(0, options.findIndex(option => !option.disabled))
}

function isShadowRoot(node: unknown): node is ShadowRoot {
  return typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot
}

function resolveMenuHost(
  portalRoot: ShadowRoot | Document,
  trigger: HTMLElement | null,
): Element | DocumentFragment | null {
  const dialog = trigger?.closest('dialog[open]')
  if (dialog) return dialog
  if (isShadowRoot(portalRoot)) return portalRoot
  const rootNode = trigger?.getRootNode()
  if (isShadowRoot(rootNode)) return rootNode
  return trigger?.ownerDocument.body ?? null
}

export function PulseThemedSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  label,
  disabled = false,
  translateOptions = false,
  fullWidth = false,
  id,
}: PulseThemedSelectProps<T>) {
  const listId = useId()
  const optionIdPrefix = useId()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLUListElement | null>(null)
  const portalRoot = usePulsePortalRoot()
  const [open, setOpen] = useState(false)
  const [menuShown, menuClosing] = useExitPresence(open)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({})
  const [activeIndex, setActiveIndex] = useState(() => indexForValue(options, value))

  const optionText = (text: string) => translateOptions ? t(text) : text
  const selected = options.find(option => option.value === value) ?? options[0]
  const activeOption = options[activeIndex] ?? selected
  const activeDescendantId = activeOption
    ? `${optionIdPrefix}-${activeOption.value}`
    : undefined

  useEffect(() => {
    setActiveIndex(indexForValue(options, value))
  }, [options, value])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const updatePosition = () => {
      const trigger = triggerRef.current
      if (!trigger) return
      const rect = trigger.getBoundingClientRect()
      const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight }
      const scrollport = findScrollportElement(trigger)?.getBoundingClientRect() ?? null
      if (!isTriggerVisibleInScrollport(rect, scrollport, viewport)) {
        setOpen(false)
        return
      }
      const menuHeight = menuRef.current?.getBoundingClientRect().height
        || Math.min(220, options.length * 28 + 8)
      const position = computeSelectMenuPosition(rect, menuHeight, viewport)
      setMenuStyle({
        position: 'fixed',
        top: position.top,
        right: position.right,
        minWidth: position.minWidth,
        zIndex: 2_147_483_640,
        // The list reads at its button's size: small in the panel, larger in Settings.
        fontSize: getComputedStyle(trigger).fontSize,
        transformOrigin: position.placement === 'above' ? 'bottom right' : 'top right',
        maxHeight: Math.max(64, Math.min(220, viewport.height - 16)),
      })
    }
    updatePosition()
    const scrollTargets = new Set<EventTarget>([document])
    for (const scrollport of listScrollableAncestors(triggerRef.current)) scrollTargets.add(scrollport)
    for (const target of scrollTargets) target.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    window.visualViewport?.addEventListener('resize', updatePosition)
    window.visualViewport?.addEventListener('scroll', updatePosition)
    return () => {
      for (const target of scrollTargets) target.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
      window.visualViewport?.removeEventListener('resize', updatePosition)
      window.visualViewport?.removeEventListener('scroll', updatePosition)
    }
  }, [open, options.length, value])

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [open, activeIndex])

  useEffect(() => {
    if (!open) return
    const selectEvents = new WeakSet<Event>()
    const onPointerDown = (event: Event) => {
      if (
        !eventPathIncludesNode(event, rootRef.current)
        && !eventPathIncludesNode(event, menuRef.current)
      ) {
        if (selectEvents.has(event)) return
        setOpen(false)
      }
    }
    const onPortalPointerDown = (event: Event) => {
      if (
        eventPathIncludesNode(event, rootRef.current)
        || eventPathIncludesNode(event, menuRef.current)
      ) {
        selectEvents.add(event)
      }
    }
    // Observe after shadow-root capture has classified a closed-root event.
    document.addEventListener('pointerdown', onPointerDown)
    if (isShadowRoot(portalRoot)) {
      portalRoot.addEventListener('pointerdown', onPortalPointerDown, true)
    }
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      if (isShadowRoot(portalRoot)) {
        portalRoot.removeEventListener('pointerdown', onPortalPointerDown, true)
      }
    }
  }, [open, portalRoot])

  function closeMenu(restoreFocus: boolean): void {
    setOpen(false)
    if (restoreFocus) queueMicrotask(() => triggerRef.current?.focus())
  }

  function choose(next: T): void {
    if (options.find(option => option.value === next)?.disabled) return
    onChange(next)
    closeMenu(true)
  }

  function openMenu(): void {
    setActiveIndex(indexForValue(options, value))
    setOpen(true)
  }

  function moveActive(delta: number): void {
    if (options.length === 0) return
    setActiveIndex(current => {
      for (let step = 1; step <= options.length; step++) {
        const next = (current + delta * step + options.length * options.length) % options.length
        if (!options[next].disabled) return next
      }
      return current
    })
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (disabled) return
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        if (open) moveActive(1)
        else openMenu()
        break
      case 'ArrowUp':
        event.preventDefault()
        if (open) moveActive(-1)
        else openMenu()
        break
      case 'Home':
        if (open) {
          event.preventDefault()
          setActiveIndex(Math.max(0, options.findIndex(option => !option.disabled)))
        }
        break
      case 'End':
        if (open) {
          event.preventDefault()
          setActiveIndex(Math.max(0, options.map(option => !option.disabled).lastIndexOf(true)))
        }
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (open) {
          const option = options[activeIndex]
          if (option) choose(option.value)
        } else {
          openMenu()
        }
        break
      case 'Escape':
        if (open) {
          event.preventDefault()
          event.stopPropagation()
          event.nativeEvent.stopPropagation()
          closeMenu(true)
        }
        break
      case 'Tab':
        // Keyboard focus is leaving; let it move on. Pointer picks keep focus on the
        // trigger (options cancel pointerdown), so blur itself does not close the menu.
        if (open) closeMenu(false)
        break
      default: {
        // A letter goes to the next choice that starts with it, as in the browser's own menus.
        if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return
        const from = open ? activeIndex + 1 : 0
        const next = [...options.keys()].map(i => (i + from) % options.length)
          .find(i => !options[i]!.disabled && optionText(options[i]!.label).toLowerCase().startsWith(event.key.toLowerCase()))
        if (next == null) return
        event.preventDefault()
        setOpen(true)
        setActiveIndex(next)
      }
    }
  }

  function handleOptionPointerDown(event: ReactPointerEvent<HTMLButtonElement>): void {
    event.preventDefault()
    event.stopPropagation()
  }

  const menuHost = resolveMenuHost(portalRoot, triggerRef.current)

  return (
    <div
      ref={rootRef}
      className="pulse-themed-select" data-full={fullWidth || undefined}
      data-chart-action="true"
    >
      {label ? <span className="pulse-themed-select-label">{label}</span> : null}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        className="pulse-themed-select-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? activeDescendantId : undefined}
        onClick={() => {
          if (disabled) return
          if (open) closeMenu(false)
          else openMenu()
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="pulse-themed-select-value">{optionText(selected?.short ?? selected?.label ?? value)}</span>
        <svg
          className="pulse-themed-select-chevron"
          data-open={open ? 'true' : 'false'}
          aria-hidden
          viewBox="0 0 10 10"
        ><path d="m2 3.5 3 3 3-3" /></svg>
      </button>
      {menuShown && menuHost
        ? createPortal(
            <ul
              ref={menuRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel}
              className={menuClosing ? 'pulse-themed-select-menu pulse-exit' : 'pulse-themed-select-menu'}
              data-chart-action="true"
              style={menuStyle}
              {...(menuClosing ? EXITING : null)}
            >
              {options.map((option, index) => {
                const active = option.value === value
                const focused = index === activeIndex
                return (
                  <li key={option.value} role="presentation">
                    <button
                      id={`${optionIdPrefix}-${option.value}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      disabled={option.disabled}
                      data-active={focused ? 'true' : undefined}
                      tabIndex={-1}
                      className="pulse-themed-select-option"
                      onPointerDown={handleOptionPointerDown}
                      onClick={() => choose(option.value)}
                    >
                      <span lang={option.lang}>{optionText(option.label)}</span>{active ? <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 6.5 3 3 5-6.5" /></svg> : null}
                    </button>
                  </li>
                )
              })}
            </ul>,
            menuHost,
          )
        : null}
    </div>
  )
}

export const __test = { indexForValue, resolveMenuHost }
