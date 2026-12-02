import { useMemo, useState } from 'react'
import { BrandMark } from '../components/BrandMark'
import {
  PROPERTIES,
  TENANTS,
  currency,
  formatDate,
  plural,
  propertyById,
  tenantById,
  unitLabel,
} from '../data/seed'
import { useApp } from '../store/appStore'

type Tab = 'overview' | 'rent' | 'maintenance' | 'compliance' | 'balances'

const NAV: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'rent', label: 'Rent ledger' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'compliance', label: 'Insurance & taxes' },
  { id: 'balances', label: 'Market balances' },
]

export function LandlordDashboard({ onExit }: { onExit: () => void }) {
  const {
    payments,
    markRentPaid,
    requests,
    updateRequestStatus,
    compliance,
    balances,
    markBalancePaid,
    resetDemo,
  } = useApp()
  const [tab, setTab] = useState<Tab>('overview')

  const collected = payments
    .filter((p) => p.period === 'March 2026')
    .reduce((s, p) => s + p.amountPaid, 0)
  const due = payments
    .filter((p) => p.period === 'March 2026')
    .reduce((s, p) => s + p.amountDue, 0)
  const openTickets = requests.filter((r) => r.status !== 'resolved').length
  const complianceRisk = compliance.filter(
    (c) => c.status === 'overdue' || c.status === 'due_soon',
  ).length
  const balancesDue = balances
    .filter((b) => b.status !== 'paid')
    .reduce((s, b) => s + b.amount, 0)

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
          <div className="brand-sub">Landlord desk</div>
        </div>
        <nav className="nav">{nav}</nav>
        <div className="sidebar-foot">
          <button type="button" className="ghost-btn" onClick={resetDemo}>
            Reset sample data
          </button>
          <button type="button" className="ghost-btn" onClick={onExit}>
            Leave desk
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="mobile-nav" style={{ marginBottom: 18 }}>
          {nav}
        </div>

        {tab === 'overview' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Portfolio pulse</div>
                <h1>Everything in one place</h1>
                <p>
                  Track collections, open work, compliance deadlines, and market balances across your
                  holdings.
                </p>
              </div>
            </header>

            <section className="metrics">
              <div className="metric">
                <div className="label">March collected</div>
                <div className="value">{currency(collected)}</div>
                <div className="hint">of {currency(due)} billed</div>
              </div>
              <div className="metric">
                <div className="label">Open maintenance</div>
                <div className="value">{openTickets}</div>
                <div className="hint">across all properties</div>
              </div>
              <div className="metric">
                <div className="label">Compliance watch</div>
                <div className="value">{complianceRisk}</div>
                <div className="hint">due soon or overdue</div>
              </div>
              <div className="metric">
                <div className="label">Balances outstanding</div>
                <div className="value">{currency(balancesDue)}</div>
                <div className="hint">mortgage, HOA, vendors</div>
              </div>
            </section>

            <section className="property-grid">
              {PROPERTIES.map((p, i) => (
                <article
                  key={p.id}
                  className="property-tile"
                  style={{ animationDelay: `${i * 0.08}s` }}
                >
                  <img src={p.image} alt="" />
                  <div className="overlay" />
                  <div className="copy">
                    <h3>{p.name}</h3>
                    <p>
                      {p.address} · {plural(p.units, 'unit')}
                    </p>
                    <p style={{ marginTop: 6 }}>{p.equityNote}</p>
                  </div>
                </article>
              ))}
            </section>
          </>
        )}

        {tab === 'rent' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Collections</div>
                <h1>Rent ledger</h1>
                <p>See who has paid, who is late, and mark receipts as they clear.</p>
              </div>
            </header>
            <section className="panel">
              <div className="panel-head">
                <h2>Current cycle</h2>
                <span>March 2026</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Tenant</th>
                      <th>Property</th>
                      <th>Due</th>
                      <th>Paid</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => {
                      const tenant = tenantById(p.tenantId)
                      const property = propertyById(p.propertyId)
                      return (
                        <tr key={p.id}>
                          <td>
                            <strong>{tenant?.name}</strong>
                            <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                              {tenant ? unitLabel(tenant.unit) : ''}
                            </div>
                          </td>
                          <td>{property?.name}</td>
                          <td>
                            {currency(p.amountDue)}
                            <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                              {formatDate(p.dueDate)}
                            </div>
                          </td>
                          <td>
                            {currency(p.amountPaid)}
                            {p.paidDate && (
                              <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                                {formatDate(p.paidDate)}
                                {p.method ? ` · ${p.method}` : ''}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${p.status}`}>{p.status.replace('_', ' ')}</span>
                          </td>
                          <td>
                            {p.status !== 'paid' && (
                              <button
                                type="button"
                                className="btn small secondary"
                                onClick={() => markRentPaid(p.id)}
                              >
                                Mark paid
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {tab === 'maintenance' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Work queue</div>
                <h1>Maintenance</h1>
                <p>Tenant-submitted service requests and work that needs to be performed.</p>
              </div>
            </header>
            <section className="panel">
              <div className="list-stack">
                {requests.map((r) => {
                  const tenant = tenantById(r.tenantId)
                  const property = propertyById(r.propertyId)
                  return (
                    <article key={r.id} className="request-item">
                      <div className="request-meta">
                        <span className={`badge ${r.status}`}>{r.status.replace('_', ' ')}</span>
                        <span className={`badge ${r.priority}`}>{r.priority}</span>
                        <span style={{ textTransform: 'capitalize' }}>{r.category}</span>
                      </div>
                      <h3>{r.title}</h3>
                      <p style={{ color: 'var(--ink-soft)', fontWeight: 300 }}>{r.description}</p>
                      <div className="request-meta">
                        <span>
                          {tenant?.name} · {r.unit}
                        </span>
                        <span>{property?.name}</span>
                        <span>Opened {formatDate(r.createdAt)}</span>
                      </div>
                      <div className="actions">
                        {r.status !== 'in_progress' && r.status !== 'resolved' && (
                          <button
                            type="button"
                            className="btn small secondary"
                            onClick={() => updateRequestStatus(r.id, 'in_progress')}
                          >
                            Start work
                          </button>
                        )}
                        {r.status !== 'scheduled' && r.status !== 'resolved' && (
                          <button
                            type="button"
                            className="btn small secondary"
                            onClick={() => updateRequestStatus(r.id, 'scheduled')}
                          >
                            Schedule
                          </button>
                        )}
                        {r.status !== 'resolved' && (
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => updateRequestStatus(r.id, 'resolved')}
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          </>
        )}

        {tab === 'compliance' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Risk calendar</div>
                <h1>Insurance & taxes</h1>
                <p>Renewals, installments, and permits that protect each property.</p>
              </div>
            </header>
            <section className="panel">
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Property</th>
                      <th>Amount</th>
                      <th>Due</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compliance.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.label}</strong>
                          <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                            {c.type}
                            {c.provider ? ` · ${c.provider}` : ''}
                          </div>
                          <div style={{ color: 'var(--ink-soft)', fontSize: '0.85rem', marginTop: 4 }}>
                            {c.notes}
                          </div>
                        </td>
                        <td>{propertyById(c.propertyId)?.name}</td>
                        <td>{currency(c.amount)}</td>
                        <td>{formatDate(c.dueDate)}</td>
                        <td>
                          <span className={`badge ${c.status}`}>
                            {c.status.replace('_', ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {tab === 'balances' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Obligations</div>
                <h1>Market balances due</h1>
                <p>Mortgages, HOA dues, utilities, and vendor invoices across the book.</p>
              </div>
            </header>
            <BalancesPanel />
            <section className="panel">
              <div className="panel-head">
                <h2>Line items</h2>
                <span>{balances.filter((b) => b.status !== 'paid').length} open</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Balance</th>
                      <th>Property</th>
                      <th>Amount</th>
                      <th>Due</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {balances.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <strong>{b.label}</strong>
                          <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                            {b.category}
                          </div>
                        </td>
                        <td>{propertyById(b.propertyId)?.name}</td>
                        <td>{currency(b.amount)}</td>
                        <td>{formatDate(b.dueDate)}</td>
                        <td>
                          <span className={`badge ${b.status}`}>{b.status}</span>
                        </td>
                        <td>
                          {b.status !== 'paid' && (
                            <button
                              type="button"
                              className="btn small secondary"
                              onClick={() => markBalancePaid(b.id)}
                            >
                              Mark paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function BalancesPanel() {
  const { balances } = useApp()
  const byCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const b of balances) {
      if (b.status === 'paid') continue
      map.set(b.category, (map.get(b.category) ?? 0) + b.amount)
    }
    return [...map.entries()]
  }, [balances])

  return (
    <section className="metrics">
      {byCategory.map(([cat, amount]) => (
        <div className="metric" key={cat}>
          <div className="label">{cat}</div>
          <div className="value">{currency(amount)}</div>
          <div className="hint">outstanding</div>
        </div>
      ))}
      {TENANTS.length > 0 && byCategory.length === 0 && (
        <div className="metric">
          <div className="label">All clear</div>
          <div className="value">$0</div>
          <div className="hint">No open market balances</div>
        </div>
      )}
    </section>
  )
}
