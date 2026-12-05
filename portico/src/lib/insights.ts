import {
  INITIAL_COMPLIANCE,
  TENANTS,
  type AlertItem,
  type AlertStatus,
  type MarketBalance,
  type MaintenanceRequest,
  type PropertyUpgrade,
  type RentPayment,
  type Tenant,
  currency,
  propertyById,
} from '../data/seed'

export interface TenantPattern {
  tenantId: string
  tenant: Tenant
  totalTracked: number
  onTime: number
  lateCount: number
  missedCount: number
  partialCount: number
  avgDaysLate: number
  reliability: number
  risk: 'low' | 'moderate' | 'elevated' | 'high'
  timeline: RentPayment[]
  summary: string
}

export interface RentInsight {
  tenantId: string
  tenant: Tenant
  currentRent: number
  currentDeposit: number
  upgradeUplift: number
  marketGap: number
  suggestedRent: number
  suggestedDeposit: number
  rationale: string[]
  posture: 'hold' | 'raise_rent' | 'raise_deposit' | 'raise_both' | 'caution'
}

function reliabilityScore(p: {
  totalTracked: number
  onTime: number
  latePaidCount: number
  openLateCount: number
  missedCount: number
  partialCount: number
  avgDaysLate: number
}) {
  if (p.totalTracked === 0) return 70
  // Start high and subtract weighted events so a single 1-day slip does not collapse the score.
  let score = 100
  score -= p.missedCount * 22
  score -= p.openLateCount * 14
  score -= p.latePaidCount * 7
  score -= p.partialCount * 8
  score -= Math.min(12, Math.round(p.avgDaysLate))
  // Reward a clean on-time streak.
  score += Math.min(8, p.onTime * 2)
  return Math.max(15, Math.min(100, Math.round(score)))
}

function riskFromScore(
  score: number,
  missed: number,
  openLate: number,
  latePaid: number,
): TenantPattern['risk'] {
  if (missed >= 1 || openLate >= 2 || score < 40) return 'high'
  if (openLate >= 1 || latePaid >= 3 || score < 62) return 'elevated'
  if (latePaid >= 1 || score < 82) return 'moderate'
  return 'low'
}

export function buildTenantPatterns(
  payments: RentPayment[],
  tenants: Tenant[] = TENANTS,
): TenantPattern[] {
  const byTenant = new Map<string, RentPayment[]>()
  for (const payment of payments) {
    const list = byTenant.get(payment.tenantId)
    if (list) list.push(payment)
    else byTenant.set(payment.tenantId, [payment])
  }

  return tenants.map((tenant) => {
    const timeline = (byTenant.get(tenant.id) ?? [])
      .slice()
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    const openLate = timeline.filter(
      (p) =>
        (p.status === 'late' || p.status === 'missed') && p.amountPaid < p.amountDue,
    )
    const latePaid = timeline.filter(
      (p) => p.status === 'paid' && (p.daysLate ?? 0) > 0,
    )
    const historicLate = timeline.filter(
      (p) =>
        p.status === 'late' ||
        p.status === 'missed' ||
        ((p.daysLate ?? 0) > 0 && p.status !== 'partial'),
    )
    const missedCount = timeline.filter((p) => p.status === 'missed').length
    const partialCount = timeline.filter(
      (p) => p.status === 'partial' && p.amountPaid < p.amountDue,
    ).length
    const onTime = timeline.filter(
      (p) => p.status === 'paid' && (p.daysLate ?? 0) === 0,
    ).length
    const avgDaysLate =
      historicLate.length === 0
        ? 0
        : Math.round(
            (historicLate.reduce((s, p) => s + (p.daysLate ?? 0), 0) /
              historicLate.length) *
              10,
          ) / 10
    const totalTracked = timeline.length
    const reliability = reliabilityScore({
      totalTracked,
      onTime,
      latePaidCount: latePaid.length,
      openLateCount: openLate.length,
      missedCount,
      partialCount,
      avgDaysLate,
    })
    const risk = riskFromScore(
      reliability,
      missedCount,
      openLate.length,
      latePaid.length,
    )
    let summary = 'Consistently on time.'
    if (risk === 'high') {
      summary = `Pattern of missed or chronic late payments (${missedCount} missed, ${historicLate.length} late events).`
    } else if (risk === 'elevated') {
      summary = `Repeated late payments — average ${avgDaysLate} days late when delayed.`
    } else if (risk === 'moderate') {
      summary = 'Mostly current with occasional delays worth watching.'
    }

    return {
      tenantId: tenant.id,
      tenant,
      totalTracked,
      onTime,
      lateCount: historicLate.length,
      missedCount,
      partialCount,
      avgDaysLate,
      reliability,
      risk,
      timeline,
      summary,
    }
  })
}

export function buildRentInsights(
  payments: RentPayment[],
  upgrades: PropertyUpgrade[],
  tenants: Tenant[] = TENANTS,
): RentInsight[] {
  const patterns = buildTenantPatterns(payments, tenants)
  return patterns.map((pattern) => {
    const tenant = pattern.tenant
    const property = propertyById(tenant.propertyId)
    const unitUpgrades = upgrades.filter(
      (u) => u.propertyId === tenant.propertyId && u.unit === tenant.unit,
    )
    const buildingShare = upgrades.filter(
      (u) => u.propertyId === tenant.propertyId && !u.unit,
    )
    const upgradeUplift =
      unitUpgrades.reduce((s, u) => s + u.rentUpliftMonthly, 0) +
      buildingShare.reduce((s, u) => s + u.rentUpliftMonthly, 0)
    const depositBump = [...unitUpgrades, ...buildingShare].reduce(
      (s, u) => s + u.depositSuggestion,
      0,
    )
    const marketGap = Math.max(0, (property?.marketRentHint ?? tenant.monthlyRent) - tenant.monthlyRent)
    const rationale: string[] = []

    let suggestedRent = tenant.monthlyRent
    let suggestedDeposit = tenant.deposit
    let posture: RentInsight['posture'] = 'hold'

    if (pattern.risk === 'low' && (upgradeUplift > 0 || marketGap > 50)) {
      const raise = Math.round(Math.min(upgradeUplift + marketGap * 0.35, marketGap || upgradeUplift))
      suggestedRent = tenant.monthlyRent + Math.max(raise, upgradeUplift > 0 ? upgradeUplift : 0)
      posture = 'raise_rent'
      if (upgradeUplift > 0) {
        rationale.push(
          `Completed upgrades support about ${currency(upgradeUplift)}/mo in added rent.`,
        )
      }
      if (marketGap > 50) {
        rationale.push(
          `Current rent sits ${currency(marketGap)} below local market hint (${currency(property?.marketRentHint ?? 0)}).`,
        )
      }
      rationale.push('Strong payment reliability supports a renewal increase.')
    } else if (pattern.risk === 'moderate' && upgradeUplift > 0) {
      suggestedRent = tenant.monthlyRent + Math.round(upgradeUplift * 0.6)
      posture = 'raise_rent'
      rationale.push('Modest upgrade-backed increase; keep monitoring payment timing.')
    }

    if (pattern.risk === 'elevated' || pattern.risk === 'high') {
      const depositLift = Math.max(
        250,
        Math.round(tenant.monthlyRent * (pattern.risk === 'high' ? 0.5 : 0.25)),
      )
      suggestedDeposit = tenant.deposit + depositLift + depositBump
      posture = posture === 'raise_rent' ? 'raise_both' : 'raise_deposit'
      if (pattern.risk === 'high') posture = 'caution'
      rationale.push(
        `${pattern.missedCount} missed and ${pattern.lateCount} late payments in recent history.`,
      )
      rationale.push(
        `Consider raising deposit toward ${currency(suggestedDeposit)} at renewal or requiring autopay.`,
      )
      if (upgradeUplift > 0 && pattern.risk !== 'high') {
        rationale.push(
          `Upgrades could still justify ${currency(Math.round(upgradeUplift * 0.4))}/mo later once payments stabilize.`,
        )
        suggestedRent = tenant.monthlyRent + Math.round(upgradeUplift * 0.4)
      } else if (pattern.risk === 'high') {
        suggestedRent = tenant.monthlyRent
        rationale.push('Hold rent increases until the late/missed pattern cools.')
      }
    }

    if (rationale.length === 0) {
      rationale.push('No material change suggested from payment history or upgrades.')
    }

    return {
      tenantId: tenant.id,
      tenant,
      currentRent: tenant.monthlyRent,
      currentDeposit: tenant.deposit,
      upgradeUplift,
      marketGap,
      suggestedRent,
      suggestedDeposit,
      rationale,
      posture,
    }
  })
}

export function buildAlerts(input: {
  payments: RentPayment[]
  requests: MaintenanceRequest[]
  balances: MarketBalance[]
  overrides?: Record<string, AlertStatus>
  tenants?: Tenant[]
}): AlertItem[] {
  const {
    payments,
    requests,
    balances,
    overrides = {},
    tenants = TENANTS,
  } = input
  const tenantIndex = new Map(tenants.map((t) => [t.id, t]))
  const patterns = buildTenantPatterns(payments, tenants)
  const now = '2026-03-03T12:00:00Z'
  const alerts: AlertItem[] = []

  for (const p of payments) {
    const outstanding = p.amountDue - p.amountPaid
    // Only alert on currently open delinquencies — settled late history stays in Patterns.
    if ((p.status === 'late' || p.status === 'missed') && outstanding > 0) {
      const tenant = tenantIndex.get(p.tenantId)
      alerts.push({
        id: `alert-rent-${p.id}`,
        severity: p.status === 'missed' ? 'critical' : 'high',
        title: `${p.status === 'missed' ? 'Missed' : 'Late'} rent — ${tenant?.name ?? 'Tenant'}`,
        detail: `${p.period}: ${currency(outstanding)} outstanding${p.daysLate ? ` · ${p.daysLate} days late` : ''}.`,
        createdAt: p.dueDate,
        status: 'new',
        category: 'rent',
        relatedTenantId: p.tenantId,
        relatedPropertyId: p.propertyId,
        actionHint:
          p.status === 'missed'
            ? 'Send demand notice and log a payment plan.'
            : 'Send reminder and offer ACH enrollment.',
      })
    }
    if (p.status === 'partial' && outstanding > 0) {
      const tenant = tenantIndex.get(p.tenantId)
      alerts.push({
        id: `alert-partial-${p.id}`,
        severity: 'medium',
        title: `Partial rent — ${tenant?.name ?? 'Tenant'}`,
        detail: `${currency(p.amountPaid)} of ${currency(p.amountDue)} received for ${p.period}.`,
        createdAt: p.paidDate ?? p.dueDate,
        status: 'new',
        category: 'rent',
        relatedTenantId: p.tenantId,
        relatedPropertyId: p.propertyId,
        actionHint: 'Confirm remainder date and document the promise.',
      })
    }
  }

  for (const pattern of patterns) {
    if (pattern.risk === 'high' || pattern.risk === 'elevated') {
      alerts.push({
        id: `alert-pattern-${pattern.tenantId}`,
        severity: pattern.risk === 'high' ? 'critical' : 'high',
        title: `Payment pattern risk — ${pattern.tenant.name}`,
        detail: pattern.summary,
        createdAt: now,
        status: 'new',
        category: 'insight',
        relatedTenantId: pattern.tenantId,
        relatedPropertyId: pattern.tenant.propertyId,
        actionHint:
          pattern.risk === 'high'
            ? 'Review deposit increase and require autopay at renewal.'
            : 'Open pattern history and decide on deposit or reminder cadence.',
      })
    }
  }

  for (const r of requests) {
    if (r.priority === 'urgent' && r.status !== 'resolved') {
      alerts.push({
        id: `alert-maint-${r.id}`,
        severity: 'critical',
        title: `Urgent maintenance — ${r.title}`,
        detail: `${r.unit} · ${r.category}`,
        createdAt: r.createdAt,
        status: r.status === 'open' ? 'new' : 'in_progress',
        category: 'maintenance',
        relatedTenantId: r.tenantId,
        relatedPropertyId: r.propertyId,
        actionHint: 'Dispatch vendor today and update the tenant.',
      })
    }
  }

  for (const c of INITIAL_COMPLIANCE) {
    if (c.status === 'overdue' || c.status === 'due_soon') {
      alerts.push({
        id: `alert-comp-${c.id}`,
        severity: c.status === 'overdue' ? 'high' : 'medium',
        title: c.label,
        detail: `${c.type} · due ${c.dueDate} · ${currency(c.amount)}`,
        createdAt: c.dueDate,
        status: 'new',
        category: 'compliance',
        relatedPropertyId: c.propertyId,
        actionHint: c.status === 'overdue' ? 'Pay or renew immediately.' : 'Schedule payment this week.',
      })
    }
  }

  for (const b of balances) {
    if (b.status === 'overdue' || b.status === 'due') {
      alerts.push({
        id: `alert-bal-${b.id}`,
        severity: b.status === 'overdue' ? 'high' : 'medium',
        title: b.label,
        detail: `${b.category} · ${currency(b.amount)}`,
        createdAt: b.dueDate,
        status: 'new',
        category: 'balance',
        relatedPropertyId: b.propertyId,
        actionHint: 'Clear balance and mark paid in the ledger.',
      })
    }
  }

  return alerts
    .map((a) => ({ ...a, status: overrides[a.id] ?? a.status }))
    .sort((a, b) => {
      const rank = { critical: 0, high: 1, medium: 2, info: 3 }
      if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity]
      return b.createdAt.localeCompare(a.createdAt)
    })
}
