import { useState, type FormEvent } from 'react'
import { BrandMark } from '../components/BrandMark'
import { Chatbot } from '../components/Chatbot'
import {
  currency,
  formatDate,
  propertyById,
  tenantById,
  unitLabel,
  type RequestCategory,
  type RequestPriority,
} from '../data/seed'
import { useApp } from '../store/appStore'

type Tab = 'home' | 'requests' | 'submit' | 'amenities' | 'docs' | 'announcements'

export function TenantPortal({ onExit }: { onExit: () => void }) {
  const {
    tenantId,
    payments,
    requests,
    addRequest,
    announcements,
    amenities,
    docs,
    bookings,
    bookAmenity,
    tenantAutopay,
    setTenantAutopay,
    upgrades,
    resetDemo,
  } = useApp()
  const [tab, setTab] = useState<Tab>('home')
  const [toast, setToast] = useState<string | null>(null)

  const tenant = tenantById(tenantId)!
  const property = propertyById(tenant.propertyId)!
  const myPayments = payments.filter((p) => p.tenantId === tenantId)
  const myRequests = requests.filter((r) => r.tenantId === tenantId)
  const current = myPayments.find((p) => p.period === 'March 2026')
  const myAnnouncements = announcements.filter((a) => a.propertyId === tenant.propertyId)
  const myAmenities = amenities.filter((a) => a.propertyId === tenant.propertyId)
  const myDocs = docs.filter((d) => d.tenantId === tenantId)
  const myBookings = bookings.filter((b) => b.tenantId === tenantId)
  const myUpgrades = upgrades.filter(
    (u) =>
      u.propertyId === tenant.propertyId &&
      (!u.unit || u.unit === tenant.unit),
  )

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<RequestCategory>('general')
  const [priority, setPriority] = useState<RequestPriority>('medium')
  const [preferredWindow, setPreferredWindow] = useState('')

  function flash(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 2800)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !description.trim()) return
    addRequest({
      title: title.trim(),
      description: description.trim(),
      category,
      priority,
      preferredWindow: preferredWindow.trim() || undefined,
    })
    setTitle('')
    setDescription('')
    setCategory('general')
    setPriority('medium')
    setPreferredWindow('')
    setTab('requests')
    flash('Request submitted to your landlord')
  }

  const navItems: { id: Tab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'requests', label: 'My requests' },
    { id: 'submit', label: 'Submit request' },
    { id: 'amenities', label: 'Amenities' },
    { id: 'docs', label: 'Documents' },
    { id: 'announcements', label: 'Announcements' },
  ]

  const nav = (
    <>
      {navItems.map((item) => (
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
          <div style={{ fontSize: '0.85rem', color: 'rgba(242,247,244,0.72)', lineHeight: 1.45 }}>
            Signed in as <strong style={{ color: '#fff' }}>{tenant.name}</strong>
            <br />
            {property.name} · {unitLabel(tenant.unit)}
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
                  Pay status, amenities, building news, and Portico Assist — everything residents
                  reach for most.
                </p>
              </div>
            </header>

            <section className="metrics">
              <div className="metric">
                <div className="label">March balance</div>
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
                <div className="value" style={{ fontSize: '1.4rem' }}>
                  {formatDate(tenant.leaseEnd)}
                </div>
                <div className="hint">{property.address}</div>
              </div>
              <div className="metric">
                <div className="label">Amenity bookings</div>
                <div className="value">{myBookings.length}</div>
                <div className="hint">upcoming reservations</div>
              </div>
            </section>

            <div className="two-col">
              <section className="panel">
                <div className="panel-head">
                  <h2>Rent & autopay</h2>
                </div>
                <label className="toggle" style={{ marginBottom: 16 }}>
                  <input
                    type="checkbox"
                    checked={tenantAutopay}
                    onChange={(e) => {
                      setTenantAutopay(e.target.checked)
                      flash(e.target.checked ? 'Autopay enabled' : 'Autopay turned off')
                    }}
                  />
                  Autopay on the 1st via ACH
                </label>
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
                        <td>
                          {currency(p.amountPaid)} / {currency(p.amountDue)}
                        </td>
                        <td>
                          <span className={`badge ${p.status}`}>{p.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <div style={{ display: 'grid', gap: 14 }}>
                <section className="panel" style={{ marginBottom: 0 }}>
                  <div className="panel-head">
                    <h2>Need something fixed?</h2>
                  </div>
                  <p style={{ color: 'var(--ink-soft)', marginBottom: 14 }}>
                    Submit a repair, request work, or ask a question. Add a preferred time window so
                    visits fit your day.
                  </p>
                  <button type="button" className="btn" onClick={() => setTab('submit')}>
                    Submit a request
                  </button>
                </section>

                <section className="panel" style={{ marginBottom: 0 }}>
                  <div className="panel-head">
                    <h2>Home upgrades</h2>
                  </div>
                  {myUpgrades.length === 0 ? (
                    <p className="empty" style={{ padding: 0 }}>
                      No unit upgrades on file.
                    </p>
                  ) : (
                    <div className="list-stack">
                      {myUpgrades.map((u) => (
                        <div key={u.id} className="announce-item" style={{ padding: '8px 0' }}>
                          <h3 style={{ fontSize: '1rem' }}>{u.title}</h3>
                          <p style={{ color: 'var(--ink-soft)', fontSize: '0.88rem' }}>
                            Completed {formatDate(u.completedAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            <section className="panel">
              <div className="panel-head">
                <h2>Latest from the building</h2>
                <button type="button" className="btn small secondary" onClick={() => setTab('announcements')}>
                  View all
                </button>
              </div>
              <div className="list-stack">
                {myAnnouncements.slice(0, 2).map((a) => (
                  <article key={a.id} className="announce-item">
                    <h3>{a.title}</h3>
                    <p style={{ color: 'var(--ink-soft)' }}>{a.body}</p>
                    <div className="request-meta">
                      <span>{formatDate(a.postedAt)}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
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
                      <p style={{ color: 'var(--ink-soft)' }}>{r.description}</p>
                      <div className="request-meta">
                        <span>Opened {formatDate(r.createdAt)}</span>
                        <span>Updated {formatDate(r.updatedAt)}</span>
                        {r.preferredWindow && <span>Window: {r.preferredWindow}</span>}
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
                  Report maintenance, request work to be performed, or ask your landlord a question.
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
                  <label htmlFor="window">Preferred time window</label>
                  <input
                    id="window"
                    value={preferredWindow}
                    onChange={(e) => setPreferredWindow(e.target.value)}
                    placeholder="e.g. Weekdays after 5pm"
                  />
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

        {tab === 'amenities' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Resident perks</div>
                <h1>Amenities</h1>
                <p>Reserve the rooftop, guest parking, or bike bay in a couple of taps.</p>
              </div>
            </header>
            <section className="panel">
              <div className="list-stack">
                {myAmenities.map((a) => {
                  const taken = new Set(
                    myBookings.filter((b) => b.amenityId === a.id).map((b) => b.slot),
                  )
                  return (
                    <article key={a.id} className="amenity-item">
                      <h3>{a.name}</h3>
                      <p style={{ color: 'var(--ink-soft)' }}>{a.description}</p>
                      <div className="slot-row">
                        {a.slots.map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            className="btn small secondary"
                            disabled={taken.has(slot)}
                            onClick={() => {
                              bookAmenity(a.id, slot)
                              flash(`Booked ${a.name} · ${slot}`)
                            }}
                          >
                            {taken.has(slot) ? `Booked · ${slot}` : slot}
                          </button>
                        ))}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
            {myBookings.length > 0 && (
              <section className="panel">
                <div className="panel-head">
                  <h2>Your bookings</h2>
                </div>
                <div className="timeline">
                  {myBookings.map((b) => {
                    const amenity = amenities.find((a) => a.id === b.amenityId)
                    return (
                      <span key={b.id} className="chip paid">
                        {amenity?.name} · {b.slot}
                      </span>
                    )
                  })}
                </div>
              </section>
            )}
          </>
        )}

        {tab === 'docs' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Paperwork</div>
                <h1>Documents</h1>
                <p>Lease, receipts, and resident guides in one quiet shelf.</p>
              </div>
            </header>
            <section className="panel">
              <div className="list-stack">
                {myDocs.map((d) => (
                  <article key={d.id} className="doc-item">
                    <div className="request-meta">
                      <span className="badge info">{d.kind}</span>
                      <span>Updated {formatDate(d.updatedAt)}</span>
                    </div>
                    <h3>{d.title}</h3>
                    <div className="actions">
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() => flash('Sample document opened (demo)')}
                      >
                        Open
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        {tab === 'announcements' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Building board</div>
                <h1>Announcements</h1>
                <p>Notices from your landlord about amenities, quiet hours, and seasonal work.</p>
              </div>
            </header>
            <section className="panel">
              <div className="list-stack">
                {myAnnouncements.map((a) => (
                  <article key={a.id} className="announce-item">
                    <h3>{a.title}</h3>
                    <p style={{ color: 'var(--ink-soft)' }}>{a.body}</p>
                    <div className="request-meta">
                      <span>{formatDate(a.postedAt)}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      <Chatbot />
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
