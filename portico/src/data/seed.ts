export type Role = 'landlord' | 'tenant'

export type PaymentStatus = 'paid' | 'pending' | 'late' | 'partial'

export type RequestStatus = 'open' | 'in_progress' | 'scheduled' | 'resolved'
export type RequestPriority = 'low' | 'medium' | 'high' | 'urgent'
export type RequestCategory =
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'appliance'
  | 'general'
  | 'question'

export interface Property {
  id: string
  name: string
  address: string
  units: number
  image: string
  monthlyRentTotal: number
  equityNote: string
}

export interface Tenant {
  id: string
  name: string
  email: string
  unit: string
  propertyId: string
  leaseEnd: string
  phone: string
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

export interface ChatMessage {
  id: string
  role: 'bot' | 'user'
  text: string
  at: string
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
  },
  {
    id: 't2',
    name: 'Jordan Blake',
    email: 'j.blake@email.com',
    unit: '1A',
    propertyId: 'p1',
    leaseEnd: '2026-11-30',
    phone: '(503) 555-0198',
  },
  {
    id: 't3',
    name: 'Sam Rivera',
    email: 'sam.rivera@email.com',
    unit: 'Unit A',
    propertyId: 'p2',
    leaseEnd: '2027-01-15',
    phone: '(206) 555-0117',
  },
  {
    id: 't4',
    name: 'Alex Morgan',
    email: 'alex.morgan@email.com',
    unit: 'Main',
    propertyId: 'p3',
    leaseEnd: '2027-05-01',
    phone: '(541) 555-0164',
  },
]

/** Demo tenant session — Maya Chen at Cedar Court */
export const DEMO_TENANT_ID = 't1'

export const INITIAL_PAYMENTS: RentPayment[] = [
  {
    id: 'pay1',
    tenantId: 't1',
    propertyId: 'p1',
    period: 'March 2026',
    amountDue: 2300,
    amountPaid: 2300,
    dueDate: '2026-03-01',
    paidDate: '2026-02-28',
    status: 'paid',
    method: 'ACH',
  },
  {
    id: 'pay2',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'March 2026',
    amountDue: 2100,
    amountPaid: 0,
    dueDate: '2026-03-01',
    status: 'late',
  },
  {
    id: 'pay3',
    tenantId: 't3',
    propertyId: 'p2',
    period: 'March 2026',
    amountDue: 2600,
    amountPaid: 2600,
    dueDate: '2026-03-01',
    paidDate: '2026-03-01',
    status: 'paid',
    method: 'Card',
  },
  {
    id: 'pay4',
    tenantId: 't4',
    propertyId: 'p3',
    period: 'March 2026',
    amountDue: 2750,
    amountPaid: 1375,
    dueDate: '2026-03-01',
    paidDate: '2026-03-01',
    status: 'partial',
    method: 'ACH',
  },
  {
    id: 'pay5',
    tenantId: 't1',
    propertyId: 'p1',
    period: 'February 2026',
    amountDue: 2300,
    amountPaid: 2300,
    dueDate: '2026-02-01',
    paidDate: '2026-01-30',
    status: 'paid',
    method: 'ACH',
  },
  {
    id: 'pay6',
    tenantId: 't2',
    propertyId: 'p1',
    period: 'February 2026',
    amountDue: 2100,
    amountPaid: 2100,
    dueDate: '2026-02-01',
    paidDate: '2026-02-03',
    status: 'paid',
    method: 'Check',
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

export function currency(n: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n)
}

export function formatDate(iso: string) {
  // Date-only values (YYYY-MM-DD) are calendar dates — parse as local noon to avoid UTC shift.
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
