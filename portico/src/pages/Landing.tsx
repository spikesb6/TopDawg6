import { BrandMark } from '../components/BrandMark'
import type { Role } from '../data/seed'

export function Landing({ onEnter }: { onEnter: (role: Role) => void }) {
  return (
    <div className="landing">
      <nav className="landing-nav">
        <BrandMark light />
      </nav>
      <section className="hero">
        <div className="hero-media" aria-hidden="true">
          <img
            src="https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=2000&q=80"
            alt=""
          />
        </div>
        <div className="hero-copy">
          <div className="brand-hero">Portico</div>
          <p className="lede">
            Property stewardship with alert flows, payment-pattern memory, upgrade-aware rent
            guidance, and a resident portal people actually use.
          </p>
          <div className="cta-row">
            <button type="button" className="btn" onClick={() => onEnter('landlord')}>
              Enter as landlord
            </button>
            <button type="button" className="btn secondary" onClick={() => onEnter('tenant')}>
              Enter as tenant
            </button>
          </div>
          <p className="sample-note">Sample portfolio loaded — explore both sides of the platform.</p>
        </div>
      </section>
    </div>
  )
}
