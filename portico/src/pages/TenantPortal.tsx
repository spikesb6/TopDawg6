import { useState, type FormEvent } from 'react'
import { BrandMark } from '../components/BrandMark'
import { Chatbot } from '../components/Chatbot'
import {
  currency,
  formatDate,
  propertyById,
  tenantById,
  type RequestCategory,
  type RequestPriority,
} from '../data/seed'
import { useApp } from '../store/appStore'

type Tab = 'home' | 'requests' | 'submit'

const NAV: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'requests', label: 'My requests' },
  { id: 'submit', label: 'Submit request' },
]

export function TenantPortal({ onExit }: { onExit: () => void }) {
  const { tenantId, payments, requests, addRequest, resetDemo } = useApp()
  const [tab, setTab] = useState<Tab>('home')
  const [toast, setToast] = useState<string | null>(null)

  const tenant = tenantById(tenantId)!
  const property = propertyById(tenant.propertyId)!
  const myPayments = payments.filter((p) => p.tenantId === tenantId)
  const myRequests = requests.filter((r) => r.tenantId === tenantId)
  const current = myPayments.find((p) => p.period === 'March 2026')

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<RequestCategory>('general')
  const [priority, setPriority] = useState<RequestPriority>('medium')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !description.trim()) return
    addRequest({ title: title.trim(), description: description.trim(), category, priority })
    setTitle('')
    setDescription('')
    setCategory('general')
    setPriority('medium')
    setTab('requests')
    setToast('Request submitted to your landlord')
    window.setTimeout(() => setToast(null), 2800)
  }

  const nav = (
    <>
      {NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          className={tab === item.id ? 'active' : undefined}
          onClick={() => setTab(item.id)}
        >
          {item.label}
        </button>
      ))}
    </>
  )

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <div className="brand-sub">Tenant portal</div>
        </div>
        <nav className="nav">{nav}</nav>
        <div className="sidebar-foot">
          <div style={{ fontSize: '0.85rem', color: 'rgba(243,247,244,0.7)', lineHeight: 1.4 }}>
            Signed in as <strong style={{ color: '#fff' }}>{tenant.name}</strong>
            <br />
            {property.name} · Unit {tenant.unit}
          </div>
          <button type="button" className="ghost-btn" onClick={resetDemo}>
            Reset sample data
          </button>
          <button type="button" className="ghost-btn" onClick={onExit}>
            Leave portal
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="mobile-nav" style={{ marginBottom: 18 }}>
          {nav}
        </div>

        {tab === 'home' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Your residence</div>
                <h1>Welcome back, {tenant.name.split(' ')[0]}</h1>
                <p>
                  Review rent status, open work, and reach Portico Assist anytime from the corner
                  chat.
                </p>
              </div>
            </header>

            <section className="metrics">
              <div className="metric">
                <div className="label">March rent</div>
                <div className="value">
                  {current ? currency(current.amountDue - current.amountPaid) : '—'}
                </div>
                <div className="hint">
                  {current?.status === 'paid'
                    ? 'Paid in full'
                    : current
                      ? `${current.status} · due ${formatDate(current.dueDate)}`
                      : 'No bill posted'}
                </div>
              </div>
              <div className="metric">
                <div className="label">Open requests</div>
                <div className="value">
                  {myRequests.filter((r) => r.status !== 'resolved').length}
                </div>
                <div className="hint">service & work orders</div>
              </div>
              <div className="metric">
                <div className="label">Lease ends</div>
                <div className="value" style={{ fontSize: '1.45rem' }}>
                  {formatDate(tenant.leaseEnd)}
                </div>
                <div className="hint">{property.address}</div>
              </div>
              <div className="metric">
                <div className="label">Property</div>
                <div className="value" style={{ fontSize: '1.35rem' }}>
                  {property.name}
                </div>
                <div className="hint">Unit {tenant.unit}</div>
              </div>
            </section>

            <div className="two-col">
              <section className="panel">
                <div className="panel-head">
                  <h2>Recent rent activity</h2>
                </div>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myPayments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.period}</td>
                        <td>{currency(p.amountPaid)} / {currency(p.amountDue)}</td>
                        <td>
                          <span className={`badge ${p.status}`}>{p.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h2>Need something fixed?</h2>
                </div>
                <p style={{ color: 'var(--ink-soft)', fontWeight: 300, marginBottom: 16 }}>
                  Submit a service request or describe work that needs to be performed. Questions
                  are welcome in chat or as a request marked “question.”
                </p>
                <button type="button" className="btn" onClick={() => setTab('submit')}>
                  Submit a request
                </button>
              </section>
            </div>
          </>
        )}

        {tab === 'requests' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">History</div>
                <h1>My requests</h1>
                <p>Track service tickets and work orders you have submitted.</p>
              </div>
              <button type="button" className="btn" onClick={() => setTab('submit')}>
                New request
              </button>
            </header>
            <section className="panel">
              {myRequests.length === 0 ? (
                <div className="empty">No requests yet.</div>
              ) : (
                <div className="list-stack">
                  {myRequests.map((r) => (
                    <article key={r.id} className="request-item">
                      <div className="request-meta">
                        <span className={`badge ${r.status}`}>{r.status.replace('_', ' ')}</span>
                        <span className={`badge ${r.priority}`}>{r.priority}</span>
                        <span style={{ textTransform: 'capitalize' }}>{r.category}</span>
                      </div>
                      <h3>{r.title}</h3>
                      <p style={{ color: 'var(--ink-soft)', fontWeight: 300 }}>{r.description}</p>
                      <div className="request-meta">
                        <span>Opened {formatDate(r.createdAt)}</span>
                        <span>Updated {formatDate(r.updatedAt)}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'submit' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Service desk</div>
                <h1>Submit a request</h1>
                <p>
                  Report maintenance, request work to be performed, or ask a question for your
                  landlord.
                </p>
              </div>
            </header>
            <section className="panel" style={{ maxWidth: 640 }}>
              <form className="form-grid" onSubmit={submit}>
                <div className="field">
                  <label htmlFor="title">Title</label>
                  <input
                    id="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Bathroom fan not working"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="category">Category</label>
                  <select
                    id="category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as RequestCategory)}
                  >
                    <option value="plumbing">Plumbing</option>
                    <option value="electrical">Electrical</option>
                    <option value="hvac">HVAC</option>
                    <option value="appliance">Appliance</option>
                    <option value="general">General / work needed</option>
                    <option value="question">Question</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="priority">Priority</label>
                  <select
                    id="priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as RequestPriority)}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="description">Details</label>
                  <textarea
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What needs attention? When did it start? Any access notes?"
                    required
                  />
                </div>
                <button type="submit" className="btn">
                  Send to landlord
                </button>
              </form>
            </section>
          </>
        )}
      </main>

      <Chatbot />
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
