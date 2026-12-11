'use client';

/**
 * src/app/page.tsx
 * ----------------------------------------------------------------------------
 * Split-screen CAD + CFO command center. Unites the interactive 3D architectural
 * viewport (Building3DView), the 2D blueprint financial terminal
 * (FinancialDashboard), the multi-asset treasury panel, the construction
 * controls, and the "Advance Month" simulation engine.
 * ----------------------------------------------------------------------------
 */

import { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Building2,
  Coins,
  Hammer,
  Landmark,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import FinancialDashboard from '@/components/FinancialDashboard';
import DealNegotiationModal from '@/components/DealNegotiationModal';
import {
  allFloorSpecs,
  advanceMonth,
  buyEquities,
  buyTBills,
  canConstructFloor,
  constructFloor,
  createInitialState,
  DEEP_FOUNDATION_CAPEX_USD,
  executeDeal,
  formatUSD,
  maxAllowedFloors,
  sellEquities,
  sellTBills,
  upgradeFoundation,
  type ActionResult,
  type AdvanceResult,
} from '@/lib/financeEngine';
import type { DealTermSheet, FloorType, GameState } from '@/types/finance';

const Building3DView = dynamic(() => import('@/components/Building3DView'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-navy font-mono text-xs uppercase tracking-widest text-ice/70">
      Loading CAD viewport…
    </div>
  ),
});

type Tab = 'build' | 'treasury' | 'log';

export default function CommandCenter() {
  const [state, setState] = useState<GameState>(() => createInitialState());
  const [lastAdvance, setLastAdvance] = useState<AdvanceResult | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [ghostType, setGhostType] = useState<FloorType | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('build');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [tbillAmount, setTbillAmount] = useState(50_000);
  const [equityAmount, setEquityAmount] = useState(50_000);

  const specs = useMemo(() => allFloorSpecs(), []);
  const constructedCount = state.floors.filter((f) => f.isConstructed).length;
  const allowed = maxAllowedFloors(state);

  const applyState = useCallback((next: GameState, clearAdvance = true) => {
    setState(next);
    if (clearAdvance) setLastAdvance(null);
  }, []);

  const runAction = useCallback(
    (res: ActionResult) => {
      setMessage({ ok: res.ok, text: res.message });
      if (res.ok) applyState(res.state);
    },
    [applyState]
  );

  /* ---------------------------------------------------- simulation controls */
  function handleAdvance() {
    const res = advanceMonth(state);
    setState(res.state);
    setLastAdvance(res);
    setMessage({
      ok: res.state.status === 'active',
      text:
        res.state.status === 'active'
          ? `Advanced to Month ${res.state.month}.`
          : res.state.status === 'insolvent'
            ? 'INSOLVENCY — cash below $0.'
            : 'COVENANT BREACH — DSCR below 1.25x for 2 months.',
    });
  }

  function handleConstruct(type: FloorType) {
    runAction(constructFloor(state, type));
    setGhostType(null);
  }

  function handleUpgrade() {
    runAction(upgradeFoundation(state));
  }

  function handleDeal(deal: DealTermSheet): ActionResult {
    const res = executeDeal(state, deal);
    if (res.ok) applyState(res.state);
    return res;
  }

  function handleReset() {
    setState(createInitialState());
    setLastAdvance(null);
    setSelectedLevel(null);
    setMessage(null);
  }

  /* --------------------------------------------------------------- derived */
  const statusColor =
    state.status === 'insolvent'
      ? 'bg-red-700 text-white'
      : state.status === 'covenant_breach'
        ? 'bg-red-100 text-red-700 border-red-700'
        : 'bg-navy text-ice';
  const cashNeg = state.treasury.cashUSD < 0;

  return (
    <main className="flex h-screen w-screen flex-col overflow-hidden bg-navy text-navy">
      {/* ============================ HEADER ============================ */}
      <header className="flex shrink-0 items-center justify-between border-b-2 border-navy bg-ice px-4 py-2">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center border border-navy bg-navy text-ice">
            <Building2 size={18} />
          </div>
          <div>
            <div className="font-mono text-sm font-extrabold uppercase tracking-[0.2em] text-navy">
              ATLAS Capital
            </div>
            <div className="font-mono text-[9px] uppercase tracking-widest text-navy/60">
              Architectural CFO Command Center
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <HeaderStat label="Month" value={String(state.month)} />
          <HeaderStat label="Cash" value={formatUSD(state.treasury.cashUSD)} danger={cashNeg} />
          <HeaderStat
            label="Treasury"
            value={formatUSD(
              state.treasury.tBillsUSD + state.treasury.equitiesUSD + state.treasury.cashUSD
            )}
          />
          <div className={`rounded-sm border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest ${statusColor}`}>
            {state.status === 'active' ? 'Operational' : state.status.replace('_', ' ')}
          </div>

          <button
            onClick={handleAdvance}
            disabled={state.status !== 'active'}
            className="flex items-center gap-2 rounded-sm border-2 border-navy bg-navy px-4 py-2 font-mono text-xs font-bold uppercase tracking-widest text-ice shadow-blueprint hover:bg-navy2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Advance Month <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* ============================ BODY ============================ */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1.35fr_1fr]">
        {/* -------- LEFT: 3D viewport + control deck -------- */}
        <section className="flex min-h-0 flex-col border-r-2 border-navy">
          <div className="relative min-h-0 flex-1">
            <Building3DView
              floors={state.floors}
              deepFoundation={state.deepFoundation}
              selectedLevel={selectedLevel}
              onSelectFloor={(lvl) => setSelectedLevel(lvl)}
              ghostType={ghostType}
            />
          </div>

          {/* control deck */}
          <div className="flex h-[42%] min-h-0 shrink-0 flex-col border-t-2 border-navy bg-ice">
            {/* tabs */}
            <div className="flex border-b border-navy">
              {(
                [
                  ['build', 'Construct', Hammer],
                  ['treasury', 'Treasury', Landmark],
                  ['log', 'Activity Log', TrendingUp],
                ] as [Tab, string, typeof Hammer][]
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-1.5 border-r border-navy px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-widest ${
                    tab === id ? 'bg-navy text-ice' : 'bg-white text-navy hover:bg-ice'
                  }`}
                >
                  <Icon size={12} /> {label}
                </button>
              ))}
            </div>

            <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-3">
              {tab === 'build' && (
                <BuildPanel
                  state={state}
                  specs={specs}
                  constructedCount={constructedCount}
                  allowed={allowed}
                  ghostType={ghostType}
                  onHover={setGhostType}
                  onConstruct={handleConstruct}
                  onUpgrade={handleUpgrade}
                />
              )}
              {tab === 'treasury' && (
                <TreasuryPanel
                  state={state}
                  tbillAmount={tbillAmount}
                  setTbillAmount={setTbillAmount}
                  equityAmount={equityAmount}
                  setEquityAmount={setEquityAmount}
                  onBuyT={buyTBills}
                  onSellT={sellTBills}
                  onBuyE={buyEquities}
                  onSellE={sellEquities}
                  apply={applyState}
                />
              )}
              {tab === 'log' && <ActivityLog state={state} />}
            </div>

            {/* message line */}
            <div
              className={`border-t border-navy px-3 py-1 font-mono text-[10px] ${
                message
                  ? message.ok
                    ? 'bg-ice text-navy'
                    : 'bg-red-100 text-red-700'
                  : 'bg-white text-navy/40'
              }`}
            >
              {message ? (message.ok ? '✓ ' : '✗ ') + message.text : 'Awaiting command…'}
            </div>
          </div>
        </section>

        {/* -------- RIGHT: CFO terminal -------- */}
        <section className="min-h-0">
          <FinancialDashboard state={state} advance={lastAdvance} />
        </section>
      </div>

      {/* ============================ MODAL ============================ */}
      <DealNegotiationModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        state={state}
        onExecute={handleDeal}
      />

      {/* boardroom trigger */}
      <button
        onClick={() => setModalOpen(true)}
        disabled={state.status !== 'active'}
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-sm border-2 border-navy bg-navy px-4 py-3 font-mono text-[11px] font-bold uppercase tracking-widest text-ice shadow-blueprint hover:bg-navy2 disabled:opacity-40"
      >
        <Coins size={14} /> Open Boardroom
      </button>

      {/* ============================ GAME OVER ============================ */}
      {state.status !== 'active' && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy/80 p-4 backdrop-blur-sm">
          <div className="max-w-md border-2 border-navy bg-white p-6 text-center shadow-blueprint">
            <div className="mb-2 flex justify-center text-red-700">
              {state.status === 'insolvent' ? <AlertOctagon size={40} /> : <AlertTriangle size={40} />}
            </div>
            <h2 className="font-mono text-xl font-extrabold uppercase tracking-wide text-navy">
              {state.status === 'insolvent' ? 'Chapter 11 — Insolvency' : 'Debt Covenant Breach'}
            </h2>
            <p className="mt-2 font-mono text-[11px] leading-relaxed text-navy/70">
              {state.status === 'insolvent'
                ? 'Cash fell below $0 at month-end despite booked revenue. The holding company is insolvent and operations cease.'
                : 'DSCR remained below the 1.25x covenant for two consecutive months. Lenders froze credit lines and imposed a penalty APR.'}
            </p>
            <div className="mt-4 font-mono text-[10px] uppercase tracking-widest text-navy/60">
              Survived {state.month} months · {constructedCount} floors · {formatUSD(state.treasury.cashUSD)} cash
            </div>
            <button
              onClick={handleReset}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-sm border-2 border-navy bg-navy px-4 py-2 font-mono text-xs font-bold uppercase tracking-widest text-ice hover:bg-navy2"
            >
              <RotateCcw size={14} /> Restart Simulation
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

/* =================================================================== header */
function HeaderStat({
  label,
  value,
  danger,
}: {
  label: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <div className="hidden flex-col items-end sm:flex">
      <span className="font-mono text-[9px] uppercase tracking-widest text-navy/50">{label}</span>
      <span
        className={`tabular-nums font-mono text-sm font-bold ${
          danger ? 'text-red-700' : 'text-navy'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

/* =================================================================== build */
function BuildPanel({
  state,
  specs,
  constructedCount,
  allowed,
  ghostType,
  onHover,
  onConstruct,
  onUpgrade,
}: {
  state: GameState;
  specs: ReturnType<typeof allFloorSpecs>;
  constructedCount: number;
  allowed: number;
  ghostType: FloorType | null;
  onHover: (t: FloorType | null) => void;
  onConstruct: (t: FloorType) => void;
  onUpgrade: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-mono text-[11px] font-bold uppercase tracking-widest text-navy">
          Construction Program
        </h3>
        <span className="font-mono text-[10px] text-navy/60">
          {constructedCount}/{allowed} floors · Load {Math.min(999, Math.round(
            (state.floors.reduce(
              (s, f) => s + (f.type === 'retail' ? 1.2 : f.type === 'office' ? 1 : f.type === 'datacenter' ? 1.6 : 1.3) * (f.level > 5 ? 1.15 : 1),
              0
            ) /
              (state.deepFoundation ? 5 * 1.15 * 1.6 : 5 * 1.15)) *
              100
          ))}%
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {specs.map((s) => {
          const guard = canConstructFloor(state, s.type);
          const lockedForLevel = constructedCount + 1 > allowed;
          return (
            <button
              key={s.type}
              disabled={!guard.allowed}
              onMouseEnter={() => onHover(s.type)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onConstruct(s.type)}
              className={`group relative border border-navy bg-white p-2 text-left transition-colors ${
                guard.allowed
                  ? 'hover:bg-navy hover:text-ice'
                  : 'cursor-not-allowed opacity-50'
              }`}
            >
              <div className="font-mono text-[10px] font-bold uppercase tracking-wide">
                L{constructedCount + 1} · {s.label}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[9px] text-navy/70 group-hover:text-ice/80">
                <span>{s.plateAreaSqFt.toLocaleString()} ft²</span>
                <span>{formatUSD(s.capexUSD)}</span>
              </div>
              <div className="font-mono text-[9px] text-navy/70 group-hover:text-ice/80">
                Rev {formatUSD(s.baseMonthlyRevenueUSD)}/mo
              </div>
              {!guard.allowed && (
                <div className="mt-1 font-mono text-[9px] font-bold text-red-700">
                  {lockedForLevel ? 'LOCKED: fund deep foundation' : guard.reason}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* foundation upgrade */}
      <div className="border border-navy bg-ice p-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-navy">
              Deep Caisson Foundation &amp; Elevator Core
            </div>
            <div className="font-mono text-[9px] text-navy/60">
              Unlocks floors 6–12 · widens core &amp; pilings
            </div>
          </div>
          <button
            onClick={onUpgrade}
            disabled={state.deepFoundation || state.treasury.cashUSD < DEEP_FOUNDATION_CAPEX_USD}
            className={`rounded-sm border border-navy px-3 py-1.5 font-mono text-[10px] font-bold uppercase ${
              state.deepFoundation
                ? 'bg-navy text-ice'
                : 'bg-white text-navy hover:bg-navy hover:text-ice disabled:opacity-40'
            }`}
          >
            {state.deepFoundation ? 'Funded' : formatUSD(DEEP_FOUNDATION_CAPEX_USD)}
          </button>
        </div>
      </div>

      <p className="font-mono text-[9px] leading-relaxed text-navy/50">
        Hover a program to preview a ghost floor in the 3D viewport. Floors escalate vertical HVAC /
        elevator OpEx at 12% per level.
      </p>
    </div>
  );
}

/* ================================================================ treasury */
function TreasuryPanel({
  state,
  tbillAmount,
  setTbillAmount,
  equityAmount,
  setEquityAmount,
  onBuyT,
  onSellT,
  onBuyE,
  onSellE,
  apply,
}: {
  state: GameState;
  tbillAmount: number;
  setTbillAmount: (v: number) => void;
  equityAmount: number;
  setEquityAmount: (v: number) => void;
  onBuyT: typeof buyTBills;
  onSellT: typeof sellTBills;
  onBuyE: typeof buyEquities;
  onSellE: typeof sellEquities;
  apply: (s: GameState, clear?: boolean) => void;
}) {
  const t = state.treasury;
  const act = (res: ActionResult) => {
    if (res.ok) apply(res.state);
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Asset label="Cash" value={formatUSD(t.cashUSD)} />
        <Asset label="T-Bills (4.5%)" value={formatUSD(t.tBillsUSD)} />
        <Asset label="Equities" value={formatUSD(t.equitiesUSD)} />
        <Asset label="A/R (Net-60)" value={formatUSD(t.accountsReceivableUSD)} />
        <Asset label="Fixed Assets (gross)" value={formatUSD(t.fixedAssetsGrossUSD)} />
        <Asset label="Accum. Depreciation" value={formatUSD(-t.accumulatedDepreciationUSD)} />
      </div>

      <div className="border border-navy bg-white p-2">
        <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wide text-navy">
          US Treasury Bills · 4.5% APY · 3-mo tranches
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            value={tbillAmount}
            step={10000}
            onChange={(e) => setTbillAmount(Number(e.target.value))}
            className="tabular-nums w-28 border border-navy bg-ice px-2 py-1 text-right font-mono text-[11px] font-bold text-navy outline-none"
          />
          <button
            onClick={() => act(onBuyT(state, tbillAmount))}
            className="flex-1 border border-navy bg-navy px-2 py-1 font-mono text-[10px] font-bold uppercase text-ice hover:bg-navy2"
          >
            Buy
          </button>
          <button
            onClick={() => act(onSellT(state, tbillAmount))}
            className="flex-1 border border-navy bg-white px-2 py-1 font-mono text-[10px] font-bold uppercase text-navy hover:bg-ice"
          >
            Sell
          </button>
        </div>
      </div>

      <div className="border border-navy bg-white p-2">
        <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wide text-navy">
          Equities / Index · variable (-6% to +8%)
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            value={equityAmount}
            step={10000}
            onChange={(e) => setEquityAmount(Number(e.target.value))}
            className="tabular-nums w-28 border border-navy bg-ice px-2 py-1 text-right font-mono text-[11px] font-bold text-navy outline-none"
          />
          <button
            onClick={() => act(onBuyE(state, equityAmount))}
            className="flex-1 border border-navy bg-navy px-2 py-1 font-mono text-[10px] font-bold uppercase text-ice hover:bg-navy2"
          >
            Buy
          </button>
          <button
            onClick={() => act(onSellE(state, equityAmount))}
            className="flex-1 border border-navy bg-white px-2 py-1 font-mono text-[10px] font-bold uppercase text-navy hover:bg-ice"
          >
            Sell
          </button>
        </div>
      </div>

      {state.debts.length > 0 && (
        <div className="border border-navy bg-white p-2">
          <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wide text-navy">
            Outstanding Debt
          </div>
          {state.debts.map((d) => (
            <div key={d.id} className="flex justify-between font-mono text-[10px] text-navy/80">
              <span>{d.name}</span>
              <span className="tabular-nums">
                {formatUSD(d.principalUSD)} @ {(d.interestRateAPY * 100).toFixed(2)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Asset({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-navy bg-white px-2 py-1">
      <div className="font-mono text-[9px] uppercase tracking-wide text-navy/60">{label}</div>
      <div className="tabular-nums font-mono text-[12px] font-bold text-navy">{value}</div>
    </div>
  );
}

/* =================================================================== log */
function ActivityLog({ state }: { state: GameState }) {
  const events = [...state.events].reverse();
  return (
    <div className="space-y-1">
      {events.length === 0 && (
        <div className="font-mono text-[10px] text-navy/50">No events yet.</div>
      )}
      {events.map((e, i) => (
        <div
          key={i}
          className={`border-l-2 pl-2 font-mono text-[10px] leading-snug ${
            e.severity === 'critical'
              ? 'border-red-700 text-red-700'
              : e.severity === 'warning'
                ? 'border-amber-500 text-navy'
                : 'border-navy text-navy/80'
          }`}
        >
          <span className="text-navy/40">M{e.month}</span> · {e.message}
        </div>
      ))}
    </div>
  );
}
