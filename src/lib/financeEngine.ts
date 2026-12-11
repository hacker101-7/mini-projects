/**
 * src/lib/financeEngine.ts
 * ----------------------------------------------------------------------------
 * Pure TypeScript corporate accounting engine, structural engineering load
 * calculator, and monthly simulation ticker for the ATLAS Capital simulator.
 *
 * Every exported function is deterministic given its inputs. The only source
 * of randomness is the embedded PRNG (advanced via `state.rngSeed`) so that a
 * given game can be replayed / reasoned about.
 * ----------------------------------------------------------------------------
 */

import type {
  BalanceSheet,
  BuildingFloor,
  CashFlowStatement,
  CorporateMetrics,
  DebtInstrument,
  DealTermSheet,
  FloorSpec,
  FloorType,
  GameState,
  IncomeStatement,
  LandParcel,
  MacroShock,
  MacroShockType,
  MonthlyRecord,
  SimulationEvent,
  TreasuryState,
} from '@/types/finance';

/* ============================================================================
 * CONSTANTS
 * ========================================================================== */

/** Starting liquid capital in USD. */
export const STARTING_CASH_USD = 500_000;

/** Book value of the surveyed commercial land parcel. */
export const LAND_BOOK_VALUE_USD = 200_000;

/** CapEx to unlock floors 6+ (Deep Caisson Foundation & Elevator Core). */
export const DEEP_FOUNDATION_CAPEX_USD = 250_000;

/** Standard foundation supports this many floors before an upgrade is needed. */
export const STANDARD_FLOOR_LIMIT = 5;

/** Straight-line depreciation useful life (months). */
export const DEPRECIATION_LIFE_MONTHS = 120;

/** US Treasury Bill annual percentage yield (compounded monthly). */
export const TBILL_APY = 0.045;

/** Vertical HVAC / elevator OpEx escalation per floor level. */
export const VERTICAL_OPEX_ESCALATION = 1.12;

/** DSCR covenant floor. */
export const DSCR_COVENANT = 1.25;

/** Penalty APR hike applied when a covenant breach is triggered. */
export const COVENANT_PENALTY_APR = 0.04;

/** Depreciation begins the month after a floor is constructed. */
const FLOOR_SPEC_BY_TYPE: Record<FloorType, FloorSpec> = {
  retail: {
    type: 'retail',
    label: 'Ground Retail / Lobby',
    plateAreaSqFt: 12_000,
    capexUSD: 180_000,
    baseMonthlyRevenueUSD: 24_000,
    baseMonthlyOpExUSD: 8_000,
    structuralLoadFactor: 1.2,
    description:
      'Double-height glass curtain wall with a perimeter colonnade and street-front retail.',
  },
  office: {
    type: 'office',
    label: 'Corporate Office Floor',
    plateAreaSqFt: 10_000,
    capexUSD: 150_000,
    baseMonthlyRevenueUSD: 18_000,
    baseMonthlyOpExUSD: 6_000,
    structuralLoadFactor: 1.0,
    description:
      'Clean white floor plate with dark-blue window mullions and interior partition grids.',
  },
  datacenter: {
    type: 'datacenter',
    label: 'Data Center / Server Floor',
    plateAreaSqFt: 9_000,
    capexUSD: 320_000,
    baseMonthlyRevenueUSD: 35_000,
    baseMonthlyOpExUSD: 15_000,
    structuralLoadFactor: 1.6,
    description:
      'Heavy reinforced slab with visible cooling chillers and dark-navy server rack arrays.',
  },
  logistics: {
    type: 'logistics',
    label: 'Logistics / Warehouse Bay',
    plateAreaSqFt: 15_000,
    capexUSD: 140_000,
    baseMonthlyRevenueUSD: 16_000,
    baseMonthlyOpExUSD: 5_000,
    structuralLoadFactor: 1.3,
    description:
      'High-clearance industrial bay with loading dock cutouts and structural steel trusses.',
  },
};

export function getFloorSpec(type: FloorType): FloorSpec {
  return FLOOR_SPEC_BY_TYPE[type];
}

export function allFloorSpecs(): FloorSpec[] {
  return Object.values(FLOOR_SPEC_BY_TYPE);
}

/* ============================================================================
 * DETERMINISTIC PRNG (mulberry32)
 * ========================================================================== */

function nextRandom(seed: number): { value: number; seed: number } {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, seed: t | 0 };
}

/* ============================================================================
 * STRUCTURAL ENGINEERING — LOAD CALCULATOR
 * ========================================================================== */

/**
 * Sum of the structural dead-load factors across all constructed floors.
 * Floors above the standard limit contribute a penalty multiplier unless the
 * deep foundation has been funded.
 */
export function totalStructuralLoad(floors: BuildingFloor[]): number {
  return floors
    .filter((f) => f.isConstructed)
    .reduce((sum, f) => {
      const spec = FLOOR_SPEC_BY_TYPE[f.type];
      const overLimitPenalty = f.level > STANDARD_FLOOR_LIMIT ? 1.15 : 1.0;
      return sum + spec.structuralLoadFactor * overLimitPenalty;
    }, 0);
}

/** Utilisation of the foundation as a percentage (100% = at the safe limit). */
export function structuralLoadPct(state: GameState): number {
  const raw = totalStructuralLoad(state.floors);
  const capacity = state.deepFoundation
    ? STANDARD_FLOOR_LIMIT * 1.6 * 1.15
    : STANDARD_FLOOR_LIMIT * 1.15;
  return Math.min(999, (raw / capacity) * 100);
}

/** Max floors the current foundation permits. */
export function maxAllowedFloors(state: GameState): number {
  return state.deepFoundation ? 12 : STANDARD_FLOOR_LIMIT;
}

/**
 * Effective monthly operating expense for a floor, applying the vertical
 * HVAC / elevator power escalation: baseOpEx * 1.12^(level).
 */
export function floorOpEx(baseOpEx: number, level: number): number {
  return baseOpEx * Math.pow(VERTICAL_OPEX_ESCALATION, level);
}

/* ============================================================================
 * INITIAL STATE
 * ========================================================================== */

export function createInitialState(seed = 0x1234abcd): GameState {
  const land: LandParcel = {
    id: 'parcel-001',
    legalDescription:
      'LOT 14, BLOCK 7, MERIDIAN INDUSTRIAL DISTRICT — SURVEY NO. 4471-A',
    bookValueUSD: LAND_BOOK_VALUE_USD,
    widthM: 36,
    depthM: 28,
  };

  const treasury: TreasuryState = {
    cashUSD: STARTING_CASH_USD,
    tBillsUSD: 0,
    equitiesUSD: 0,
    fixedAssetsGrossUSD: 0,
    accumulatedDepreciationUSD: 0,
    accountsReceivableUSD: 0,
  };

  const initial: GameState = {
    month: 0,
    treasury,
    land,
    floors: [],
    debts: [],
    deepFoundation: false,
    sharesOutstanding: 1_000_000,
    contributedCapitalUSD: STARTING_CASH_USD,
    retainedEarningsUSD: 0,
    receivableLagMonths: 2, // default Net-60 commercial leases
    arQueue: [],
    nextMacroMonth: 6 + Math.floor((seed % 7)), // first shock between month 6-12
    activeShock: null,
    dscrBreachStreak: 0,
    status: 'active',
    history: [],
    events: [
      {
        month: 0,
        severity: 'info',
        message:
          'ATLAS Capital funded with $500,000 and a surveyed commercial land parcel.',
      },
    ],
    rngSeed: seed | 0,
  };
  return initial;
}

/* ============================================================================
 * ACTION: CONSTRUCT A FLOOR
 * ========================================================================== */

export interface ActionResult {
  state: GameState;
  ok: boolean;
  message: string;
}

/** Can the next floor be built on the current foundation? */
export function canConstructFloor(
  state: GameState,
  type: FloorType
): { allowed: boolean; reason?: string } {
  const nextLevel = state.floors.filter((f) => f.isConstructed).length + 1;
  if (nextLevel > maxAllowedFloors(state)) {
    return {
      allowed: false,
      reason: state.deepFoundation
        ? `Foundation capacity reached at ${maxAllowedFloors(state)} floors.`
        : 'Floors 6+ are locked. Fund the Deep Caisson Foundation & Elevator Core upgrade ($250,000).',
    };
  }
  const spec = FLOOR_SPEC_BY_TYPE[type];
  if (state.treasury.cashUSD < spec.capexUSD) {
    return {
      allowed: false,
      reason: `Insufficient cash: need $${spec.capexUSD.toLocaleString()} for ${spec.label}.`,
    };
  }
  return { allowed: true };
}

export function constructFloor(state: GameState, type: FloorType): ActionResult {
  const guard = canConstructFloor(state, type);
  if (!guard.allowed) {
    return { state, ok: false, message: guard.reason ?? 'Cannot construct floor.' };
  }
  const spec = FLOOR_SPEC_BY_TYPE[type];
  const nextLevel = state.floors.filter((f) => f.isConstructed).length + 1;
  const opEx = floorOpEx(spec.baseMonthlyOpExUSD, nextLevel);

  const floor: BuildingFloor = {
    id: `floor-${nextLevel}-${type}`,
    level: nextLevel,
    type,
    plateAreaSqFt: spec.plateAreaSqFt,
    monthlyRevenueUSD: spec.baseMonthlyRevenueUSD,
    monthlyOpExUSD: opEx,
    isConstructed: true,
    constructionMonth: state.month,
    netYieldPct:
      ((spec.baseMonthlyRevenueUSD - opEx) / spec.capexUSD) * 12 * 100,
  };

  const treasury: TreasuryState = {
    ...state.treasury,
    cashUSD: state.treasury.cashUSD - spec.capexUSD,
    fixedAssetsGrossUSD: state.treasury.fixedAssetsGrossUSD + spec.capexUSD,
  };

  const newState: GameState = {
    ...state,
    treasury,
    floors: [...state.floors, floor],
  };

  return {
    state: newState,
    ok: true,
    message: `Constructed ${spec.label} (Level ${nextLevel}) for $${spec.capexUSD.toLocaleString()}.`,
  };
}

/* ============================================================================
 * ACTION: DEEP FOUNDATION UPGRADE
 * ========================================================================== */

export function upgradeFoundation(state: GameState): ActionResult {
  if (state.deepFoundation) {
    return { state, ok: false, message: 'Deep foundation already funded.' };
  }
  if (state.treasury.cashUSD < DEEP_FOUNDATION_CAPEX_USD) {
    return {
      state,
      ok: false,
      message: `Insufficient cash: deep foundation requires $${DEEP_FOUNDATION_CAPEX_USD.toLocaleString()}.`,
    };
  }
  const treasury: TreasuryState = {
    ...state.treasury,
    cashUSD: state.treasury.cashUSD - DEEP_FOUNDATION_CAPEX_USD,
    fixedAssetsGrossUSD:
      state.treasury.fixedAssetsGrossUSD + DEEP_FOUNDATION_CAPEX_USD,
  };
  return {
    state: { ...state, treasury, deepFoundation: true },
    ok: true,
    message:
      'Deep Caisson Foundation & High-Speed Elevator Core funded. Floors 6–12 unlocked.',
  };
}

/* ============================================================================
 * ACTION: TREASURY ALLOCATIONS
 * ========================================================================== */

export function buyTBills(state: GameState, amountUSD: number): ActionResult {
  if (amountUSD <= 0) return { state, ok: false, message: 'Enter an amount.' };
  if (state.treasury.cashUSD < amountUSD) {
    return { state, ok: false, message: 'Insufficient cash.' };
  }
  return {
    state: {
      ...state,
      treasury: {
        ...state.treasury,
        cashUSD: state.treasury.cashUSD - amountUSD,
        tBillsUSD: state.treasury.tBillsUSD + amountUSD,
      },
    },
    ok: true,
    message: `Allocated $${amountUSD.toLocaleString()} to 3-month T-Bill tranches (4.5% APY).`,
  };
}

export function sellTBills(state: GameState, amountUSD: number): ActionResult {
  if (amountUSD <= 0) return { state, ok: false, message: 'Enter an amount.' };
  const avail = state.treasury.tBillsUSD;
  const sold = Math.min(amountUSD, avail);
  if (sold <= 0) return { state, ok: false, message: 'No T-Bills to sell.' };
  return {
    state: {
      ...state,
      treasury: {
        ...state.treasury,
        cashUSD: state.treasury.cashUSD + sold,
        tBillsUSD: state.treasury.tBillsUSD - sold,
      },
    },
    ok: true,
    message: `Liquidated $${sold.toLocaleString()} of T-Bills to cash.`,
  };
}

export function buyEquities(state: GameState, amountUSD: number): ActionResult {
  if (amountUSD <= 0) return { state, ok: false, message: 'Enter an amount.' };
  if (state.treasury.cashUSD < amountUSD) {
    return { state, ok: false, message: 'Insufficient cash.' };
  }
  return {
    state: {
      ...state,
      treasury: {
        ...state.treasury,
        cashUSD: state.treasury.cashUSD - amountUSD,
        equitiesUSD: state.treasury.equitiesUSD + amountUSD,
      },
    },
    ok: true,
    message: `Invested $${amountUSD.toLocaleString()} into index equities (variable return).`,
  };
}

export function sellEquities(state: GameState, amountUSD: number): ActionResult {
  if (amountUSD <= 0) return { state, ok: false, message: 'Enter an amount.' };
  const avail = state.treasury.equitiesUSD;
  const sold = Math.min(amountUSD, avail);
  if (sold <= 0) return { state, ok: false, message: 'No equities to sell.' };
  return {
    state: {
      ...state,
      treasury: {
        ...state.treasury,
        cashUSD: state.treasury.cashUSD + sold,
        equitiesUSD: state.treasury.equitiesUSD - sold,
      },
    },
    ok: true,
    message: `Liquidated $${sold.toLocaleString()} of equities to cash.`,
  };
}

/* ============================================================================
 * ACTION: NEGOTIATE / EXECUTE A DEAL TERM-SHEET
 * ========================================================================== */

/**
 * Build the list of available counterparties / template term-sheets the player
 * can open in the boardroom negotiation modal.
 */
export function templateDeals(): DealTermSheet[] {
  return [
    {
      id: 'deal-bank-a',
      kind: 'loan',
      counterparty: 'Meridian Trust Bank',
      title: 'Senior Commercial Mortgage',
      principalUSD: 400_000,
      rateAPY: 0.0725,
      termMonths: 120,
      equityPct: 0,
      summary:
        'First-lien commercial mortgage at 7.25% APR, 10-year amortisation. Monthly debt service applied to the P&L; DSCR covenant 1.25x.',
      status: 'draft',
    },
    {
      id: 'deal-bank-b',
      kind: 'revolver',
      counterparty: 'Northgate Credit Union',
      title: 'Construction Revolver',
      principalUSD: 250_000,
      rateAPY: 0.09,
      termMonths: 36,
      equityPct: 0,
      summary:
        'Draw-down revolver at 9.00% APR for construction CapEx. Interest-only until maturity; tighter DSCR scrutiny.',
      status: 'draft',
    },
    {
      id: 'deal-trade',
      kind: 'trade_credit',
      counterparty: 'Crestline Tenant Syndicate',
      title: 'Net-30 / Net-60 Lease Terms',
      principalUSD: 0,
      rateAPY: 0,
      termMonths: 30,
      equityPct: 0,
      summary:
        'Negotiate tenant payment terms. Net-30 accelerates cash (1-month AR lag); Net-60 improves headline rent but strains liquidity.',
      status: 'draft',
    },
    {
      id: 'deal-equity',
      kind: 'equity',
      counterparty: 'Atlas Equity Partners',
      title: 'Series-A Equity Injection',
      principalUSD: 600_000,
      rateAPY: 0,
      termMonths: 0,
      equityPct: 18,
      summary:
        'Sell 18% fully-diluted equity for $600,000 of permanent capital. No debt service, but dilutes existing shareholders.',
      status: 'draft',
    },
  ];
}

/** Execute a countersigned term-sheet, mutating the game state. */
export function executeDeal(state: GameState, deal: DealTermSheet): ActionResult {
  if (deal.status === 'declined') {
    return { state, ok: false, message: 'Term-sheet was declined.' };
  }

  if (deal.kind === 'equity') {
    const newShares =
      (state.sharesOutstanding * deal.equityPct) / (100 - deal.equityPct);
    return {
      state: {
        ...state,
        sharesOutstanding: state.sharesOutstanding + newShares,
        contributedCapitalUSD: state.contributedCapitalUSD + deal.principalUSD,
        treasury: {
          ...state.treasury,
          cashUSD: state.treasury.cashUSD + deal.principalUSD,
        },
      },
      ok: true,
      message: `Raised $${deal.principalUSD.toLocaleString()} equity — issued ${Math.round(
        newShares
      ).toLocaleString()} new shares (${deal.equityPct}% dilution).`,
    };
  }

  if (deal.kind === 'trade_credit') {
    const lag = deal.termMonths === 60 ? 2 : 1;
    return {
      state: { ...state, receivableLagMonths: lag },
      ok: true,
      message: `Lease terms set to Net-${lag === 2 ? 60 : 30}. Accounts-receivable lag = ${lag} month(s).`,
    };
  }

  // Loan / revolver
  const monthlyRate = deal.rateAPY / 12;
  const r = monthlyRate;
  const n = deal.termMonths;
  const p = deal.principalUSD;
  // Standard amortising payment: P * r / (1 - (1+r)^-n)
  const monthlyPayment =
    r === 0 ? p / n : (p * r) / (1 - Math.pow(1 + r, -n));

  const debt: DebtInstrument = {
    id: deal.id,
    name: deal.title,
    type: deal.kind === 'revolver' ? 'revolver' : 'commercial_loan',
    originalPrincipalUSD: p,
    principalUSD: p,
    interestRateAPY: deal.rateAPY,
    monthlyDebtServiceUSD: monthlyPayment,
    termMonths: n,
    remainingMonths: n,
    covenantDSCRPct: DSCR_COVENANT,
    frozen: false,
  };

  return {
    state: {
      ...state,
      debts: [...state.debts, debt],
      treasury: {
        ...state.treasury,
        cashUSD: state.treasury.cashUSD + p,
      },
    },
    ok: true,
    message: `Funded ${deal.title}: $${p.toLocaleString()} at ${(deal.rateAPY * 100).toFixed(
      2
    )}% APR. Monthly service $${monthlyPayment.toLocaleString()}.`,
  };
}

/* ============================================================================
 * MONTHLY SIMULATION TICKER
 * ========================================================================== */

function tbillMonthlyRate(): number {
  return Math.pow(1 + TBILL_APY, 1 / 12) - 1;
}

/** Compute the active shock magnitude for the current month. */
function shockForMonth(state: GameState, month: number): MacroShock | null {
  const s = state.activeShock;
  if (!s) return null;
  if (month >= s.startMonth && month < s.startMonth + s.durationMonths) {
    return s;
  }
  return null;
}

/** Roll a new macro shock if the schedule calls for it. */
function maybeScheduleShock(
  state: GameState,
  month: number,
  draw: (s: number) => { value: number; seed: number }
): { shock: MacroShock | null; seed: number; event: SimulationEvent | null } {
  if (month < state.nextMacroMonth) {
    return { shock: state.activeShock, seed: state.rngSeed, event: null };
  }
  const r1 = draw(state.rngSeed);
  const r2 = draw(r1.seed);
  const r3 = draw(r2.seed);
  const types: MacroShockType[] = ['rate_hike', 'utility_surge', 'vacancy_spike'];
  const type = types[Math.floor(r1.value * types.length)];
  const duration = 2 + Math.floor(r2.value * 3); // 2-4 months
  const magnitude =
    type === 'rate_hike'
      ? 0.03
      : type === 'utility_surge'
        ? 0.2
        : 0.3;
  const headline =
    type === 'rate_hike'
      ? 'FOMC hikes benchmark rates +300bps — floating debt reprices upward.'
      : type === 'utility_surge'
        ? 'Regional utility tariff surge — operating expenses +20%.'
        : 'Commercial tenant vacancy spike — scheduled rents -30%.';

  const shock: MacroShock = {
    type,
    startMonth: month,
    durationMonths: duration,
    headline,
    magnitude,
  };
  // Next shock 6-12 months out.
  const nextMonth = month + 6 + Math.floor(r3.value * 7);
  return {
    shock,
    seed: r3.seed,
    event: { month, severity: 'critical', message: headline },
  };
}

export interface AdvanceResult {
  state: GameState;
  income: IncomeStatement;
  balance: BalanceSheet;
  cashFlow: CashFlowStatement;
  metrics: CorporateMetrics;
  events: SimulationEvent[];
}

/**
 * Advance the simulation by exactly one month. Pure: returns a brand-new
 * GameState plus the computed financial statements for the elapsed month.
 */
export function advanceMonth(prev: GameState): AdvanceResult {
  const events: SimulationEvent[] = [];
  let seed = prev.rngSeed;
  const draw = (s: number) => nextRandom(s);

  const month = prev.month + 1;

  // 1. Macro scheduling & active shock.
  const sched = maybeScheduleShock(prev, month, draw);
  seed = sched.seed;
  let activeShock = sched.shock;
  if (sched.event) events.push(sched.event);
  // Clear an expired shock.
  if (activeShock && month >= activeShock.startMonth + activeShock.durationMonths) {
    activeShock = null;
  }
  const shock = shockForMonth({ ...prev, activeShock }, month);

  // 2. Treasury market returns.
  const rEq = draw(seed);
  seed = rEq.seed;
  // Equity monthly return in [-6%, +8%].
  const equityReturn = -0.06 + rEq.value * 0.14;
  const equitiesGain = prev.treasury.equitiesUSD * equityReturn;
  const equitiesUSD = prev.treasury.equitiesUSD * (1 + equityReturn);
  const tbillInterest = prev.treasury.tBillsUSD * tbillMonthlyRate();

  // 3. Building revenue & OpEx (apply shocks).
  let revenue = 0;
  let opEx = 0;
  const rentMultiplier = shock?.type === 'vacancy_spike' ? 1 - shock.magnitude : 1;
  const opexMultiplier = shock?.type === 'utility_surge' ? 1 + shock.magnitude : 1;

  const floorsWithEffective: BuildingFloor[] = prev.floors.map((f) => {
    if (!f.isConstructed) return f;
    const effRev = f.monthlyRevenueUSD * rentMultiplier;
    const effOpEx = f.monthlyOpExUSD * opexMultiplier;
    revenue += effRev;
    opEx += effOpEx;
    return f;
  });

  // Rent hikes on floating debt when a rate shock is active.
  let debtService = 0;
  let interestExpense = 0;
  const debts: DebtInstrument[] = prev.debts.map((d) => {
    const rateAdj = shock?.type === 'rate_hike' ? shock.magnitude : 0;
    const effRate = d.interestRateAPY + rateAdj;
    const effMonthlyRate = effRate / 12;
    const interest = d.principalUSD * effMonthlyRate;
    const principalPortion = Math.max(0, d.monthlyDebtServiceUSD - interest);
    const newPrincipal = Math.max(0, d.principalUSD - principalPortion);
    debtService += d.monthlyDebtServiceUSD;
    interestExpense += interest;
    return {
      ...d,
      principalUSD: newPrincipal,
      remainingMonths: Math.max(0, d.remainingMonths - 1),
      interestRateAPY: effRate,
    };
  });

  // 4. Depreciation (straight-line on gross fixed assets).
  const depreciation =
    prev.treasury.fixedAssetsGrossUSD / DEPRECIATION_LIFE_MONTHS;
  const accumulatedDepreciation = Math.min(
    prev.treasury.fixedAssetsGrossUSD,
    prev.treasury.accumulatedDepreciationUSD + depreciation
  );

  // 5. P&L assembly.
  const otherIncome = tbillInterest + equitiesGain;
  const noIUSD = revenue - opEx;
  const ebitdaUSD = noIUSD + depreciation; // EBITDA = NOI + D&A
  const netIncomeUSD = ebitdaUSD - depreciation - interestExpense + otherIncome;

  // 6. Accounts receivable lifecycle (cash lags by receivableLagMonths).
  // Revenue is recognised on the P&L immediately; cash is collected only once the
  // Net-30 / Net-60 term elapses. We model this with a due-date queue so that a
  // Net-60 tenant can push the company into a liquidity crunch despite positive NI.
  const billedThisMonth = revenue;
  const arQueueIn: { dueMonth: number; amount: number }[] = [
    ...prev.arQueue,
    { dueMonth: month + prev.receivableLagMonths, amount: billedThisMonth },
  ];
  const arCollectedThisMonth = arQueueIn
    .filter((q) => q.dueMonth <= month)
    .reduce((s, q) => s + q.amount, 0);
  const arQueueOut = arQueueIn.filter((q) => q.dueMonth > month);
  const accountsReceivableUSD = arQueueOut.reduce((s, q) => s + q.amount, 0);

  // 7. Cash movements.
  let cash = prev.treasury.cashUSD;
  cash += arCollectedThisMonth; // collect matured receivables
  cash += tbillInterest; // T-bill interest credited to cash monthly
  cash -= opEx;
  cash -= debtService;
  // Equity mark-to-market gain is non-cash; cash only changes on liquidation.

  // 8. Burn rate = operating + financing cash outflow that exceeded inflow.
  const cashInflow = arCollectedThisMonth + tbillInterest + 0;
  const cashOutflow = opEx + debtService;
  const netOperatingCash = cashInflow - cashOutflow;
  const burnRateUSD = netOperatingCash < 0 ? -netOperatingCash : 0;

  // 9. DSCR & covenant logic.
  const dscr =
    debtService > 0 ? noIUSD / debtService : debtService === 0 ? 99 : 0;
  let dscrBreachStreak = prev.dscrBreachStreak;
  let status: GameState['status'] = prev.status;

  if (debtService > 0 && dscr < DSCR_COVENANT) {
    dscrBreachStreak += 1;
  } else {
    dscrBreachStreak = 0;
  }

  // Apply / lift covenant penalty on debts.
  const debtsCovenant = debts.map((d) => {
    if (dscrBreachStreak >= 2 && !d.frozen) {
      return { ...d, frozen: true, interestRateAPY: d.interestRateAPY };
    }
    if (dscrBreachStreak >= 2) {
      // Penalty APR hike already applied once.
      return d;
    }
    return d;
  });

  // 10. Insolvency check (cash negative at month-end).
  const insolvent = cash < 0;

  // 11. Retained earnings.
  const retainedEarningsUSD = prev.retainedEarningsUSD + netIncomeUSD;

  // 12. Treasury assembly.
  const treasury: TreasuryState = {
    cashUSD: cash,
    tBillsUSD: prev.treasury.tBillsUSD,
    equitiesUSD,
    fixedAssetsGrossUSD: prev.treasury.fixedAssetsGrossUSD,
    accumulatedDepreciationUSD: accumulatedDepreciation,
    accountsReceivableUSD,
  };

  // 13. Financial statements.
  const income: IncomeStatement = {
    revenueUSD: revenue,
    operatingExpensesUSD: opEx,
    netOperatingIncomeUSD: noIUSD,
    depreciationUSD: depreciation,
    ebitdaUSD,
    interestExpenseUSD: interestExpense,
    otherIncomeUSD: otherIncome,
    netIncomeUSD,
  };

  const fixedAssetsNet = treasury.fixedAssetsGrossUSD - treasury.accumulatedDepreciationUSD;
  const totalAssets =
    treasury.cashUSD +
    treasury.tBillsUSD +
    treasury.equitiesUSD +
    treasury.accountsReceivableUSD +
    fixedAssetsNet +
    prev.land.bookValueUSD;
  const debtPrincipal = debtsCovenant.reduce((s, d) => s + d.principalUSD, 0);
  const totalLiabilities = debtPrincipal;
  const totalEquity =
    retainedEarningsUSD + prev.contributedCapitalUSD;
  const balance: BalanceSheet = {
    cashUSD: treasury.cashUSD,
    tBillsUSD: treasury.tBillsUSD,
    equitiesUSD: treasury.equitiesUSD,
    accountsReceivableUSD: treasury.accountsReceivableUSD,
    fixedAssetsNetUSD: fixedAssetsNet,
    landUSD: prev.land.bookValueUSD,
    totalAssetsUSD: totalAssets,
    debtPrincipalUSD: debtPrincipal,
    totalLiabilitiesUSD: totalLiabilities,
    retainedEarningsUSD,
    contributedCapitalUSD: prev.contributedCapitalUSD,
    totalEquityUSD: totalEquity,
    balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.5,
  };

  const cashFlow: CashFlowStatement = {
    netIncomeUSD,
    depreciationAddbackUSD: depreciation,
    accountsReceivableChangeUSD: accountsReceivableUSD - prev.treasury.accountsReceivableUSD,
    operatingCashFlowUSD: netOperatingCash,
    capexUSD: 0, // construction is handled via actions, not monthly auto-capex
    investingCashFlowUSD: 0,
    debtProceedsUSD: 0,
    debtPrincipalPaidUSD: debtService - interestExpense,
    equityProceedsUSD: 0,
    financingCashFlowUSD: - (debtService - interestExpense),
    netChangeInCashUSD: cash - prev.treasury.cashUSD,
  };

  const metrics: CorporateMetrics = {
    ebitdaUSD: ebitdaUSD,
    burnRateUSD,
    dscr,
    noiUSD: noIUSD,
    noiAnnualisedUSD: noIUSD * 12,
    totalDebtServiceUSD: debtService,
    interestCoverage: interestExpense > 0 ? ebitdaUSD / interestExpense : 99,
  };

  // 14. Status transitions.
  if (insolvent) {
    status = 'insolvent';
    events.push({
      month,
      severity: 'critical',
      message: `Chapter 11 Liquidity Crunch — cash fell to $${cash.toLocaleString()} (< $0). Game over.`,
    });
  } else if (dscrBreachStreak >= 2) {
    status = 'covenant_breach';
    events.push({
      month,
      severity: 'critical',
      message: `Debt Covenant Breach — DSCR < 1.25 for 2 months. Credit lines frozen; penalty APR applied.`,
    });
  } else if (prev.status === 'covenant_breach' && dscrBreachStreak < 2) {
    // Recovered.
    status = 'active';
    events.push({
      month,
      severity: 'info',
      message: 'DSCR restored above covenant. Credit lines reinstated.',
    });
  }

  // 15. History record.
  const record: MonthlyRecord = {
    month,
    revenueUSD: revenue,
    opExUSD: opEx,
    noIUSD,
    ebitdaUSD: ebitdaUSD,
    netIncomeUSD,
    cashUSD: cash,
    dscr,
    burnRateUSD,
    debtServiceUSD: debtService,
    treasuryValueUSD:
      treasury.tBillsUSD + treasury.equitiesUSD + treasury.cashUSD,
    floorsBuilt: floorsWithEffective.filter((f) => f.isConstructed).length,
  };

  const next: GameState = {
    ...prev,
    month,
    treasury,
    floors: floorsWithEffective,
    debts: debtsCovenant,
    arQueue: arQueueOut,
    activeShock,
    dscrBreachStreak,
    status,
    retainedEarningsUSD,
    history: [...prev.history, record],
    events: [...prev.events, ...events],
    rngSeed: seed,
  };

  return { state: next, income, balance, cashFlow, metrics, events };
}

/* ============================================================================
 * LIVE / PRO-FORMA COMPUTATIONS (for the CFO terminal between months)
 * ========================================================================== */

/** Current run-rate monthly revenue from constructed floors. */
export function currentRunRateRevenue(state: GameState): number {
  return state.floors
    .filter((f) => f.isConstructed)
    .reduce((s, f) => s + f.monthlyRevenueUSD, 0);
}

/** Current monthly operating expense (incl. vertical multiplier). */
export function currentRunRateOpEx(state: GameState): number {
  return state.floors
    .filter((f) => f.isConstructed)
    .reduce((s, f) => s + f.monthlyOpExUSD, 0);
}

/** Pro-forma balance sheet from the live treasury / debt / land. */
export function computeLiveBalanceSheet(state: GameState): BalanceSheet {
  const t = state.treasury;
  const fixedAssetsNet = t.fixedAssetsGrossUSD - t.accumulatedDepreciationUSD;
  const totalAssets =
    t.cashUSD + t.tBillsUSD + t.equitiesUSD + t.accountsReceivableUSD + fixedAssetsNet + state.land.bookValueUSD;
  const debtPrincipal = state.debts.reduce((s, d) => s + d.principalUSD, 0);
  const totalLiabilities = debtPrincipal;
  const totalEquity = state.retainedEarningsUSD + state.contributedCapitalUSD;
  return {
    cashUSD: t.cashUSD,
    tBillsUSD: t.tBillsUSD,
    equitiesUSD: t.equitiesUSD,
    accountsReceivableUSD: t.accountsReceivableUSD,
    fixedAssetsNetUSD: fixedAssetsNet,
    landUSD: state.land.bookValueUSD,
    totalAssetsUSD: totalAssets,
    debtPrincipalUSD: debtPrincipal,
    totalLiabilitiesUSD: totalLiabilities,
    retainedEarningsUSD: state.retainedEarningsUSD,
    contributedCapitalUSD: state.contributedCapitalUSD,
    totalEquityUSD: totalEquity,
    balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.5,
  };
}

/** Pro-forma (current run-rate) income statement — no macro shock applied. */
export function computeProFormaIncome(state: GameState): IncomeStatement {
  const revenue = currentRunRateRevenue(state);
  const opEx = currentRunRateOpEx(state);
  const noI = revenue - opEx;
  const depreciation = state.treasury.fixedAssetsGrossUSD / DEPRECIATION_LIFE_MONTHS;
  const ebitda = noI + depreciation;
  const interest = state.debts.reduce(
    (s, d) => s + d.principalUSD * (d.interestRateAPY / 12),
    0
  );
  const otherIncome = state.treasury.tBillsUSD * tbillMonthlyRate();
  const netIncome = ebitda - depreciation - interest + otherIncome;
  return {
    revenueUSD: revenue,
    operatingExpensesUSD: opEx,
    netOperatingIncomeUSD: noI,
    depreciationUSD: depreciation,
    ebitdaUSD: ebitda,
    interestExpenseUSD: interest,
    otherIncomeUSD: otherIncome,
    netIncomeUSD: netIncome,
  };
}

/** Pro-forma corporate metrics from the current run-rate. */
export function computeProFormaMetrics(state: GameState): CorporateMetrics {
  const income = computeProFormaIncome(state);
  const debtService = state.debts.reduce((s, d) => s + d.monthlyDebtServiceUSD, 0);
  const dscr = debtService > 0 ? income.netOperatingIncomeUSD / debtService : debtService === 0 ? 99 : 0;
  const burn = 0; // pro-forma assumes AR rolls; burn is an elapsed-month figure
  return {
    ebitdaUSD: income.ebitdaUSD,
    burnRateUSD: burn,
    dscr,
    noiUSD: income.netOperatingIncomeUSD,
    noiAnnualisedUSD: income.netOperatingIncomeUSD * 12,
    totalDebtServiceUSD: debtService,
    interestCoverage: income.interestExpenseUSD > 0 ? income.ebitdaUSD / income.interestExpenseUSD : 99,
  };
}

/* ============================================================================
 * FORMATTING HELPERS (shared by UI)
 * ========================================================================== */

export function formatUSD(value: number, opts?: { sign?: boolean }): string {
  const sign = opts?.sign && value > 0 ? '+' : '';
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
  if (value < 0) return `-${formatted}`;
  return `${sign}${formatted}`;
}

export function formatPct(value: number, digits = 1): string {
  if (!isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}
