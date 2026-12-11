/**
 * All / Twitch / Kick (STR-107 board pick 2C, 8 Dec): three pressed-state
 * buttons on the hero's scope line, shown only while the hub has Kick rows.
 * Twitch and Kick show that platform's Busiest now strip alone.
 */
import type { HubPlatform } from './useHubPlatform'

const OPTIONS: readonly { value: HubPlatform; label: string; mark?: 't' | 'k' }[] = [
  { value: 'all', label: 'All' },
  { value: 'twitch', label: 'Twitch', mark: 't' },
  { value: 'kick', label: 'Kick', mark: 'k' },
]

export function HubV5PlatformSwitch({ value, onChange }: { value: HubPlatform; onChange: (next: HubPlatform) => void }) {
  return (
    <div className="hv5-pf" role="group" aria-label="Platform">
      {OPTIONS.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
          {option.mark ? <i className={`hv5-pdot hv5-pdot-${option.mark}`} aria-hidden="true" /> : null}
          {option.label}
        </button>
      ))}
    </div>
  )
}
