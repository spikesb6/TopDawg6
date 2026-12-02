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
  INITIAL_BALANCES,
  INITIAL_COMPLIANCE,
  INITIAL_PAYMENTS,
  INITIAL_REQUESTS,
  type ChatMessage,
  type MaintenanceRequest,
  type MarketBalance,
  type RentPayment,
  type RequestCategory,
  type RequestPriority,
  type RequestStatus,
  type Role,
} from '../data/seed'

const STORAGE_KEY = 'portico-v1'

interface Persisted {
  payments: RentPayment[]
  requests: MaintenanceRequest[]
  balances: MarketBalance[]
  chat: ChatMessage[]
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
  }) => void
  updateRequestStatus: (id: string, status: RequestStatus) => void
  balances: MarketBalance[]
  markBalancePaid: (id: string) => void
  compliance: typeof INITIAL_COMPLIANCE
  chat: ChatMessage[]
  sendChat: (text: string) => void
  resetDemo: () => void
  tenantId: string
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
      text: 'Hello — I am Portico Assist. Ask about rent, maintenance, or how to submit a work request.',
      at: new Date().toISOString(),
    },
  ]
}

function botReply(text: string): string {
  const q = text.toLowerCase()
  if (q.includes('rent') || q.includes('pay')) {
    return 'Rent is due on the 1st. You can review your balance on the Home tab. For ACH questions, message your landlord from a service request with category “Question”.'
  }
  if (q.includes('maintenance') || q.includes('repair') || q.includes('fix')) {
    return 'Use Submit Request to open a service ticket. Include the unit, urgency, and photos if helpful. Your landlord sees it instantly on their Maintenance board.'
  }
  if (q.includes('work') || q.includes('plumber') || q.includes('hvac')) {
    return 'Describe the work needed under Submit Request and pick a category (plumbing, HVAC, electrical, appliance, or general). High-urgency tickets are flagged for same-day triage.'
  }
  if (q.includes('insurance') || q.includes('tax')) {
    return 'Insurance and tax calendars are managed by your landlord in Portico. Tenants typically keep renter’s insurance current — ask if a certificate of insurance is required for your lease.'
  }
  if (q.includes('hello') || q.includes('hi') || q.includes('hey')) {
    return 'Welcome. I can help with rent timing, service requests, and what to include when something needs work.'
  }
  return 'I can help with rent status, maintenance requests, and work orders. Try asking “When is rent due?” or “How do I report a leak?”'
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
  const compliance = INITIAL_COMPLIANCE

  useEffect(() => {
    const payload: Persisted = { payments, requests, balances, chat }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  }, [payments, requests, balances, chat])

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
                }
              : p,
          ),
        )
      },
      requests,
      addRequest: ({ title, description, category, priority }) => {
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
      compliance,
      chat,
      sendChat: (text) => {
        const trimmed = text.trim()
        if (!trimmed) return
        const now = new Date().toISOString()
        const userMsg: ChatMessage = {
          id: `u${Date.now()}`,
          role: 'user',
          text: trimmed,
          at: now,
        }
        const botMsg: ChatMessage = {
          id: `b${Date.now() + 1}`,
          role: 'bot',
          text: botReply(trimmed),
          at: now,
        }
        setChat((prev) => [...prev, userMsg, botMsg])
      },
      resetDemo: () => {
        setPayments(INITIAL_PAYMENTS)
        setRequests(INITIAL_REQUESTS)
        setBalances(INITIAL_BALANCES)
        setChat(defaultChat())
        localStorage.removeItem(STORAGE_KEY)
      },
      tenantId: DEMO_TENANT_ID,
    }),
    [role, payments, requests, balances, chat, compliance],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
