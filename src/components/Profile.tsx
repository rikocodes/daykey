import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { EASE_OUT } from '../lib/theme'
import { useStore } from '../store'
import { roleById } from '../lib/roles'
import { AVATAR_ERROR, fileToAvatar } from '../lib/avatar'
import { Button } from './ui'

export const initialsOf = (name: string) => name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

export function Avatar({ name, src, size = 28 }: { name: string; src?: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden>
      <AnimatePresence initial={false}>
        {src ? (
          <motion.img
            key={src.slice(-24)}
            src={src}
            alt=""
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.22, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
          />
        ) : null}
      </AnimatePresence>
      {!src && (initialsOf(name) || '·')}
    </span>
  )
}

/** Click or drop an image onto the avatar to set a photo. */
export function AvatarPicker({ name, value, onChange, size = 64 }: { name: string; value?: string; onChange: (v: string | undefined) => void; size?: number }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const take = async (file?: File | null) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await fileToAvatar(file))
      setError('')
    } catch {
      setError(AVATAR_ERROR)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="avatar-picker">
      <button
        type="button"
        className={`avatar-drop ${over ? 'over' : ''}`}
        aria-label={value ? 'Change photo' : 'Add a photo'}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]) }}
      >
        <Avatar name={name} src={value} size={size} />
      </button>
      <div className="avatar-actions">
        <div className="avatar-buttons">
          <Button size="sm" type="button" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Reading…' : value ? 'Change photo' : 'Add a photo'}
          </Button>
          {value && <Button variant="quiet" size="sm" type="button" onClick={() => onChange(undefined)}>Remove</Button>}
        </div>
        <small className={error ? 'field-error' : 'field-help'}>{error || 'Optional. Drop an image on the circle, or pick one. It’s cropped to a square.'}</small>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}

export function ProfileButton({ onClick }: { onClick: () => void }) {
  const profile = useStore((s) => s.profile)
  const role = roleById(profile?.roleId)
  return (
    <button className="profile-btn" onClick={onClick} title="Settings">
      <Avatar name={profile?.name ?? ''} src={profile?.avatar} />
      <span className="profile-text">
        <span className="profile-name">{profile?.name || 'Add your name'}</span>
        <span className="profile-role">{role.label}</span>
      </span>
    </button>
  )
}
