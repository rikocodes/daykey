import { Switch as UiSwitch } from '@/components/ui/switch'
import type { Modules, Role } from '../lib/roles'

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <UiSwitch checked={on} onCheckedChange={onChange} aria-label={label} disabled={disabled} className="p-0" />
}

/** The tool switches shared by onboarding and the profile dialog. */
export function ModulesEditor({ value, onChange, role, film }: { value: Modules; onChange: (m: Modules) => void; role: Role; film: boolean }) {
  const trackerKind = role.tracker === 'none' ? (film ? 'shots' : 'assets') : role.tracker
  const rows: { key: string; title: string; body: string; on: boolean; set: (v: boolean) => void; disabled?: boolean }[] = [
    {
      key: 'tracker',
      title: trackerKind === 'shots' ? 'Shot tracker' : 'Asset tracker',
      body: trackerKind === 'shots' ? 'Shots and assets with frame ranges, statuses and versions' : 'Assets with statuses, versions and due dates',
      on: value.tracker !== 'none',
      set: (v) => onChange({ ...value, tracker: v ? trackerKind : 'none' }),
    },
    { key: 'renders', title: 'Render queue', body: 'Finish times from frames and seconds per frame, overnight planning', on: value.renders, set: (v) => onChange({ ...value, renders: v }) },
    { key: 'time', title: 'Time tracking', body: 'A timer per project or asset, hours per day', on: value.time, set: (v) => onChange({ ...value, time: v, billing: v ? value.billing : false }) },
    { key: 'billing', title: 'Day rates and billing', body: 'Turns hours into days and money per client, PDF invoices and CSV', on: value.billing, set: (v) => onChange({ ...value, billing: v }), disabled: !value.time },
  ]
  return (
    <div className="modules">
      {rows.map((r) => (
        <label key={r.key} className={`module-row ${r.disabled ? 'disabled' : ''}`}>
          <span className="module-text">
            <span className="module-title">{r.title}</span>
            <span className="module-body">{r.body}</span>
          </span>
          <Switch on={r.on && !r.disabled} onChange={r.set} label={r.title} disabled={r.disabled} />
        </label>
      ))}
    </div>
  )
}
