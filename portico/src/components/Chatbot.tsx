import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../store/appStore'

export function Chatbot() {
  const { chat, sendChat } = useApp()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chat, open])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    sendChat(draft)
    setDraft('')
  }

  return (
    <>
      {open && (
        <div className="chat-panel" role="dialog" aria-label="Portico Assist chatbot">
          <div className="chat-head">
            <strong>Portico Assist</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat">
              ×
            </button>
          </div>
          <div className="chat-log" ref={logRef}>
            {chat.map((m) => (
              <div key={m.id} className={`bubble ${m.role}`}>
                {m.text}
              </div>
            ))}
          </div>
          <form className="chat-compose" onSubmit={onSubmit}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about rent or repairs…"
              aria-label="Chat message"
            />
            <button type="submit">Send</button>
          </form>
        </div>
      )}
      <button
        type="button"
        className="chat-launcher"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close chatbot' : 'Open chatbot'}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 6.5C4 5.12 5.12 4 6.5 4H17.5C18.88 4 20 5.12 20 6.5V14.5C20 15.88 18.88 17 17.5 17H10L5 20.5V17H6.5C5.12 17 4 15.88 4 14.5V6.5Z"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      </button>
    </>
  )
}
