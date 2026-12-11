# ATLAS Capital — Architectural CFO Command Center

A blueprint-styled commercial-real-estate & corporate-finance simulator that fuses a
**3D CAD architectural viewport** with a **2D CFO financial terminal**.

Built with **Next.js (App Router) · TypeScript · Tailwind CSS · Lucide React ·
Recharts · React Three Fiber / Three.js** in a strict navy/white architectural
drafting aesthetic.

## Run

```bash
npm install
npm run dev      # http://localhost:3000
# or
npm run build && npm run start
```

`npm run typecheck` runs `tsc --noEmit` (zero errors on the typed engine,
components and pages).

## What it does

- **3D CAD Viewport (`Building3DView.tsx`)** — modular structural frame (concrete
  pilings, perimeter columns, floor slabs, central service core, rooftop penthouse)
  with per-program massing (retail colonnade, office mullions, data-center chillers
  & server arrays, logistics docks & trusses). CAD toolbar toggles Solid Massing vs
  X-Ray Wireframe, camera presets (Isometric / Front Elevation / Top Site Plan /
  Free Orbit) and orthographic/perspective. Hover/click any floor for a live callout
  (plate area, structural load %, revenue, OpEx, net yield); hovering a Construct
  button shows a semi-transparent ghost floor. Floors 6+ lock until the **Deep
  Caisson Foundation & Elevator Core** CapEx upgrade ($250,000) visibly widens the
  core & pilings.
- **CFO Terminal (`FinancialDashboard.tsx`)** — live P&L, Balance Sheet, Cash Flow,
  EBITDA, Burn Rate and DSCR with Recharts trend charts.
- **Boardroom (`DealNegotiationModal.tsx`)** — contract-styled term-sheet negotiation
  for commercial loans, Net-30/Net-60 trade credit, or equity dilution.
- **Engine (`lib/financeEngine.ts`)** — pure corporate accounting, structural load
  calculator and monthly ticker with T-Bills (4.5% APY), variable equities,
  straight-line depreciation, Net-30/60 AR lag, DSCR covenant breaches and
  macroeconomic shocks. Failure modes: **Chapter 11 liquidity crunch** (cash < $0)
  and **debt covenant breach** (DSCR < 1.25x for 2 months).

## Project layout

```
src/
  types/finance.ts        Strictly typed domain model
  lib/financeEngine.ts    Pure accounting + simulation engine
  components/
    Building3DView.tsx    R3F CAD viewport
    FinancialDashboard.tsx 2D CFO terminal (Recharts)
    DealNegotiationModal.tsx Boardroom term-sheet
  app/
    layout.tsx, globals.css, page.tsx  Split-screen command center
```
