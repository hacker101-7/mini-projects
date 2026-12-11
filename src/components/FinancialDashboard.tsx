'use client';

/**
 * src/components/FinancialDashboard.tsx
 * ----------------------------------------------------------------------------
 * 2D White & Dark-Blue CFO terminal: live Income Statement (P&L), Balance
 * Sheet, Cash Flow Statement, EBITDA, Burn Rate and Debt Service Coverage
 * Ratio (DSCR), plus trend charts driven by Recharts.
 *
 * When an `advance` result is supplied the terminal shows the ACTUAL elapsed
 * month; otherwise it shows the current PRO-FORMA run-rate.
 * ----------------------------------------------------------------------------
 */

import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeLiveBalanceSheet,
  computeProFormaIncome,
  computeProFormaMetrics,
  formatPct,
  formatUSD,
} from '@/lib/financeEngine';
import type {
  AdvanceResult,
  BalanceSheet,
  CashFlowStatement,
  CorporateMetrics,
  GameState,
  IncomeStatement,
  MonthlyRecord,
} from '@/types/finance';

const NAVY = '#0A192F';
const NAVY2 = '#0F294A';
const STEEL = '#94A3B8';
const ICE = '#F8FAFC';

export interface FinancialDashboardProps {
  state: GameState;
  /** Result of the most recent month advance, if any. */
  advance: AdvanceResult | null;
}

type Mode = 'actual' | 'proforma';

export default function FinancialDashboard({ state, advance }: FinancialDashboardProps) {
  const mode: Mode = advance ? 'actual' : 'proforma';

  const liveBalance: BalanceSheet = useMemo(() => computeLiveBalanceSheet(state), [state]);
  const proFormaIncome: IncomeStatement = useMemo(() => computeProFormaIncome(state), [state]);
  const proFormaMetrics: CorporateMetrics = useMemo(() => computeProFormaMetrics(state), [state]);

  const income: IncomeStatement = advance ? advance.income : proFormaIncome;
  const balance: BalanceSheet = advance ? advance.balance : liveBalance;
  const cashFlow: CashFlowStatement = advance ? advance.cashFlow : emptyCashFlow();
  const metrics: CorporateMetrics = advance ? advance.metrics : proFormaMetrics;

  const dscrHealthy = metrics.dscr >= 1.25;
  const cashNeg = state.treasury.cashUSD < 0;

  return (
    <div className="flex h-full flex-col">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-px border-b border-navy bg-navy sm:grid-cols-3 lg:grid-cols-5">
        <Kpi label="Liquid Cash" value={formatUSD(state.treasury.cashUSD)} danger={cashNeg} />
        <Kpi label="EBITDA (mo)" value={formatUSD(metrics.ebitdaUSD)} />
        <Kpi
          label="Burn Rate"
          value={formatUSD(metrics.burnRateUSD)}
          muted={metrics.burnRateUSD <= 0}
        />
        <Kpi
          label="DSCR"
          value={advance ? formatPct(metrics.dscr, 2) : metrics.dscr >= 99 ? '∞' : formatPct(metrics.dscr, 2)}
          danger={!dscrHealthy && metrics.totalDebtServiceUSD > 0}
          hint={dscrHealthy ? 'covenant 1.25x ✓' : 'below covenant'}
        />
        <Kpi
          label="Net Income"
          value={formatUSD(income.netIncomeUSD)}
          danger={income.netIncomeUSD < 0}
        />
      </div>

      {/* mode banner */}
      <div className="flex items-center justify-between border-b border-navy bg-ice px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-navy/70">
        <span>
          {mode === 'actual'
            ? `Actual — Month ${advance?.state.month}`
            : 'Pro Forma — current run-rate'}
        </span>
        <span>
          Month {state.month} · {state.floors.filter((f) => f.isConstructed).length} floors built
        </span>
      </div>

      <div className="thin-scroll flex-1 overflow-y-auto bg-graph-paper bg-graph-24 p-3">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* P&L */}
          <StatementCard title="Income Statement (P&L)">
            <StatementRow label="Operating Revenue" value={income.revenueUSD} indent={0} />
            <StatementRow label="Operating Expenses" value={-income.operatingExpensesUSD} indent={0} negative />
            <Divider />
            <StatementRow label="Net Operating Income" value={income.netOperatingIncomeUSD} bold />
            <StatementRow label="Depreciation & Amort." value={-income.depreciationUSD} negative />
            <StatementRow label="EBITDA" value={income.ebitdaUSD} bold />
            <StatementRow label="Interest Expense" value={-income.interestExpenseUSD} negative />
            <StatementRow label="Other Income (T-Bills)" value={income.otherIncomeUSD} />
            <Divider />
            <StatementRow label="Net Income" value={income.netIncomeUSD} bold total />
          </StatementCard>

          {/* Balance Sheet */}
          <StatementCard title="Balance Sheet">
            <SectionHeader>Assets</SectionHeader>
            <StatementRow label="Cash" value={balance.cashUSD} />
            <StatementRow label="US Treasury Bills" value={balance.tBillsUSD} />
            <StatementRow label="Equities / Index" value={balance.equitiesUSD} />
            <StatementRow label="Accounts Receivable" value={balance.accountsReceivableUSD} />
            <StatementRow label="Fixed Assets (net)" value={balance.fixedAssetsNetUSD} />
            <StatementRow label="Land (surveyed)" value={balance.landUSD} />
            <StatementRow label="Total Assets" value={balance.totalAssetsUSD} bold total />
            <SectionHeader>Liabilities</SectionHeader>
            <StatementRow label="Debt Principal" value={-balance.debtPrincipalUSD} negative />
            <StatementRow label="Total Liabilities" value={-balance.totalLiabilitiesUSD} bold />
            <SectionHeader>Equity</SectionHeader>
            <StatementRow label="Contributed Capital" value={balance.contributedCapitalUSD} />
            <StatementRow label="Retained Earnings" value={balance.retainedEarningsUSD} />
            <StatementRow label="Total Equity" value={balance.totalEquityUSD} bold />
            <Divider />
            <StatementRow
              label="Balanced"
              valueText={balance.balanced ? '✓ ' + formatUSD(balance.totalAssetsUSD) : '✗ OUT OF BALANCE'}
              valueTextOnly
              danger={!balance.balanced}
            />
          </StatementCard>

          {/* Cash Flow */}
          <StatementCard title="Cash Flow Statement">
            <SectionHeader>Operating</SectionHeader>
            <StatementRow label="Net Income" value={cashFlow.netIncomeUSD} />
            <StatementRow label="Depreciation Add-back" value={cashFlow.depreciationAddbackUSD} />
            <StatementRow label="Δ Accounts Receivable" value={-cashFlow.accountsReceivableChangeUSD} negative />
            <StatementRow label="Operating Cash Flow" value={cashFlow.operatingCashFlowUSD} bold />
            <SectionHeader>Investing</SectionHeader>
            <StatementRow label="CapEx (construction)" value={-cashFlow.capexUSD} negative />
            <StatementRow label="Investing Cash Flow" value={cashFlow.investingCashFlowUSD} bold />
            <SectionHeader>Financing</SectionHeader>
            <StatementRow label="Debt Proceeds" value={cashFlow.debtProceedsUSD} />
            <StatementRow label="Debt Principal Paid" value={-cashFlow.debtPrincipalPaidUSD} negative />
            <StatementRow label="Equity Proceeds" value={cashFlow.equityProceedsUSD} />
            <StatementRow label="Financing Cash Flow" value={cashFlow.financingCashFlowUSD} bold />
            <Divider />
            <StatementRow label="Net Change in Cash" value={cashFlow.netChangeInCashUSD} bold total />
          </StatementCard>

          {/* Trend charts */}
          <StatementCard title="Performance Trends">
            <ChartLabel>Revenue · OpEx · NOI</ChartLabel>
            <RevenueChart history={state.history} />
            <ChartLabel>Cash Position</ChartLabel>
            <CashChart history={state.history} />
            <ChartLabel>DSCR vs 1.25x Covenant</ChartLabel>
            <DscrChart history={state.history} />
          </StatementCard>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- widgets */
function emptyCashFlow(): CashFlowStatement {
  return {
    netIncomeUSD: 0,
    depreciationAddbackUSD: 0,
    accountsReceivableChangeUSD: 0,
    operatingCashFlowUSD: 0,
    capexUSD: 0,
    investingCashFlowUSD: 0,
    debtProceedsUSD: 0,
    debtPrincipalPaidUSD: 0,
    equityProceedsUSD: 0,
    financingCashFlowUSD: 0,
    netChangeInCashUSD: 0,
  };
}

function Kpi({
  label,
  value,
  danger,
  muted,
  hint,
}: {
  label: string;
  value: string;
  danger?: boolean;
  muted?: boolean;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 bg-white px-3 py-2">
      <span className="font-mono text-[10px] uppercase tracking-wider text-navy/60">{label}</span>
      <span
        className={`tabular-nums font-mono text-base font-bold sm:text-lg ${
          danger ? 'text-red-700' : muted ? 'text-navy/50' : 'text-navy'
        }`}
      >
        {value}
      </span>
      {hint && (
        <span className={`font-mono text-[9px] ${danger ? 'text-red-600' : 'text-navy/50'}`}>
          {hint}
        </span>
      )}
    </div>
  );
}

function StatementCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col">
      <header className="border-b border-navy bg-navy px-3 py-1.5">
        <h3 className="font-mono text-[11px] font-bold uppercase tracking-widest text-ice">
          {title}
        </h3>
      </header>
      <div className="px-3 py-2 font-mono text-[11px]">{children}</div>
    </section>
  );
}

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2 mb-0.5 border-b border-navy/30 pb-0.5 font-mono text-[9px] font-bold uppercase tracking-widest text-navy/70">
      {children}
    </div>
  );
}

function Divider() {
  return <div className="my-1 h-px w-full bg-navy" />;
}

function StatementRow({
  label,
  value,
  valueText,
  valueTextOnly,
  bold,
  total,
  negative,
  danger,
  indent = 0,
}: {
  label: string;
  value?: number;
  valueText?: string;
  valueTextOnly?: boolean;
  bold?: boolean;
  total?: boolean;
  negative?: boolean;
  danger?: boolean;
  indent?: number;
}) {
  const text =
    valueTextOnly && valueText !== undefined
      ? valueText
      : value !== undefined
        ? formatUSD(value)
        : '';
  const isNeg = !valueTextOnly && value !== undefined && value < 0;
  return (
    <div
      className={`flex items-center justify-between py-[1px] ${
        indent ? 'pl-3' : ''
      } ${total ? 'border-t border-navy/40 pt-1 mt-0.5' : ''}`}
    >
      <span className={`${bold ? 'font-bold text-navy' : 'text-navy/80'} ${danger ? 'text-red-700' : ''}`}>
        {label}
      </span>
      <span
        className={`tabular-nums ${
          bold ? 'font-bold' : ''
        } ${danger ? 'text-red-700' : isNeg || negative ? 'text-red-600' : 'text-navy'}`}
      >
        {text}
      </span>
    </div>
  );
}

function ChartLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1 mt-3 font-mono text-[9px] font-bold uppercase tracking-widest text-navy/70 first:mt-0">
      {children}
    </div>
  );
}

const axisStyle = { fontSize: 9, fontFamily: 'monospace', fill: NAVY2 };
const tooltipStyle = {
  backgroundColor: ICE,
  border: '1px solid #0F294A',
  borderRadius: 2,
  fontFamily: 'monospace',
  fontSize: 10,
  color: NAVY,
};

function RevenueChart({ history }: { history: MonthlyRecord[] }) {
  const data = history.map((r) => ({
    month: r.month,
    Revenue: Math.round(r.revenueUSD),
    OpEx: Math.round(r.opExUSD),
    NOI: Math.round(r.noIUSD),
  }));
  if (data.length === 0)
    return <EmptyChart text="Advance months to plot revenue & NOI." />;
  return (
    <ResponsiveContainer width="100%" height={120}>
      <AreaChart data={data} margin={{ top: 4, right: 6, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#CBD5E1" strokeDasharray="2 2" />
        <XAxis dataKey="month" tick={axisStyle} stroke="#CBD5E1" />
        <YAxis tick={axisStyle} stroke="#CBD5E1" width={44} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatUSD(v)} labelFormatter={(l) => `Month ${l}`} />
        <Legend wrapperStyle={{ fontSize: 9, fontFamily: 'monospace' }} />
        <Area type="monotone" dataKey="Revenue" stroke={NAVY} fill="#0F294A" fillOpacity={0.18} />
        <Area type="monotone" dataKey="OpEx" stroke="#1B4A7A" fill="#1B4A7A" fillOpacity={0.12} />
        <Area type="monotone" dataKey="NOI" stroke="#0A192F" fill="none" strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function CashChart({ history }: { history: MonthlyRecord[] }) {
  const data = history.map((r) => ({ month: r.month, Cash: Math.round(r.cashUSD) }));
  if (data.length === 0) return <EmptyChart text="Advance months to plot cash." />;
  return (
    <ResponsiveContainer width="100%" height={100}>
      <AreaChart data={data} margin={{ top: 4, right: 6, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#CBD5E1" strokeDasharray="2 2" />
        <XAxis dataKey="month" tick={axisStyle} stroke="#CBD5E1" />
        <YAxis tick={axisStyle} stroke="#CBD5E1" width={44} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatUSD(v)} labelFormatter={(l) => `Month ${l}`} />
        <Area type="monotone" dataKey="Cash" stroke={NAVY} fill="#0A192F" fillOpacity={0.16} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function DscrChart({ history }: { history: MonthlyRecord[] }) {
  const data = history.map((r) => ({
    month: r.month,
    DSCR: Number.isFinite(r.dscr) ? Number(r.dscr.toFixed(2)) : 0,
  }));
  if (data.length === 0) return <EmptyChart text="Advance months to plot DSCR." />;
  return (
    <ResponsiveContainer width="100%" height={100}>
      <LineChart data={data} margin={{ top: 4, right: 6, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#CBD5E1" strokeDasharray="2 2" />
        <XAxis dataKey="month" tick={axisStyle} stroke="#CBD5E1" />
        <YAxis tick={axisStyle} stroke="#CBD5E1" width={44} domain={[0, 'auto']} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => `${v.toFixed(2)}x`} labelFormatter={(l) => `Month ${l}`} />
        <ReferenceLine y={1.25} stroke="#DC2626" strokeDasharray="4 2" label={{ value: '1.25x', fontSize: 9, fill: '#DC2626', position: 'insideTopRight' }} />
        <Line type="monotone" dataKey="DSCR" stroke={NAVY} strokeWidth={2} dot={{ r: 2, fill: NAVY }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="flex h-[100px] items-center justify-center border border-dashed border-navy/30 bg-white/40 font-mono text-[10px] text-navy/50">
      {text}
    </div>
  );
}
