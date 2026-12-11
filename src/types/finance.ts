/**
 * src/types/finance.ts
 * ----------------------------------------------------------------------------
 * Strictly typed domain model for the ATLAS Capital architectural CFO simulator.
 *
 * Covers:
 *  - USD asset / liability primitives
 *  - Double-entry financial statements (P&L, Balance Sheet, Cash Flow)
 *  - 3D structural modules (floors, land plot, foundation upgrade)
 *  - Deal term-sheets (debt, trade credit, equity dilution)
 *  - The live simulation / game state and monthly records
 * ----------------------------------------------------------------------------
 */

/* ----------------------------------------------------------------------------
 * 1. STRUCTURAL / BUILDING DOMAIN
 * -------------------------------------------------------------------------- */

/** The four buildable commercial floor programs. */
export type FloorType = 'retail' | 'office' | 'datacenter' | 'logistics';

/** Static commercial specification for a floor type (the "catalog" entry). */
export interface FloorSpec {
  type: FloorType;
  /** Human-readable program name, e.g. "Corporate Office Floor". */
  label: string;
  /** Gross floor plate area in square feet. */
  plateAreaSqFt: number;
  /** One-time construction CapEx in USD. */
  capexUSD: number;
  /** Scheduled gross monthly rental revenue in USD. */
  baseMonthlyRevenueUSD: number;
  /** Base monthly operating expense (before vertical multiplier) in USD. */
  baseMonthlyOpExUSD: number;
  /** Relative structural dead-load contribution (1.0 = standard office plate). */
  structuralLoadFactor: number;
  /** Short program blurb for the UI. */
  description: string;
}

/** A constructed (or under-construction) floor on the tower. */
export interface BuildingFloor {
  id: string;
  /** 1-based level index, 1 = ground retail / lobby. */
  level: number;
  type: FloorType;
  plateAreaSqFt: number;
  /** Effective monthly revenue (after vacancies / shocks) for the latest month. */
  monthlyRevenueUSD: number;
  /** Effective monthly OpEx (after vertical multiplier / tariff shocks). */
  monthlyOpExUSD: number;
  /** True once the floor is built and revenue-generating. */
  isConstructed: boolean;
  /** Simulation month in which construction completed. */
  constructionMonth: number;
  /** Net lease yield proxy for the floor (annualised). */
  netYieldPct: number;
}

/** The surveyed land parcel the tower sits on. */
export interface LandParcel {
  id: string;
  /** Legal description, shown on the term sheet. */
  legalDescription: string;
  /** Carried book value of the land in USD (not depreciated). */
  bookValueUSD: number;
  /** Plot width (X) in metres for the 3D scene. */
  widthM: number;
  /** Plot depth (Z) in metres for the 3D scene. */
  depthM: number;
}

/* ----------------------------------------------------------------------------
 * 2. TREASURY / MULTI-ASSET ACCOUNTS
 * -------------------------------------------------------------------------- */

/** The multi-asset treasury stack. All figures in USD. */
export interface TreasuryState {
  /** Liquid operating cash. Can go negative -> insolvency. */
  cashUSD: number;
  /** US Treasury Bills, 4.5% APY compounded monthly, locked 3-month tranches. */
  tBillsUSD: number;
  /** Equities / index funds, variable monthly return, instantly liquid. */
  equitiesUSD: number;
  /** Fixed assets gross (sum of all construction CapEx). */
  fixedAssetsGrossUSD: number;
  /** Accumulated straight-line depreciation (120-month useful life). */
  accumulatedDepreciationUSD: number;
  /** Tenant / client invoices on Net-30 / Net-60 terms (cash arrives later). */
  accountsReceivableUSD: number;
}

/* ----------------------------------------------------------------------------
 * 3. DEBT & CAPITAL STRUCTURE
 * -------------------------------------------------------------------------- */

export type DebtType = 'commercial_loan' | 'construction_loan' | 'revolver';

/** A senior debt instrument on the balance sheet. */
export interface DebtInstrument {
  id: string;
  name: string;
  type: DebtType;
  /** Outstanding principal at origination. */
  originalPrincipalUSD: number;
  /** Outstanding principal now. */
  principalUSD: number;
  /** Annual percentage rate (APY) on the facility. */
  interestRateAPY: number;
  /** Scheduled monthly debt service (principal + interest) in USD. */
  monthlyDebtServiceUSD: number;
  /** Total term in months. */
  termMonths: number;
  /** Remaining months of scheduled payments. */
  remainingMonths: number;
  /** DSCR covenant threshold (default 1.25). */
  covenantDSCRPct: number;
  /** True if frozen by a covenant breach. */
  frozen: boolean;
}

/* ----------------------------------------------------------------------------
 * 4. DEAL TERM-SHEETS
 * -------------------------------------------------------------------------- */

export type DealKind = 'loan' | 'revolver' | 'trade_credit' | 'equity';

/** A proposed / executed commercial term-sheet. */
export interface DealTermSheet {
  id: string;
  kind: DealKind;
  /** Counterparty, e.g. "Meridian Trust Bank" or "Atlas Equity Partners". */
  counterparty: string;
  title: string;
  /** Loan: principal requested. Equity: capital raised. Credit: facility size. */
  principalUSD: number;
  /** Loan: annual rate. Equity: post-money ownership %. Credit: discount %. */
  rateAPY: number;
  /** Loan: term months. Credit: Net payment terms (30 / 60). */
  termMonths: number;
  /** Equity: % of fully-diluted equity issued to the investor. */
  equityPct: number;
  /** Plain-language summary of the commercial terms. */
  summary: string;
  /** Status in the negotiation lifecycle. */
  status: 'draft' | 'countersigned' | 'funded' | 'declined';
}

/* ----------------------------------------------------------------------------
 * 5. MACROECONOMIC SHOCKS
 * -------------------------------------------------------------------------- */

export type MacroShockType =
  | 'rate_hike'
  | 'utility_surge'
  | 'vacancy_spike';

/** A scheduled macroeconomic event. */
export interface MacroShock {
  type: MacroShockType;
  /** Simulation month the shock begins. */
  startMonth: number;
  /** Duration in months the shock remains in force. */
  durationMonths: number;
  /** Human-readable headline. */
  headline: string;
  /** Magnitude, e.g. 0.03 = +3% interest, 0.20 = +20% opex, 0.30 = -30% rent. */
  magnitude: number;
}

/* ----------------------------------------------------------------------------
 * 6. DOUBLE-ENTRY FINANCIAL STATEMENTS (computed monthly)
 * -------------------------------------------------------------------------- */

/** Income Statement (P&L) for a single month. */
export interface IncomeStatement {
  revenueUSD: number;
  operatingExpensesUSD: number;
  netOperatingIncomeUSD: number;
  depreciationUSD: number;
  ebitdaUSD: number;
  interestExpenseUSD: number;
  otherIncomeUSD: number;
  netIncomeUSD: number;
}

/** Balance Sheet snapshot at month-end. */
export interface BalanceSheet {
  // Assets
  cashUSD: number;
  tBillsUSD: number;
  equitiesUSD: number;
  accountsReceivableUSD: number;
  fixedAssetsNetUSD: number;
  landUSD: number;
  totalAssetsUSD: number;
  // Liabilities
  debtPrincipalUSD: number;
  totalLiabilitiesUSD: number;
  // Equity
  retainedEarningsUSD: number;
  contributedCapitalUSD: number;
  totalEquityUSD: number;
  // Sanity check
  balanced: boolean;
}

/** Cash Flow Statement for a single month. */
export interface CashFlowStatement {
  netIncomeUSD: number;
  depreciationAddbackUSD: number;
  accountsReceivableChangeUSD: number;
  operatingCashFlowUSD: number;
  capexUSD: number;
  investingCashFlowUSD: number;
  debtProceedsUSD: number;
  debtPrincipalPaidUSD: number;
  equityProceedsUSD: number;
  financingCashFlowUSD: number;
  netChangeInCashUSD: number;
}

/* ----------------------------------------------------------------------------
 * 7. DERIVED CORPORATE METRICS
 * -------------------------------------------------------------------------- */

export interface CorporateMetrics {
  ebitdaUSD: number;
  /** Monthly cash burn (positive number when cash is being consumed). */
  burnRateUSD: number;
  /** Debt Service Coverage Ratio = NOI / total monthly debt service. */
  dscr: number;
  /** Net operating income (monthly). */
  noiUSD: number;
  /** Annualised net operating income. */
  noiAnnualisedUSD: number;
  /** Total monthly debt service across all facilities. */
  totalDebtServiceUSD: number;
  /** Interest coverage (EBITDA / interest). */
  interestCoverage: number;
}

/* ----------------------------------------------------------------------------
 * 8. SIMULATION STATE & HISTORY
 * -------------------------------------------------------------------------- */

export type GameStatus = 'active' | 'insolvent' | 'covenant_breach';

/** A single month's persisted record for charts & the ledger. */
export interface MonthlyRecord {
  month: number;
  revenueUSD: number;
  opExUSD: number;
  noIUSD: number;
  ebitdaUSD: number;
  netIncomeUSD: number;
  cashUSD: number;
  dscr: number;
  burnRateUSD: number;
  debtServiceUSD: number;
  treasuryValueUSD: number;
  floorsBuilt: number;
}

/** Event emitted during a month advance (for the activity log / toasts). */
export interface SimulationEvent {
  month: number;
  severity: 'info' | 'warning' | 'critical';
  message: string;
}

/** The full, serialisable game state. */
export interface GameState {
  /** Simulation month counter; 0 = pre-game (just funded). */
  month: number;
  treasury: TreasuryState;
  land: LandParcel;
  floors: BuildingFloor[];
  debts: DebtInstrument[];
  /** Deep Caisson Foundation & High-Speed Elevator Core upgrade purchased. */
  deepFoundation: boolean;
  /** Equity ledger. */
  sharesOutstanding: number;
  contributedCapitalUSD: number;
  retainedEarningsUSD: number;
  /** Net payment terms applied to building receivables (30 or 60 days). */
  receivableLagMonths: number;
  /** Outstanding billed receivables awaiting collection (dueMonth = bill month + lag). */
  arQueue: { dueMonth: number; amount: number }[];
  /** Scheduled next macro shock month. */
  nextMacroMonth: number;
  /** Currently active shock, if any. */
  activeShock: MacroShock | null;
  /** Consecutive months DSCR has been below covenant. */
  dscrBreachStreak: number;
  status: GameStatus;
  /** Rolling history of monthly records. */
  history: MonthlyRecord[];
  /** Event log (most recent last). */
  events: SimulationEvent[];
  /** Deterministic PRNG seed (advanced each draw). */
  rngSeed: number;
}

/** Result of advancing the simulation one month. */
export interface AdvanceResult {
  state: GameState;
  /** Statements computed for the month that just elapsed. */
  income: IncomeStatement;
  balance: BalanceSheet;
  cashFlow: CashFlowStatement;
  metrics: CorporateMetrics;
  events: SimulationEvent[];
}
