import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Copy, Download } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, type RenderLinkState } from '../store'
import { useWorkspace } from '../lib/workspace'
import { Button, IconButton } from './ui'
import { Switch } from './Modules'
import { FlamencoBlock } from './FlamencoBlock'

export function LinksPane() {
  const s = useStore()
  const { modules, profile } = useWorkspace()
  const [link, setLink] = useState<RenderLinkState | null>(null)
  const api = window.dailies?.renderLink
  const desktop = !!api && window.dailies?.platform === 'win32'

  useEffect(() => {
    api?.get().then(setLink)
  }, [api])

  const copy = (value: string, what: string) => navigator.clipboard.writeText(value).then(() => s.notify(`Copied the ${what}`))
  const example = link
    ? `curl.exe -X POST http://127.0.0.1:${link.port}/render -H "Authorization: Bearer ${link.token}" -H "Content-Type: application/json" -d '{\\"event\\":\\"frame\\",\\"job\\":\\"SH010_comp\\",\\"frames\\":100,\\"done\\":12}'`
    : ''

  return (
    <>
      <h3 className="settings-title">Render and activity</h3>
      <p className="settings-lede">Let your renderer and 3D apps tell Daykey what’s happening. Both stay on this computer and are off until you turn them on.</p>
      {!api && <p className="settings-lede">These work in the Windows app, not in the browser preview.</p>}

      {modules.renders && (
        <section className="link-block">
          <div className="link-head">
            <h4>Render link</h4>
            {api && link && <Switch label="Render link" on={link.enabled} onChange={async (v) => setLink(await api.set(v))} />}
          </div>
          <p className="field-help">The render queue follows your real frame count, and tells you when a render finishes, fails or goes quiet. Daykey has to be open.</p>
          {link?.error && <p className="field-error">{link.error === 'inuse' ? `Port ${link.port} is taken, probably by another copy of Daykey. Close it, then turn this off and on.` : 'The listener couldn’t start. Turn it off and on again.'}</p>}
          {api && link?.listening && (
            <>
              <p className="field-help">Listening on this computer, port <span className="mono">{link.port}</span>.</p>
              <div className="link-actions">
                <Button size="sm" variant="primary" onClick={async () => { if ((await api.saveAddon()).ok) s.notify('Saved. In Blender: Preferences, Add-ons, Install from Disk') }}><Download size={13} /> Save Blender add-on</Button>
                <Button size="sm" onClick={async () => { if ((await api.saveUnreal(s.unrealProject)).ok) s.notify('Saved. In Unreal: Project Settings, Python, Startup Scripts, add the file') }}><Download size={13} /> Save Unreal script</Button>
                <span className="field-help">They have your token inside, so don’t share the files.</span>
              </div>
              <details>
                <summary>Other renderers</summary>
                <p className="field-help">Send a JSON report from a post-frame script. Events are start, frame, done, failed and cancelled; done counts finished frames. From PowerShell:</p>
                <div className="link-code">
                  <code className="mono">{example.replace(link.token, '<token>')}</code>
                  <IconButton label="Copy the command with your token" onClick={() => copy(example, 'command')}><Copy size={13} /></IconButton>
                </div>
              </details>
            </>
          )}
        </section>
      )}

      {modules.renders && <FlamencoBlock />}

      {!modules.renders && profile && (
        <section className="link-block">
          <div className="link-head">
            <h4>Render link</h4>
          </div>
          <p className="field-help">Your role has the render queue off. Turn it on to see Unreal, Blender and Flamenco renders.</p>
          <div className="link-actions">
            <Button size="sm" variant="primary" onClick={() => s.setProfile({ ...profile, modules: { ...profile.modules, renders: true } })}>Turn on the render queue</Button>
          </div>
        </section>
      )}

      {modules.time && (
        <section className="link-block">
          <div className="link-head">
            <h4>Activity tracking</h4>
            {desktop && <Switch label="Activity tracking" on={s.tracking} onChange={(v) => useStore.setState({ tracking: v })} />}
          </div>
          <p className="field-help">Every 15 seconds, Daykey checks whether the window in front is Blender, Maya, Houdini, Nuke, Unreal, Unity or another 3D or post app, and notes its title. Other apps are never recorded.</p>
          <p className="field-help">Nothing is added to your time until you press Add on the Time page. Shot codes in a file name are matched for you. Blocks are kept for 14 days and are left out of backups.</p>
          {s.activity.length > 0 && <div className="link-actions"><Button size="sm" variant="quiet" onClick={() => { const before = s.activity; useStore.setState({ activity: [] }); s.notify('Cleared what was seen', () => useStore.setState({ activity: before })) }}>Clear what was seen</Button></div>}
        </section>
      )}

      <UnrealBlock desktop={desktop} />

      {!modules.time && <p className="settings-lede">Your role has time tracking off, so activity tracking is hidden. Turn it on under Role and tools.</p>}
    </>
  )
}

/** Unreal waits: watch the open project's editor log for shader compiles. Shown for every role. */
function UnrealBlock({ desktop }: { desktop: boolean }) {
  const { unrealWatch, unrealProject, unreal, notify } = useStore(useShallow((s) => ({ unrealWatch: s.unrealWatch, unrealProject: s.unrealProject, unreal: s.unreal, notify: s.notify })))
  const api = window.dailies?.unreal
  const available = desktop && !!api
  const name = (p: string) => p.split(/[\\/]/).pop()!.replace(/\.uproject$/i, '')
  const pick = async () => {
    const r = await api?.pick()
    if (r?.path) {
      useStore.setState({ unrealProject: r.path })
      notify(`Daykey will watch ${name(r.path)} when the editor doesn’t say which project is open`)
    }
  }
  const status = !unrealWatch
    ? null
    : !unreal
      ? 'Starting…'
      : unreal.project && unreal.error === 'nolog'
        ? `Couldn’t find ${unreal.project}’s log. It appears in Saved/Logs once the editor has started.`
        : unreal.project
          ? `Watching ${unreal.project}`
          : unreal.error === 'noproject'
            ? 'Unreal Editor is open, but it doesn’t say which project. Pick the .uproject file.'
            : 'Waiting for Unreal Editor to open'
  const seen = unreal?.lastSeen

  return (
    <section className="link-block">
      <div className="link-head">
        <h4>Unreal waits</h4>
        <Switch label="Unreal waits" on={unrealWatch && available} disabled={!available} onChange={(v) => useStore.setState({ unrealWatch: v })} />
      </div>
      <p className="field-help">While a shader compile runs, Today shows how many shaders are left. When it finishes, Windows tells you, so you can look away. Each wait is noted, and the Time page totals them.</p>
      <p className="field-help">Daykey reads only the open project’s editor log, on this computer. Nothing is sent anywhere.{available ? '' : ' Works in the Daykey desktop app on Windows.'}</p>
      {status && (
        <div className="unreal-status">
          <p className={`unreal-line ${unreal?.error ? 'warn' : ''}`} aria-live="polite">{status}</p>
          <p className="field-help">{seen ? <>Last seen: <span className="mono">{seen.left.toLocaleString()}</span> shaders left · <span className="mono">{format(new Date(seen.at), 'HH:mm')}</span></> : 'No shader countdown seen yet. It shows up during a big compile.'}</p>
        </div>
      )}
      {unrealWatch && available && (unreal?.error || unrealProject) && (
        <div className="link-actions">
          <Button size="sm" onClick={pick}>{unrealProject ? 'Pick another project…' : 'Pick a project…'}</Button>
          {unrealProject && (
            <>
              <span className="field-help">Picked: {name(unrealProject)}</span>
              <Button size="sm" variant="quiet" onClick={() => useStore.setState({ unrealProject: null })}>Forget</Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
