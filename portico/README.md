# Portico

Property stewardship for landlords and tenants — rent collections, alert workflows, payment-pattern memory, upgrade-aware rent/deposit guidance, insurance & taxes, market balances, and a resident portal with amenities, documents, announcements, and an in-app chatbot.

## Run locally

```bash
cd portico
npm install
npm run dev
```

## Landlord desk

- **Overview** — portfolio pulse and priority alerts
- **Alerts & flow** — acknowledge → act → resolve for late rent, urgent repairs, compliance, and pattern risk
- **Rent ledger** — paid / late / partial / missed history
- **Payment patterns** — reliability scores from late and missed payments
- **Rent & deposit** — renewal suggestions informed by reliability, market hints, and completed upgrades
- **Upgrades** — capex memory with monthly rent uplift estimates
- Maintenance, insurance & taxes, market balances

## Tenant portal

- Rent status + autopay toggle
- Service / work requests with preferred time windows
- Amenity booking (rooftop, guest parking, bike bay)
- Documents and building announcements
- **Portico Assist** chatbot

Sample data persists in `localStorage` (`portico-v2`). Use **Reset sample data** to restore defaults.

## Stress testing

From the landlord Overview, click **Load stress dataset** to inject ~80 synthetic tenants, 24 months of rent history, and hundreds of maintenance tickets (in-memory; not persisted).

```bash
npm run stress      # insights engine budgets (up to 500 tenants / 18k payments)
npm run stress:ui   # Playwright UI thrash against the Vite dev server
```

## Stack

Vite · React · TypeScript
