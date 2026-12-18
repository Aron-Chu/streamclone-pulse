import { useEffect, useRef } from 'react'
import markup from './stage.html?raw'
import styles from './stage.css?raw'
import { mountStage } from './stage.js'

export default function Tiltup() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current!
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' })
    // Bundled, static markup only. Keep the sample's controls and CSS isolated.
    root.innerHTML = '<style>' + styles + '</style>' + markup
    const dispose = mountStage(root)
    return () => {
      dispose?.()
      root.replaceChildren()
    }
  }, [])
  return <div ref={host} className="tiltStage" />
}
