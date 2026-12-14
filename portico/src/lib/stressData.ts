import {
  TENANTS,
  type MaintenanceRequest,
  type RentPayment,
  type RequestCategory,
  type RequestPriority,
  type RequestStatus,
  type Tenant,
} from '../data/seed'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const CATEGORIES: RequestCategory[] = [
  'plumbing',
  'electrical',
  'hvac',
  'appliance',
  'general',
  'question',
]
const PRIORITIES: RequestPriority[] = ['low', 'medium', 'high', 'urgent']
const STATUSES: RequestStatus[] = ['open', 'in_progress', 'scheduled', 'resolved']

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function periodLabel(year: number, monthIndex: number) {
  return `${MONTHS[monthIndex]} ${year}`
}

function dueDate(year: number, monthIndex: number) {
  return `${year}-${pad(monthIndex + 1)}-01`
}

/** Deterministic pseudo-random in [0, 1). */
function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export interface StressBundle {
  tenants: Tenant[]
  payments: RentPayment[]
  requests: MaintenanceRequest[]
  meta: {
    tenantCount: number
    months: number
    paymentCount: number
    requestCount: number
    openDelinquencies: number
  }
}

/**
 * Build a heavy portfolio for stress testing.
 * Default: 120 tenants × 24 months of rent + 400 maintenance tickets.
 */
export function buildStressBundle(options?: {
  tenantCount?: number
  months?: number
  requestCount?: number
}): StressBundle {
  const tenantCount = options?.tenantCount ?? 120
  const months = options?.months ?? 24
  const requestCount = options?.requestCount ?? 400

  const base = TENANTS
  const tenants: Tenant[] = []
  for (let i = 0; i < tenantCount; i++) {
    const template = base[i % base.length]
    const propertyId = template.propertyId
    tenants.push({
      ...template,
      id: `stress-t${i}`,
      name: `Resident ${i + 1}`,
      email: `resident${i + 1}@example.com`,
      unit: `${(i % 24) + 1}${String.fromCharCode(65 + (i % 4))}`,
      propertyId,
      phone: `(503) 555-${String(1000 + i).slice(-4)}`,
      monthlyRent: 1800 + (i % 20) * 50,
      deposit: 1800 + (i % 20) * 50,
      autopay: i % 3 !== 0,
    })
  }

  const payments: RentPayment[] = []
  // End at March 2026 and walk backward.
  let year = 2026
  let monthIndex = 2 // March
  for (let m = 0; m < months; m++) {
    const period = periodLabel(year, monthIndex)
    const due = dueDate(year, monthIndex)
    for (let i = 0; i < tenants.length; i++) {
      const tenant = tenants[i]
      const roll = rand(i * 97 + m * 13 + 7)
      let status: RentPayment['status'] = 'paid'
      let daysLate = 0
      let amountPaid = tenant.monthlyRent
      let paidDate: string | undefined = due
      let note: string | undefined

      if (m === 0 && roll > 0.82) {
        status = 'late'
        daysLate = 2 + Math.floor(roll * 12)
        amountPaid = 0
        paidDate = undefined
        note = 'Stress open delinquency'
      } else if (m === 0 && roll > 0.74) {
        status = 'partial'
        amountPaid = Math.round(tenant.monthlyRent * 0.5)
        note = 'Stress partial payment'
      } else if (roll > 0.92) {
        status = 'missed'
        daysLate = 30
        amountPaid = 0
        paidDate = undefined
        note = 'Historic missed (stress)'
        // Recover most historic misses so they don't all alert
        if (m > 0) {
          status = 'late'
          daysLate = 9
          amountPaid = tenant.monthlyRent
          paidDate = due
          note = 'Paid late after miss (stress)'
        }
      } else if (roll > 0.8) {
        status = 'paid'
        daysLate = 1 + Math.floor(roll * 10)
        amountPaid = tenant.monthlyRent
        paidDate = due
      }

      payments.push({
        id: `stress-pay-${i}-${year}-${monthIndex}`,
        tenantId: tenant.id,
        propertyId: tenant.propertyId,
        period,
        amountDue: tenant.monthlyRent,
        amountPaid,
        dueDate: due,
        paidDate,
        status,
        method: tenant.autopay ? 'ACH' : 'Card',
        daysLate,
        note,
      })
    }

    monthIndex -= 1
    if (monthIndex < 0) {
      monthIndex = 11
      year -= 1
    }
  }

  const requests: MaintenanceRequest[] = []
  for (let i = 0; i < requestCount; i++) {
    const tenant = tenants[i % tenants.length]
    const created = new Date(Date.UTC(2026, 1, 1 + (i % 28), 10, i % 60))
    requests.push({
      id: `stress-req-${i}`,
      tenantId: tenant.id,
      propertyId: tenant.propertyId,
      title: `Stress ticket #${i + 1}`,
      description: `Generated maintenance item ${i + 1} for load testing the queue and alert fan-out.`,
      category: CATEGORIES[i % CATEGORIES.length],
      priority: PRIORITIES[i % PRIORITIES.length],
      status: STATUSES[i % STATUSES.length],
      createdAt: created.toISOString(),
      updatedAt: created.toISOString(),
      unit: tenant.unit,
      preferredWindow: i % 2 === 0 ? 'Weekdays after 5pm' : undefined,
    })
  }

  const openDelinquencies = payments.filter(
    (p) =>
      (p.status === 'late' || p.status === 'missed' || p.status === 'partial') &&
      p.amountPaid < p.amountDue,
  ).length

  return {
    tenants,
    payments,
    requests,
    meta: {
      tenantCount: tenants.length,
      months,
      paymentCount: payments.length,
      requestCount: requests.length,
      openDelinquencies,
    },
  }
}
