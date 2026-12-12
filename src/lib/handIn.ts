// Handing a task in to a studio's tracker: which status to set, and what to say when it can't be set.
// No runtime imports, so the tests can load this file in plain Node.

export type HandInOption = { id: string; name: string }

/** The user's pick, else the tracker's suggested status. Null when neither is available. */
export function resolveChoice(
  pick: HandInOption | undefined,
  fetched: { ok: boolean; options?: HandInOption[]; suggested?: string | null },
): HandInOption | null {
  if (pick) return pick
  if (!fetched.ok || !fetched.suggested) return null
  return fetched.options?.find((o) => o.id === fetched.suggested) ?? null
}

/** What went wrong handing a task in, and what to do about it. */
export function handInError(code: string, app: string, status: string, key?: string): string {
  switch (code) {
    case 'forbidden':
      return `${app} didn’t let you set ${status}. Your studio may not allow it. Change it there`
    case 'network':
      return `Couldn’t reach ${app}. Set ${status} there yourself`
    case 'invalid':
      return `${app} wants more details for this step. Finish it there`
    case 'notransition':
      return `${app} can’t move ${key || 'this issue'} to ${status} from its current step. Move it there`
    case 'auth':
      return `${app} didn’t accept the saved sign-in. Reconnect it in Settings`
    default:
      return `${app} didn’t take the change. Set ${status} there yourself`
  }
}

export const noChoiceMessage = (connName: string) => `Ticked here only. Choose what ticking sets for ${connName} in Settings`
