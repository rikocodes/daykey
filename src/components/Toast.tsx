import { useEffect } from 'react'
import { toast as show } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { useStore } from '../store'

/** The store keeps one toast; sonner draws it. */
export function Toast() {
  const toast = useStore((s) => s.toast)
  const set = useStore((s) => s.set)

  useEffect(() => {
    if (!toast) return void show.dismiss()
    const clear = () => { if (useStore.getState().toast?.id === toast.id) set({ toast: null }) }
    const button = (label: string, run: () => void) => ({ label, onClick: () => { run(); set({ toast: null }) } })
    show(toast.text, {
      id: toast.id,
      duration: toast.undo || toast.action ? 6000 : 3500,
      action: toast.undo ? button('Undo', toast.undo) : toast.action && button(toast.action.label, toast.action.run),
      cancel: toast.undo && toast.action ? button(toast.action.label, toast.action.run) : undefined,
      onDismiss: clear,
      onAutoClose: clear,
    })
  }, [toast, set])

  return <Toaster position="bottom-center" visibleToasts={1} className="toast-region" toastOptions={{ classNames: { actionButton: '!bg-transparent !text-[var(--accent-text)] !font-semibold', cancelButton: '!bg-transparent !text-[var(--accent-text)] !font-semibold' } }} />
}
