import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store'
import { refusalText, type TeamBridge, type TeamData, type TeamFile, type TeamSummary } from '../lib/team'

/** Only in the desktop app. */
export const team: TeamBridge | undefined = window.dailies?.team

interface Teams {
  folders: TeamSummary[]
  /** Counts up whenever a folder's list changes, so what shows it loads it again. */
  rev: Record<string, number>
}
export const useTeams = create<Teams>(() => ({ folders: [], rev: {} }))

async function refresh(id: string | null) {
  if (!team) return
  const folders = await team.list()
  const { rev } = useTeams.getState()
  const ids = id ? [id] : folders.map((f) => f.id)
  useTeams.setState({ folders, rev: { ...rev, ...Object.fromEntries(ids.map((x) => [x, (rev[x] ?? 0) + 1])) } })
}

/** Follows the folders of projects that aren't archived. Mounted once, by the workspace. */
export function useTeamWatcher() {
  const ids = useStore(useShallow((s) => s.shows.filter((x) => !x.archived).map((x) => x.id)))
  useEffect(() => team?.onChanged((e) => refresh(e.id)), [])
  useEffect(() => { team?.active(ids) }, [ids])
}

/** Asks for a folder and follows it. */
export async function chooseTeamFolder(id: string, noun: string): Promise<{ ok: boolean; error: string | null }> {
  const r = await team?.choose(id)
  if (!r || r.cancelled) return { ok: false, error: null }
  return { ok: r.ok, error: r.ok ? null : refusalText(r.error, noun) }
}

/** Stops following a folder. Its files are never touched. */
export async function removeTeamFolder(id: string, name: string) {
  const r = await team?.remove(id)
  if (!r?.ok) return
  const { notify } = useStore.getState()
  notify(`Removed the team folder from ${name}. Its files are untouched`, async () => {
    const back = await team?.undo(id)
    if (!back?.ok) notify('Couldn’t bring the team folder back. Choose it again in the project.')
  })
}

export function useTeamData(id: string, limit: number): TeamData | null {
  const rev = useTeams((s) => s.rev[id] ?? 0)
  const [data, setData] = useState<TeamData | null>(null)
  useEffect(() => {
    let live = true
    team?.get(id, limit).then((d) => { if (live) setData(d) })
    return () => { live = false }
  }, [id, limit, rev])
  return data
}

/** What is known about attached files that lie in a team folder, by path. */
export function useTeamFiles(paths: string[]): Record<string, TeamFile> {
  const key = paths.join('\n')
  const any = useTeams((s) => s.folders.length > 0)
  const rev = useTeams((s) => Object.values(s.rev).reduce((a, b) => a + b, 0))
  const [files, setFiles] = useState<Record<string, TeamFile>>({})
  useEffect(() => {
    let live = true
    if (!any || !key) setFiles({})
    else team?.files(key.split('\n')).then((f) => { if (live) setFiles(f) })
    return () => { live = false }
  }, [key, any, rev])
  return files
}
