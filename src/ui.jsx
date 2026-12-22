import { useEffect, useState } from 'preact/hooks'
import { Icon } from './icons.jsx'
import { initials } from './social.js'

export function Sheet({ onClose, children, full, title, right }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  return (
    <div class="sheet-bg" onClick={e => e.target === e.currentTarget && onClose?.()}>
      <div class={'sheet' + (full ? ' full' : '')}>
        <div class="grab" />
        {title != null && (
          <div class="head" style="margin-bottom:10px">
            <h2>{title}</h2>
            <div class="row">{right}<button class="icon-btn" onClick={onClose} aria-label="Chiudi"><Icon name="x" /></button></div>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

export function Confirm({ title, text, ok = 'Conferma', danger, onOk, onClose }) {
  return (
    <Sheet onClose={onClose}>
      <h2 style="margin-bottom:6px">{title}</h2>
      {text && <p class="muted" style="margin:0 0 16px">{text}</p>}
      <div class="row">
        <button class="btn ghost grow" onClick={onClose}>Annulla</button>
        <button class="btn grow" style={danger ? 'background:var(--red)' : ''} onClick={() => { onOk(); onClose() }}>{ok}</button>
      </div>
    </Sheet>
  )
}

export function Avatar({ profile, sm }) {
  return <div class={'avatar' + (sm ? ' sm' : '')}>{initials(profile)}</div>
}

export function Empty({ icon, title, text, children }) {
  return (
    <div class="empty">
      {icon && <div style="margin-bottom:10px;opacity:.5"><Icon name={icon} size={40} stroke={1.6} /></div>}
      <div style="font-weight:600;color:var(--text);margin-bottom:4px">{title}</div>
      {text && <div class="small">{text}</div>}
      {children && <div style="margin-top:14px">{children}</div>}
    </div>
  )
}

export function Spinner() {
  return <div class="empty"><svg width="28" height="28" viewBox="0 0 24 24" style="animation:spin 0.8s linear infinite">
    <circle cx="12" cy="12" r="9" fill="none" stroke="var(--line)" stroke-width="3" />
    <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" />
  </svg><style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style></div>
}

let toastSet = null
export function toast(msg) { toastSet?.(msg) }
export function ToastHost() {
  const [msg, setMsg] = useState(null)
  useEffect(() => { toastSet = setMsg; return () => { toastSet = null } }, [])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 2600); return () => clearTimeout(t) } }, [msg])
  return msg ? <div class="toast">{msg}</div> : null
}

export function Stepper({ value, onChange, min = 0, max = 99, step = 1, label }) {
  return (
    <div class="row" style="gap:6px">
      <button class="icon-btn" style="background:var(--soft);width:34px;height:34px" onClick={() => onChange(Math.max(min, value - step))}>–</button>
      <div style="min-width:44px;text-align:center;font-weight:600">{label ?? value}</div>
      <button class="icon-btn" style="background:var(--soft);width:34px;height:34px" onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  )
}
