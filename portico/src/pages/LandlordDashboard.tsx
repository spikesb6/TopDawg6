import { useMemo, useState } from 'react'
import { BrandMark } from '../components/BrandMark'
import { Pager } from '../components/Pager'
import {
  PROPERTIES,
  currency,
  formatDate,
  plural,
  propertyById,
  unitLabel,
  type AlertStatus,
} from '../data/seed'
import { useApp } from '../store/appStore'

const PAGE = 25

type Tab =
  | 'overview'
  | 'alerts'
  | 'rent'
  | 'patterns'
  | 'insights'
  | 'maintenance'
  | 'upgrades'
  | 'compliance'
  | 'balances'

export function LandlordDashboard({ onExit }: { onExit: () => void }) {
  const {
    payments,
    markRentPaid,
    requests,
    updateRequestStatus,
    compliance,
    balances,
    markBalancePaid,
    upgrades,
    alerts,
    setAlertStatus,
    patterns,
    rentInsights,
    findTenant,
    stressMode,
    stressMeta,
    loadStressDataset,
    resetDemo,
  } = useApp()
  const [tab, setTab] = useState<Tab>('overview')
  const [rentPage, setRentPage] = useState(0)
  const [alertPage, setAlertPage] = useState(0)
  const [patternPage, setPatternPage] = useState(0)
  const [insightPage, setInsightPage] = useState(0)
  const [maintPage, setMaintPage] = useState(0)

  const openAlerts = alerts.filter((a) => a.status !== 'resolved')
  const resolvedAlerts = alerts.filter((a) => a.status === 'resolved')
  const collected = payments
    .filter((p) => p.period === 'March 2026')
    .reduce((s, p) => s + p.amountPaid, 0)
  const due = payments
    .filter((p) => p.period === 'March 2026')
    .reduce((s, p) => s + p.amountDue, 0)
  const openTickets = requests.filter((r) => r.status !== 'resolved').length
  const lateOrMissed = payments.filter(
    (p) =>
      (p.status === 'late' || p.status === 'missed' || p.status === 'partial') &&
      p.amountPaid < p.amountDue,
  ).length
  const balancesDue = balances
    .filter((b) => b.status !== 'paid')
    .reduce((s, b) => s + b.amount, 0)

  const navItems: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'alerts', label: 'Alerts & flow', count: openAlerts.length },
    { id: 'rent', label: 'Rent ledger' },
    { id: 'patterns', label: 'Payment patterns' },
    { id: 'insights', label: 'Rent & deposit' },
    { id: 'maintenance', label: 'Maintenance' },
    { id: 'upgrades', label: 'Upgrades' },
    { id: 'compliance', label: 'Insurance & taxes' },
    { id: 'balances', label: 'Market balances' },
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
          {item.count ? <span className="nav-count">{item.count}</span> : null}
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
                <h1>Command center</h1>
                <p>
                  Collections, alerts, payment patterns, and upgrade-backed rent guidance in one
                  flow.
                </p>
              </div>
              <div className="actions">
                {!stressMode ? (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      loadStressDataset()
                      setRentPage(0)
                      setAlertPage(0)
                      setPatternPage(0)
                      setInsightPage(0)
                      setMaintPage(0)
                    }}
                  >
                    Load stress dataset
                  </button>
                ) : (
                  <button type="button" className="btn secondary" onClick={resetDemo}>
                    Exit stress mode
                  </button>
                )}
                <button type="button" className="btn" onClick={() => setTab('alerts')}>
                  Review {openAlerts.length} alerts
                </button>
              </div>
            </header>

            {stressMode && stressMeta && (
              <section className="panel">
                <div className="panel-head">
                  <h2>Stress dataset active</h2>
                  <span>in-memory · not persisted</span>
                </div>
                <div className="request-meta">
                  <span>{stressMeta.tenantCount} tenants</span>
                  <span>{stressMeta.paymentCount} payments</span>
                  <span>{stressMeta.requestCount} maintenance tickets</span>
                  <span>{stressMeta.openDelinquencies} open delinquencies</span>
                  <span>{openAlerts.length} open alerts</span>
                </div>
              </section>
            )}

            <section className="metrics">
              <div className="metric">
                <div className="label">March collected</div>
                <div className="value">{currency(collected)}</div>
                <div className="hint">of {currency(due)} billed</div>
              </div>
              <div className="metric">
                <div className="label">Open delinquencies</div>
                <div className="value">{lateOrMissed}</div>
                <div className="hint">late, missed, or partial now</div>
              </div>
              <div className="metric">
                <div className="label">Open maintenance</div>
                <div className="value">{openTickets}</div>
                <div className="hint">across all properties</div>
              </div>
              <div className="metric">
                <div className="label">Balances due</div>
                <div className="value">{currency(balancesDue)}</div>
                <div className="hint">mortgage, HOA, vendors</div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>Priority alerts</h2>
                <span>Top of queue</span>
              </div>
              <div className="alert-stack">
                {openAlerts.slice(0, 4).map((a) => (
                  <article key={a.id} className={`alert-card ${a.severity}`}>
                    <div className={`alert-dot ${a.severity}`} />
                    <div>
                      <h3>{a.title}</h3>
                      <p>{a.detail}</p>
                      <div className="alert-meta">{a.actionHint}</div>
                    </div>
                    <span className={`badge ${a.severity}`}>{a.severity}</span>
                  </article>
                ))}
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

        {tab === 'alerts' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Operations flow</div>
                <h1>Alerts & response</h1>
                <p>
                  Work each alert through acknowledge → action → resolve. Late rent, urgent repairs,
                  compliance, and pattern risks surface here.
                </p>
              </div>
            </header>

            <div className="flow-steps">
              <div className="flow-step">
                <div className="n">01</div>
                <p>Detect late, missed, urgent, or overdue items automatically.</p>
              </div>
              <div className="flow-step">
                <div className="n">02</div>
                <p>Acknowledge so the desk knows someone owns it.</p>
              </div>
              <div className="flow-step">
                <div className="n">03</div>
                <p>Follow the action hint — remind, dispatch, or renew.</p>
              </div>
              <div className="flow-step">
                <div className="n">04</div>
                <p>Resolve and keep the pattern history for renewals.</p>
              </div>
            </div>

            <section className="panel">
              <div className="panel-head">
                <h2>Active queue</h2>
                <span>{openAlerts.length} open</span>
              </div>
              <div className="alert-stack">
                {openAlerts.length === 0 ? (
                  <div className="empty">All clear — no open alerts.</div>
                ) : (
                  openAlerts.slice(alertPage * PAGE, alertPage * PAGE + PAGE).map((a) => (
                    <article key={a.id} className={`alert-card ${a.severity}`}>
                      <div className={`alert-dot ${a.severity}`} />
                      <div>
                        <div className="request-meta" style={{ marginBottom: 6 }}>
                          <span className={`badge ${a.status}`}>{a.status.replace('_', ' ')}</span>
                          <span className={`badge ${a.severity}`}>{a.severity}</span>
                          <span style={{ textTransform: 'capitalize' }}>{a.category}</span>
                        </div>
                        <h3>{a.title}</h3>
                        <p>{a.detail}</p>
                        <div className="alert-meta">Next: {a.actionHint}</div>
                        <div className="actions" style={{ marginTop: 10 }}>
                          {a.status === 'new' && (
                            <button
                              type="button"
                              className="btn small secondary"
                              onClick={() => setAlertStatus(a.id, 'acknowledged')}
                            >
                              Acknowledge
                            </button>
                          )}
                          {(a.status === 'new' || a.status === 'acknowledged') && (
                            <button
                              type="button"
                              className="btn small secondary"
                              onClick={() => setAlertStatus(a.id, 'in_progress')}
                            >
                              Start action
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setAlertStatus(a.id, 'resolved' as AlertStatus)}
                          >
                            Resolve
                          </button>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
              <Pager
                page={alertPage}
                pageSize={PAGE}
                total={openAlerts.length}
                onChange={setAlertPage}
              />
            </section>

            {resolvedAlerts.length > 0 && (
              <section className="panel">
                <div className="panel-head">
                  <h2>Resolved</h2>
                  <span>{resolvedAlerts.length}</span>
                </div>
                <div className="alert-stack">
                  {resolvedAlerts.map((a) => (
                    <article key={a.id} className="alert-card" style={{ opacity: 0.72 }}>
                      <div className="alert-dot info" />
                      <div>
                        <div className="request-meta" style={{ marginBottom: 6 }}>
                          <span className="badge resolved">resolved</span>
                          <span style={{ textTransform: 'capitalize' }}>{a.category}</span>
                        </div>
                        <h3>{a.title}</h3>
                        <p>{a.detail}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {tab === 'rent' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Collections</div>
                <h1>Rent ledger</h1>
                <p>Every paid, late, partial, and missed payment stays on the record.</p>
              </div>
            </header>
            <section className="panel">
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Tenant</th>
                      <th>Period</th>
                      <th>Due</th>
                      <th>Paid</th>
                      <th>Late days</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(rentPage * PAGE, rentPage * PAGE + PAGE).map((p) => {
                      const tenant = findTenant(p.tenantId)
                      return (
                        <tr key={p.id}>
                          <td>
                            <strong>{tenant?.name}</strong>
                            <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                              {tenant ? unitLabel(tenant.unit) : ''}
                            </div>
                          </td>
                          <td>{p.period}</td>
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
                          <td>{p.daysLate ?? 0}</td>
                          <td>
                            <span className={`badge ${p.status}`}>{p.status}</span>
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
              <Pager
                page={rentPage}
                pageSize={PAGE}
                total={payments.length}
                onChange={setRentPage}
              />
            </section>
          </>
        )}

        {tab === 'patterns' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">History intelligence</div>
                <h1>Payment patterns</h1>
                <p>
                  Missed and late payments accumulate into a reliability score so renewals are not
                  guesswork.
                </p>
              </div>
            </header>
            <section className="pattern-grid">
              {patterns.slice(patternPage * PAGE, patternPage * PAGE + PAGE).map((pattern) => (
                <article key={pattern.tenantId} className="pattern-card panel" style={{ margin: 0 }}>
                  <div className="pattern-top">
                    <div>
                      <h2 style={{ fontSize: '1.25rem' }}>{pattern.tenant.name}</h2>
                      <p style={{ color: 'var(--sage)', marginTop: 4 }}>
                        {propertyById(pattern.tenant.propertyId)?.name} ·{' '}
                        {unitLabel(pattern.tenant.unit)}
                      </p>
                    </div>
                    <span className={`badge ${pattern.risk}`}>{pattern.risk} risk</span>
                  </div>
                  <p style={{ color: 'var(--ink-soft)' }}>{pattern.summary}</p>
                  <div className="reliability-bar" aria-label="Reliability score">
                    <span style={{ width: `${pattern.reliability}%` }} />
                  </div>
                  <div className="request-meta">
                    <span>Reliability {pattern.reliability}/100</span>
                    <span>{pattern.onTime} on time</span>
                    <span>{pattern.lateCount} late</span>
                    <span>{pattern.missedCount} missed</span>
                    <span>Avg late {pattern.avgDaysLate}d</span>
                  </div>
                  <div className="timeline">
                    {pattern.timeline.slice(0, 12).map((p) => (
                      <span key={p.id} className={`chip ${p.status}`}>
                        {p.period.split(' ')[0]} · {p.status}
                        {p.daysLate ? ` +${p.daysLate}d` : ''}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </section>
            <Pager
              page={patternPage}
              pageSize={PAGE}
              total={patterns.length}
              onChange={setPatternPage}
            />
          </>
        )}

        {tab === 'insights' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Renewal guidance</div>
                <h1>Rent & deposit insights</h1>
                <p>
                  Suggestions weigh payment reliability, completed upgrades, and local market hints
                  before you raise rent or deposit.
                </p>
              </div>
            </header>
            <section className="three-col">
              {rentInsights.slice(insightPage * PAGE, insightPage * PAGE + PAGE).map((insight) => (
                <article key={insight.tenantId} className="insight-card">
                  <div className="request-meta">
                    <span className={`badge ${insight.posture}`}>
                      {insight.posture.replace('_', ' ')}
                    </span>
                  </div>
                  <h3>{insight.tenant.name}</h3>
                  <p style={{ color: 'var(--sage)', fontSize: '0.88rem' }}>
                    {unitLabel(insight.tenant.unit)} ·{' '}
                    {propertyById(insight.tenant.propertyId)?.name}
                  </p>
                  <div className="delta">
                    <div>
                      <div className="label" style={{ color: 'var(--sage)', fontSize: '0.7rem' }}>
                        Suggested rent
                      </div>
                      <strong>{currency(insight.suggestedRent)}</strong>
                      <div style={{ color: 'var(--ink-soft)', fontSize: '0.82rem' }}>
                        now {currency(insight.currentRent)}
                        {insight.suggestedRent !== insight.currentRent
                          ? ` → +${currency(insight.suggestedRent - insight.currentRent)}`
                          : ''}
                      </div>
                    </div>
                    <div>
                      <div className="label" style={{ color: 'var(--sage)', fontSize: '0.7rem' }}>
                        Suggested deposit
                      </div>
                      <strong>{currency(insight.suggestedDeposit)}</strong>
                      <div style={{ color: 'var(--ink-soft)', fontSize: '0.82rem' }}>
                        now {currency(insight.currentDeposit)}
                      </div>
                    </div>
                  </div>
                  <ul>
                    {insight.rationale.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                    {insight.upgradeUplift > 0 && (
                      <li>Upgrade-backed uplift available: {currency(insight.upgradeUplift)}/mo.</li>
                    )}
                  </ul>
                </article>
              ))}
            </section>
            <Pager
              page={insightPage}
              pageSize={PAGE}
              total={rentInsights.length}
              onChange={setInsightPage}
            />
          </>
        )}

        {tab === 'maintenance' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Work queue</div>
                <h1>Maintenance</h1>
                <p>Tenant service requests and work that needs to be performed.</p>
              </div>
            </header>
            <section className="panel">
              <div className="list-stack">
                {requests.slice(maintPage * PAGE, maintPage * PAGE + PAGE).map((r) => {
                  const tenant = findTenant(r.tenantId)
                  const property = propertyById(r.propertyId)
                  return (
                    <article key={r.id} className="request-item">
                      <div className="request-meta">
                        <span className={`badge ${r.status}`}>{r.status.replace('_', ' ')}</span>
                        <span className={`badge ${r.priority}`}>{r.priority}</span>
                        <span style={{ textTransform: 'capitalize' }}>{r.category}</span>
                      </div>
                      <h3>{r.title}</h3>
                      <p style={{ color: 'var(--ink-soft)' }}>{r.description}</p>
                      <div className="request-meta">
                        <span>
                          {tenant?.name} · {unitLabel(r.unit)}
                        </span>
                        <span>{property?.name}</span>
                        <span>Opened {formatDate(r.createdAt)}</span>
                        {r.preferredWindow && <span>Window: {r.preferredWindow}</span>}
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
              <Pager
                page={maintPage}
                pageSize={PAGE}
                total={requests.length}
                onChange={setMaintPage}
              />
            </section>
          </>
        )}

        {tab === 'upgrades' && (
          <>
            <header className="page-head">
              <div>
                <div className="eyebrow">Capex memory</div>
                <h1>Property upgrades</h1>
                <p>
                  Completed improvements feed rent insights — if you invested, Portico remembers the
                  lift.
                </p>
              </div>
            </header>
            <section className="panel">
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Upgrade</th>
                      <th>Property / unit</th>
                      <th>Cost</th>
                      <th>Rent uplift</th>
                      <th>Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {upgrades.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.title}</strong>
                          <div style={{ color: 'var(--ink-soft)', fontSize: '0.85rem', marginTop: 4 }}>
                            {u.notes}
                          </div>
                        </td>
                        <td>
                          {propertyById(u.propertyId)?.name}
                          <div style={{ color: 'var(--sage)', fontSize: '0.85rem' }}>
                            {u.unit ? unitLabel(u.unit) : 'Building-wide'}
                          </div>
                        </td>
                        <td>{currency(u.cost)}</td>
                        <td>+{currency(u.rentUpliftMonthly)}/mo</td>
                        <td>{formatDate(u.completedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
                <p>Mortgages, HOA dues, utilities, and vendor invoices.</p>
              </div>
            </header>
            <BalancesMetrics />
            <section className="panel">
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

function BalancesMetrics() {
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
    </section>
  )
}
