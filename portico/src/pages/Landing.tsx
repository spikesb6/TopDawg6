import { BrandMark } from '../components/BrandMark'
import type { Role } from '../data/seed'

const HERO =
  'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=2200&q=80'

export function Landing({ onEnter }: { onEnter: (role: Role) => void }) {
  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Primary">
        <BrandMark light />
      </nav>
      <section className="hero">
        <div className="hero-media" aria-hidden="true">
          <img src={HERO} alt="" />
        </div>
        <div className="hero-copy">
          <div className="brand-hero">Portico</div>
          <p className="lede">
            Property stewardship with spatial clarity — rent, repairs, risk, and renewals in one
            composed desk.
          </p>
          <div className="cta-row">
            <button type="button" className="btn" onClick={() => onEnter('landlord')}>
              Enter as landlord
            </button>
            <button type="button" className="btn secondary" onClick={() => onEnter('tenant')}>
              Enter as tenant
            </button>
          </div>
          <p className="sample-note">Sample portfolio ready on both sides.</p>
        </div>
      </section>
    </div>
  )
}
