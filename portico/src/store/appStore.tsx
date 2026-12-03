import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  DEMO_TENANT_ID,
  INITIAL_AMENITIES,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_BALANCES,
  INITIAL_BOOKINGS,
  INITIAL_COMPLIANCE,
  INITIAL_DOCS,
  INITIAL_PAYMENTS,
  INITIAL_REQUESTS,
  INITIAL_UPGRADES,
  type AlertStatus,
  type AmenityBooking,
  type ChatMessage,
  type MaintenanceRequest,
  type MarketBalance,
  type RentPayment,
  type RequestCategory,
  type RequestPriority,
  type RequestStatus,
  type Role,
} from '../data/seed'
import { buildAlerts, buildRentInsights, buildTenantPatterns } from '../lib/insights'

const STORAGE_KEY = 'portico-v2'

interface Persisted {
  payments: RentPayment[]
  requests: MaintenanceRequest[]
  balances: MarketBalance[]
  chat: ChatMessage[]
  bookings: AmenityBooking[]
  alertStatuses: Record<string, AlertStatus>
  tenantAutopay: boolean
}

interface AppStore {
  role: Role | null
  setRole: (role: Role | null) => void
  payments: RentPayment[]
  markRentPaid: (id: string) => void
  requests: MaintenanceRequest[]
  addRequest: (input: {
    title: string
    description: string
    category: RequestCategory
    priority: RequestPriority
    preferredWindow?: string
  }) => void
  updateRequestStatus: (id: string, status: RequestStatus) => void
  balances: MarketBalance[]
  markBalancePaid: (id: string) => void
  compliance: typeof INITIAL_COMPLIANCE
  upgrades: typeof INITIAL_UPGRADES
  announcements: typeof INITIAL_ANNOUNCEMENTS
  amenities: typeof INITIAL_AMENITIES
  docs: typeof INITIAL_DOCS
  bookings: AmenityBooking[]
  bookAmenity: (amenityId: string, slot: string) => void
  chat: ChatMessage[]
  sendChat: (text: string) => void
  alertStatuses: Record<string, AlertStatus>
  setAlertStatus: (id: string, status: AlertStatus) => void
  tenantAutopay: boolean
  setTenantAutopay: (on: boolean) => void
  resetDemo: () => void
  tenantId: string
  patterns: ReturnType<typeof buildTenantPatterns>
  rentInsights: ReturnType<typeof buildRentInsights>
  alerts: ReturnType<typeof buildAlerts>
}

const AppContext = createContext<AppStore | null>(null)

function load(): Persisted | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as Persisted
  } catch {
    return null
  }
}

function defaultChat(): ChatMessage[] {
  return [
    {
      id: 'm0',
      role: 'bot',
      text: 'Hi — Portico Assist here. Ask about rent, amenities, documents, or how to submit a work request.',
      at: new Date().toISOString(),
    },
  ]
}

function botReply(text: string): string {
  const q = text.toLowerCase()
  if (q.includes('rent') || q.includes('pay')) {
    return 'Rent is due on the 1st. Your Home tab shows the current balance, and Documents holds receipts. Autopay can be toggled under Home.'
  }
  if (q.includes('amenity') || q.includes('rooftop') || q.includes('parking') || q.includes('book')) {
    return 'Open Amenities to reserve the rooftop lounge, guest parking, or bike bay. Pick an open slot and it appears under your bookings.'
  }
  if (q.includes('document') || q.includes('lease') || q.includes('receipt')) {
    return 'Your lease, receipts, and resident handbook live under Documents. They are sample files in this demo.'
  }
  if (q.includes('maintenance') || q.includes('repair') || q.includes('fix') || q.includes('work')) {
    return 'Use Submit Request for repairs or work needed. Add a preferred time window so your landlord can schedule around you.'
  }
  if (q.includes('upgrade') || q.includes('locker') || q.includes('package')) {
    return 'Cedar Court recently added package lockers and unit upgrades like quartz counters. Check Announcements for building updates.'
  }
  if (q.includes('deposit')) {
    return 'Security deposits are set in your lease. Landlords may review deposit levels when payment patterns or unit upgrades change — ask before renewal.'
  }
  if (q.includes('hello') || q.includes('hi') || q.includes('hey')) {
    return 'Welcome. I can help with rent timing, amenities, documents, and service requests.'
  }
  return 'Try asking about rent due dates, booking amenities, documents, or how to report a repair.'
}

export function AppProvider({ children }: { children: ReactNode }) {
  const saved = load()
  const [role, setRole] = useState<Role | null>(null)
  const [payments, setPayments] = useState<RentPayment[]>(
    saved?.payments ?? INITIAL_PAYMENTS,
  )
  const [requests, setRequests] = useState<MaintenanceRequest[]>(
    saved?.requests ?? INITIAL_REQUESTS,
  )
  const [balances, setBalances] = useState<MarketBalance[]>(
    saved?.balances ?? INITIAL_BALANCES,
  )
  const [chat, setChat] = useState<ChatMessage[]>(saved?.chat ?? defaultChat())
  const [bookings, setBookings] = useState<AmenityBooking[]>(
    saved?.bookings ?? INITIAL_BOOKINGS,
  )
  const [alertStatuses, setAlertStatuses] = useState<Record<string, AlertStatus>>(
    saved?.alertStatuses ?? {},
  )
  const [tenantAutopay, setTenantAutopay] = useState(saved?.tenantAutopay ?? true)

  useEffect(() => {
    const payload: Persisted = {
      payments,
      requests,
      balances,
      chat,
      bookings,
      alertStatuses,
      tenantAutopay,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  }, [payments, requests, balances, chat, bookings, alertStatuses, tenantAutopay])

  const patterns = useMemo(() => buildTenantPatterns(payments), [payments])
  const rentInsights = useMemo(
    () => buildRentInsights(payments, INITIAL_UPGRADES),
    [payments],
  )
  const alerts = useMemo(
    () =>
      buildAlerts({
        payments,
        requests,
        balances,
        overrides: alertStatuses,
      }),
    [payments, requests, balances, alertStatuses],
  )

  const value = useMemo<AppStore>(
    () => ({
      role,
      setRole,
      payments,
      markRentPaid: (id) => {
        setPayments((prev) =>
          prev.map((p) =>
            p.id === id
              ? {
                  ...p,
                  status: 'paid',
                  amountPaid: p.amountDue,
                  paidDate: new Date().toISOString().slice(0, 10),
                  method: p.method ?? 'Manual',
                  daysLate: 0,
                }
              : p,
          ),
        )
      },
      requests,
      addRequest: ({ title, description, category, priority, preferredWindow }) => {
        const now = new Date().toISOString()
        const next: MaintenanceRequest = {
          id: `r${Date.now()}`,
          tenantId: DEMO_TENANT_ID,
          propertyId: 'p1',
          title,
          description,
          category,
          priority,
          status: 'open',
          createdAt: now,
          updatedAt: now,
          unit: '2B',
          preferredWindow,
        }
        setRequests((prev) => [next, ...prev])
      },
      updateRequestStatus: (id, status) => {
        setRequests((prev) =>
          prev.map((r) =>
            r.id === id
              ? { ...r, status, updatedAt: new Date().toISOString() }
              : r,
          ),
        )
      },
      balances,
      markBalancePaid: (id) => {
        setBalances((prev) =>
          prev.map((b) => (b.id === id ? { ...b, status: 'paid' } : b)),
        )
      },
      compliance: INITIAL_COMPLIANCE,
      upgrades: INITIAL_UPGRADES,
      announcements: INITIAL_ANNOUNCEMENTS,
      amenities: INITIAL_AMENITIES,
      docs: INITIAL_DOCS,
      bookings,
      bookAmenity: (amenityId, slot) => {
        setBookings((prev) => [
          {
            id: `bk${Date.now()}`,
            amenityId,
            tenantId: DEMO_TENANT_ID,
            slot,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ])
      },
      chat,
      sendChat: (text) => {
        const trimmed = text.trim()
        if (!trimmed) return
        const now = new Date().toISOString()
        setChat((prev) => [
          ...prev,
          { id: `u${Date.now()}`, role: 'user', text: trimmed, at: now },
          { id: `b${Date.now() + 1}`, role: 'bot', text: botReply(trimmed), at: now },
        ])
      },
      alertStatuses,
      setAlertStatus: (id, status) => {
        setAlertStatuses((prev) => ({ ...prev, [id]: status }))
      },
      tenantAutopay,
      setTenantAutopay,
      resetDemo: () => {
        setPayments(INITIAL_PAYMENTS)
        setRequests(INITIAL_REQUESTS)
        setBalances(INITIAL_BALANCES)
        setChat(defaultChat())
        setBookings(INITIAL_BOOKINGS)
        setAlertStatuses({})
        setTenantAutopay(true)
        localStorage.removeItem(STORAGE_KEY)
      },
      tenantId: DEMO_TENANT_ID,
      patterns,
      rentInsights,
      alerts,
    }),
    [
      role,
      payments,
      requests,
      balances,
      chat,
      bookings,
      alertStatuses,
      tenantAutopay,
      patterns,
      rentInsights,
      alerts,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
