export type Role = 'landlord' | 'tenant'

export type PaymentStatus = 'paid' | 'pending' | 'late' | 'partial' | 'missed'

export type RequestStatus = 'open' | 'in_progress' | 'scheduled' | 'resolved'
export type RequestPriority = 'low' | 'medium' | 'high' | 'urgent'
export type RequestCategory =
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'appliance'
  | 'general'
  | 'question'

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'info'
export type AlertStatus = 'new' | 'acknowledged' | 'in_progress' | 'resolved'

export interface Property {
  id: string
  name: string
  address: string
  units: number
  image: string
  monthlyRentTotal: number
  equityNote: string
  marketRentHint: number
}

export interface Tenant {
  id: string
  name: string
  email: string
  unit: string
  propertyId: string
  leaseEnd: string
  phone: string
  monthlyRent: number
  deposit: number
  moveIn: string
  autopay: boolean
}

export interface RentPayment {
  id: string
  tenantId: string
  propertyId: string
  period: string
  amountDue: number
  amountPaid: number
  dueDate: string
  paidDate?: string
  status: PaymentStatus
  method?: string
  daysLate?: number
  note?: string
}

export interface MaintenanceRequest {
  id: string
  tenantId: string
  propertyId: string
  title: string
  description: string
  category: RequestCategory
  priority: RequestPriority
  status: RequestStatus
  createdAt: string
  updatedAt: string
  unit: string
  preferredWindow?: string
}

export interface ComplianceItem {
  id: string
  propertyId: string
  type: 'insurance' | 'tax' | 'permit'
  label: string
  provider?: string
  amount: number
  dueDate: string
  status: 'current' | 'due_soon' | 'overdue' | 'paid'
  notes: string
}

export interface MarketBalance {
  id: string
  propertyId: string
  label: string
  category: 'mortgage' | 'hoa' | 'utility' | 'vendor' | 'assessment'
  amount: number
  dueDate: string
  status: 'upcoming' | 'due' | 'overdue' | 'paid'
}

export interface PropertyUpgrade {
  id: string
  propertyId: string
  unit?: string
  title: string
  completedAt: string
  cost: number
  rentUpliftMonthly: number
  depositSuggestion: number
  notes: string
}

export interface Announcement {
  id: string
  propertyId: string
  title: string
  body: string
  postedAt: string
  audience: 'all' | 'tenants'
}

export interface Amenity {
  id: string
  propertyId: string
  name: string
  description: string
  slots: string[]
}

export interface AmenityBooking {
  id: string
  amenityId: string
  tenantId: string
  slot: string
  createdAt: string
}

export interface ResidentDoc {
  id: string
  tenantId: string
  title: string
  kind: 'lease' | 'receipt' | 'notice' | 'guide'
  updatedAt: string
}

export interface ChatMessage {
  id: string
  role: 'bot' | 'user'
  text: string
  at: string
}

export interface AlertItem {
  id: string
  severity: AlertSeverity
  title: string
  detail: string
  createdAt: string
  status: AlertStatus
  category: 'rent' | 'maintenance' | 'compliance' | 'balance' | 'insight'
  relatedTenantId?: string
  relatedPropertyId?: string
  actionHint: string
}

export const PROPERTIES: Property[] = [
  {
    id: 'p1',
    name: 'Cedar Court Residences',
    address: '1842 Maple Grove Ave, Portland, OR',
    units: 8,
    image:
      'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1600&q=80',
    monthlyRentTotal: 18400,
    equityNote: 'Stabilized multifamily · 94% occupied',
    marketRentHint: 2450,
  },
  {
    id: 'p2',
    name: 'Harbor Lane Duplex',
    address: '77 Harbor Lane, Seattle, WA',
    units: 2,
    image:
      'https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&w=1600&q=80',
    monthlyRentTotal: 5200,
    equityNote: 'Owner-adjacent duplex · both units leased',
    marketRentHint: 2750,
  },
  {
    id: 'p3',
    name: 'Willow Single Family',
    address: '409 Willow Street, Bend, OR',
    units: 1,
    image:
      'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1600&q=80',
    monthlyRentTotal: 2750,
    equityNote: 'Long-term tenant · renewing May 2027',
    marketRentHint: 2950,
  },
]

export const TENANTS: Tenant[] = [
  {
    id: 't1',
    name: 'Maya Chen',
    email: 'maya.chen@email.com',
    unit: '2B',
    propertyId: 'p1',
    leaseEnd: '2027-03-31',
    phone: '(503) 555-0142',
    monthlyRent: 2300,
    deposit: 2300,
    moveIn: '2024-04-01',
    autopay: true,
  },
  {
    id: 't2',
    name: 'Jordan Blake',
    email: 'j.blake@email.com',
    unit: '1A',
    propertyId: 'p1',
    leaseEnd: '2026-11-30',
    phone: '(503) 555-0198',
    monthlyRent: 2100,
    deposit: 2100,
    moveIn: '2023-12-01',
    autopay: false,
  },
  {
    id: 't3',
    name: 'Sam Rivera',
    email: 'sam.rivera@email.com',
    unit: 'Unit A',
    propertyId: 'p2',
    leaseEnd: '2027-01-15',
    phone: '(206) 555-0117',
    monthlyRent: 2600,
    deposit: 2600,
    moveIn: '2025-01-15',
    autopay: true,
  },
  {
    id: 't4',
    name: 'Alex Morgan',
    email: 'alex.morgan@email.com',
    unit: 'Main',
    propertyId: 'p3',
    leaseEnd: '2027-05-01',
    phone: '(541) 555-0164',
    monthlyRent: 2750,
    deposit: 2750,
    moveIn: '2022-05-01',
    autopay: false,
  },
]

/** Demo tenant session — Maya Chen at Cedar Court */
export const DEMO_TENANT_ID = 't1'

export const INITIAL_PAYMENTS: RentPayment[] = [
  // Maya — reliable
  {
    id: 'pay-m1',
    tenantId: 't1',
    propertyId: 'p1',
    period: 'March 2026',
    amountDue: 2300,
    amountPaid: 2300,
    dueDate: '2026-03-01',
    paidDate: '2026-02-28',
    status: 'paid',
    method: 'ACH',
    daysLate: 0,
  },
  {
    id: 'pay-m2',
    tenantId: 't1',
    propertyId: 'p1',
    period: 'February 2026',
    amountDue: 2300,
    amountPaid: 2300,
    dueDate: '2026-02-01',
    paidDate: '2026-01-30',
    status: 'paid',
    method: 'ACH',
    daysLate: 0,
  },
  {
    id: 'pay-m3',
    tenantId: 't1',
    propertyId: 'p1',
    period: 'January 2026',
    amountDue: 2300,
    amountPaid: 2300,
    dueDate: '2026-01-01',
    paidDate: '2025-12-30',
    status: 'paid',
    method: 'ACH',
    daysLate: 0,
  },
  {
    id: 'pay-m4',
    tenantId: 't1',
    propertyId: 'p1',
    period: 'December 2025',
    amountDue: 2300,
    amountPaid: 2300,
    dueDate: '2025-12-01',
    paidDate: '2025-11-29',
    status: 'paid',
    method: 'ACH',
    daysLate: 0,
  },
  // Jordan — late / missed pattern
  {
    id: 'pay-j1',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'March 2026',
    amountDue: 2100,
    amountPaid: 0,
    dueDate: '2026-03-01',
    status: 'late',
    daysLate: 2,
    note: 'No payment received after grace period',
  },
  {
    id: 'pay-j2',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'February 2026',
    amountDue: 2100,
    amountPaid: 2100,
    dueDate: '2026-02-01',
    paidDate: '2026-02-09',
    status: 'late',
    method: 'Check',
    daysLate: 8,
    note: 'Paid 8 days late',
  },
  {
    id: 'pay-j3',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'January 2026',
    amountDue: 2100,
    amountPaid: 0,
    dueDate: '2026-01-01',
    status: 'missed',
    daysLate: 31,
    note: 'Missed — recovered with February catch-up plan',
  },
  {
    id: 'pay-j4',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'December 2025',
    amountDue: 2100,
    amountPaid: 2100,
    dueDate: '2025-12-01',
    paidDate: '2025-12-06',
    status: 'late',
    method: 'Card',
    daysLate: 5,
  },
  {
    id: 'pay-j5',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'November 2025',
    amountDue: 2100,
    amountPaid: 2100,
    dueDate: '2025-11-01',
    paidDate: '2025-11-12',
    status: 'late',
    method: 'Check',
    daysLate: 11,
  },
  // Sam — solid
  {
    id: 'pay-s1',
    tenantId: 't3',
    propertyId: 'p2',
    period: 'March 2026',
    amountDue: 2600,
    amountPaid: 2600,
    dueDate: '2026-03-01',
    paidDate: '2026-03-01',
    status: 'paid',
    method: 'Card',
    daysLate: 0,
  },
  {
    id: 'pay-s2',
    tenantId: 't3',
    propertyId: 'p2',
    period: 'February 2026',
    amountDue: 2600,
    amountPaid: 2600,
    dueDate: '2026-02-01',
    paidDate: '2026-02-01',
    status: 'paid',
    method: 'Card',
    daysLate: 0,
  },
  // Alex — partial
  {
    id: 'pay-a1',
    tenantId: 't4',
    propertyId: 'p3',
    period: 'March 2026',
    amountDue: 2750,
    amountPaid: 1375,
    dueDate: '2026-03-01',
    paidDate: '2026-03-01',
    status: 'partial',
    method: 'ACH',
    daysLate: 0,
    note: 'Half paid — remainder promised by the 10th',
  },
  {
    id: 'pay-a2',
    tenantId: 't4',
    propertyId: 'p3',
    period: 'February 2026',
    amountDue: 2750,
    amountPaid: 2750,
    dueDate: '2026-02-01',
    paidDate: '2026-02-02',
    status: 'paid',
    method: 'ACH',
    daysLate: 1,
  },
]

export const INITIAL_REQUESTS: MaintenanceRequest[] = [
  {
    id: 'r1',
    tenantId: 't1',
    propertyId: 'p1',
    title: 'Kitchen faucet dripping',
    description:
      'The cold water side drips overnight. Started about a week ago and is getting louder.',
    category: 'plumbing',
    priority: 'medium',
    status: 'in_progress',
    createdAt: '2026-02-24T14:20:00Z',
    updatedAt: '2026-02-26T09:10:00Z',
    unit: '2B',
    preferredWindow: 'Weekdays after 4pm',
  },
  {
    id: 'r2',
    tenantId: 't2',
    propertyId: 'p1',
    title: 'Hallway light flickering',
    description: 'Entry hallway fixture flickers after dark. Might be a ballast or loose wire.',
    category: 'electrical',
    priority: 'high',
    status: 'scheduled',
    createdAt: '2026-02-22T18:05:00Z',
    updatedAt: '2026-02-27T11:00:00Z',
    unit: '1A',
    preferredWindow: 'Anytime Tuesday',
  },
  {
    id: 'r3',
    tenantId: 't3',
    propertyId: 'p2',
    title: 'Heat pump not warming',
    description: 'Unit A heat pump runs but air stays cool. Outside temps have been mid-40s.',
    category: 'hvac',
    priority: 'urgent',
    status: 'open',
    createdAt: '2026-03-01T08:40:00Z',
    updatedAt: '2026-03-01T08:40:00Z',
    unit: 'Unit A',
    preferredWindow: 'ASAP',
  },
  {
    id: 'r4',
    tenantId: 't4',
    propertyId: 'p3',
    title: 'Dryer not spinning',
    description: 'Dryer powers on and heats, but drum will not turn. Belongs to the unit.',
    category: 'appliance',
    priority: 'medium',
    status: 'resolved',
    createdAt: '2026-02-10T16:00:00Z',
    updatedAt: '2026-02-14T13:22:00Z',
    unit: 'Main',
  },
]

export const INITIAL_COMPLIANCE: ComplianceItem[] = [
  {
    id: 'c1',
    propertyId: 'p1',
    type: 'insurance',
    label: 'Landlord policy renewal',
    provider: 'Pacific Mutual',
    amount: 4820,
    dueDate: '2026-04-15',
    status: 'due_soon',
    notes: 'Dwelling + liability. Broker reviewing deductible options.',
  },
  {
    id: 'c2',
    propertyId: 'p1',
    type: 'tax',
    label: 'Q1 property tax installment',
    provider: 'Multnomah County',
    amount: 6120,
    dueDate: '2026-03-15',
    status: 'due_soon',
    notes: 'Escrow shortfall of $340 this quarter.',
  },
  {
    id: 'c3',
    propertyId: 'p2',
    type: 'insurance',
    label: 'Hazard insurance',
    provider: 'Northshore Cover',
    amount: 1860,
    dueDate: '2026-06-01',
    status: 'current',
    notes: 'Paid annually. Certificate on file.',
  },
  {
    id: 'c4',
    propertyId: 'p3',
    type: 'tax',
    label: 'Annual property tax',
    provider: 'Deschutes County',
    amount: 3980,
    dueDate: '2026-11-15',
    status: 'current',
    notes: 'Single installment preferred.',
  },
  {
    id: 'c5',
    propertyId: 'p2',
    type: 'permit',
    label: 'Rental business license',
    provider: 'City of Seattle',
    amount: 120,
    dueDate: '2026-02-28',
    status: 'overdue',
    notes: 'Renewal portal open — submit before late fee.',
  },
]

export const INITIAL_BALANCES: MarketBalance[] = [
  {
    id: 'b1',
    propertyId: 'p1',
    label: 'First Pacific mortgage',
    category: 'mortgage',
    amount: 9840.22,
    dueDate: '2026-03-05',
    status: 'due',
  },
  {
    id: 'b2',
    propertyId: 'p1',
    label: 'HOA quarterly assessment',
    category: 'hoa',
    amount: 960,
    dueDate: '2026-04-01',
    status: 'upcoming',
  },
  {
    id: 'b3',
    propertyId: 'p2',
    label: 'Water & sewer — shared meter',
    category: 'utility',
    amount: 214.56,
    dueDate: '2026-03-12',
    status: 'due',
  },
  {
    id: 'b4',
    propertyId: 'p1',
    label: 'Landscape vendor — March',
    category: 'vendor',
    amount: 450,
    dueDate: '2026-03-10',
    status: 'upcoming',
  },
  {
    id: 'b5',
    propertyId: 'p3',
    label: 'Mortgage — Bend Credit Union',
    category: 'mortgage',
    amount: 1892.4,
    dueDate: '2026-03-01',
    status: 'overdue',
  },
]

export const INITIAL_UPGRADES: PropertyUpgrade[] = [
  {
    id: 'u1',
    propertyId: 'p1',
    unit: '2B',
    title: 'Quartz counters + faucet upgrade',
    completedAt: '2025-11-12',
    cost: 4200,
    rentUpliftMonthly: 85,
    depositSuggestion: 0,
    notes: 'Completed during turnover; market comps support +$75–$95.',
  },
  {
    id: 'u2',
    propertyId: 'p1',
    unit: '1A',
    title: 'In-unit washer/dryer install',
    completedAt: '2025-09-03',
    cost: 2100,
    rentUpliftMonthly: 110,
    depositSuggestion: 100,
    notes: 'High amenity lift for 1-beds on Maple Grove.',
  },
  {
    id: 'u3',
    propertyId: 'p1',
    title: 'Lobby access + package lockers',
    completedAt: '2026-01-20',
    cost: 8600,
    rentUpliftMonthly: 25,
    depositSuggestion: 0,
    notes: 'Building-wide amenity; allocate across units at renewal.',
  },
  {
    id: 'u4',
    propertyId: 'p3',
    unit: 'Main',
    title: 'Heat pump replacement',
    completedAt: '2025-08-18',
    cost: 7800,
    rentUpliftMonthly: 120,
    depositSuggestion: 0,
    notes: 'Efficiency upgrade; supports rent closer to market hint.',
  },
  {
    id: 'u5',
    propertyId: 'p2',
    unit: 'Unit A',
    title: 'Bathroom refresh',
    completedAt: '2025-10-02',
    cost: 3100,
    rentUpliftMonthly: 60,
    depositSuggestion: 50,
    notes: 'Tile + vanity. Modest lift at next lease.',
  },
]

export const INITIAL_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'an1',
    propertyId: 'p1',
    title: 'Package lockers are live',
    body: 'Use your unit code at the lobby wall. Oversized items still go to the office until Friday 5pm.',
    postedAt: '2026-02-18T16:00:00Z',
    audience: 'tenants',
  },
  {
    id: 'an2',
    propertyId: 'p1',
    title: 'Quiet hours reminder',
    body: 'Courtesy hours are 10pm–7am. Thank you for keeping common halls clear of bikes and strollers.',
    postedAt: '2026-02-01T12:00:00Z',
    audience: 'tenants',
  },
  {
    id: 'an3',
    propertyId: 'p1',
    title: 'Spring HVAC filter check',
    body: 'Maintenance will offer free filter swaps March 12–14. Leave a note on your door if you want one.',
    postedAt: '2026-03-01T09:00:00Z',
    audience: 'tenants',
  },
]

export const INITIAL_AMENITIES: Amenity[] = [
  {
    id: 'am1',
    propertyId: 'p1',
    name: 'Rooftop lounge',
    description: 'Reserved seating and grill. Max 8 guests.',
    slots: ['Fri 5–7pm', 'Sat 11am–1pm', 'Sat 3–5pm', 'Sun 12–2pm'],
  },
  {
    id: 'am2',
    propertyId: 'p1',
    name: 'Guest parking',
    description: 'Spot G-4 overnight pass.',
    slots: ['Tonight', 'Tomorrow night', 'Weekend pass'],
  },
  {
    id: 'am3',
    propertyId: 'p1',
    name: 'Bike room deep-clean bay',
    description: 'Bring your own supplies; 45-minute window.',
    slots: ['Wed 6pm', 'Thu 6pm', 'Sat 9am'],
  },
]

export const INITIAL_BOOKINGS: AmenityBooking[] = [
  {
    id: 'bk1',
    amenityId: 'am1',
    tenantId: 't1',
    slot: 'Sat 3–5pm',
    createdAt: '2026-02-20T11:00:00Z',
  },
]

export const INITIAL_DOCS: ResidentDoc[] = [
  {
    id: 'd1',
    tenantId: 't1',
    title: 'Lease agreement — Unit 2B',
    kind: 'lease',
    updatedAt: '2024-04-01',
  },
  {
    id: 'd2',
    tenantId: 't1',
    title: 'February rent receipt',
    kind: 'receipt',
    updatedAt: '2026-01-30',
  },
  {
    id: 'd3',
    tenantId: 't1',
    title: 'Resident handbook',
    kind: 'guide',
    updatedAt: '2025-09-01',
  },
  {
    id: 'd4',
    tenantId: 't1',
    title: 'Package locker how-to',
    kind: 'notice',
    updatedAt: '2026-02-18',
  },
]

export function currency(n: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n)
}

export function formatDate(iso: string) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? new Date(`${iso}T12:00:00`)
    : new Date(iso)
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/Los_Angeles',
  }).format(d)
}

export function unitLabel(unit: string) {
  return /^unit\b/i.test(unit.trim()) ? unit : `Unit ${unit}`
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

export function propertyById(id: string) {
  return PROPERTIES.find((p) => p.id === id)
}

export function tenantById(id: string) {
  return TENANTS.find((t) => t.id === id)
}
