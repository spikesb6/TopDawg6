import { Landing } from './pages/Landing'
import { LandlordDashboard } from './pages/LandlordDashboard'
import { TenantPortal } from './pages/TenantPortal'
import { AppProvider, useApp } from './store/appStore'

function Shell() {
  const { role, setRole } = useApp()

  if (!role) {
    return <Landing onEnter={setRole} />
  }

  if (role === 'landlord') {
    return <LandlordDashboard onExit={() => setRole(null)} />
  }

  return <TenantPortal onExit={() => setRole(null)} />
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
