import { Sheet } from './CloudPicker'
import { Button } from './ui'

/** MEGA does the sharing, so this only says how and opens it. */
export function ShareSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet label="Share the folder" onClose={onClose}>
      <h2 className="dialog-title">Share the folder</h2>
      <p className="dialog-sub">Sharing happens in MEGA. Your teammates don’t need Daykey.</p>
      <ol className="steps">
        <li>In MEGA, right-click the folder and share it.</li>
        <li>Add each person and give them <strong>Full access</strong>. With less, MEGA’s desktop app won’t sync it for them.</li>
        <li>Each person syncs the folder with their own MEGA desktop app.</li>
      </ol>
      <p className="field-help">Full access also lets people delete files. For someone who only needs to look, send a link instead.</p>
      <div className="dialog-actions">
        <Button type="button" onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="button" autoFocus onClick={() => { window.open('https://mega.nz/fm'); onClose() }}>Open MEGA</Button>
      </div>
    </Sheet>
  )
}
