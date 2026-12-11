'use client';

/**
 * src/components/DealNegotiationModal.tsx
 * ----------------------------------------------------------------------------
 * 2D Boardroom Term-Sheet modal styled like an official architectural / bank
 * contract in crisp white & dark blue. Players negotiate commercial loans,
 * Net-30 / Net-60 trade-credit payment terms, or equity dilution, then
 * countersign to execute against the live game state.
 * ----------------------------------------------------------------------------
 */

import { useEffect, useMemo, useState } from 'react';
import { FileSignature, Scale, X } from 'lucide-react';
import { templateDeals } from '@/lib/financeEngine';
import type { ActionResult } from '@/lib/financeEngine';
import type { DealKind, DealTermSheet, GameState } from '@/types/finance';
import { formatUSD } from '@/lib/financeEngine';

const NAVY = '#0A192F';
const NAVY2 = '#0F294A';

export interface DealNegotiationModalProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  /** Execute a countersigned term-sheet; returns the engine action result. */
  onExecute: (deal: DealTermSheet) => ActionResult;
}

function monthlyPayment(principal: number, apr: number, termMonths: number): number {
  const r = apr / 12;
  if (termMonths <= 0) return 0;
  if (r === 0) return principal / termMonths;
  return (principal * r) / (1 - Math.pow(1 + r, -termMonths));
}

export default function DealNegotiationModal({
  open,
  onClose,
  state,
  onExecute,
}: DealNegotiationModalProps) {
  const templates = useMemo(() => templateDeals(), []);
  const [selectedId, setSelectedId] = useState<string>(templates[0].id);
  const [draft, setDraft] = useState<DealTermSheet>(templates[0]);
  const [result, setResult] = useState<ActionResult | null>(null);

  // Reset to the first template whenever the modal opens.
  useEffect(() => {
    if (open) {
      setSelectedId(templates[0].id);
      setDraft({ ...templates[0] });
      setResult(null);
    }
  }, [open, templates]);

  if (!open) return null;

  function selectTemplate(id: string) {
    const t = templates.find((x) => x.id === id);
    if (t) {
      setSelectedId(id);
      setDraft({ ...t });
      setResult(null);
    }
  }

  function patch(p: Partial<DealTermSheet>) {
    setDraft((d) => ({ ...d, ...p }));
    setResult(null);
  }

  function countersign() {
    const executed: DealTermSheet = { ...draft, status: 'countersigned' };
    const res = onExecute(executed);
    setResult(res);
    if (res.ok) {
      window.setTimeout(() => onClose(), 1100);
    }
  }

  const isLoan = draft.kind === 'loan' || draft.kind === 'revolver';
  const pay = isLoan ? monthlyPayment(draft.principalUSD, draft.rateAPY, draft.termMonths) : 0;
  const postMoney = state.contributedCapitalUSD + (draft.kind === 'equity' ? draft.principalUSD : 0);
  const newShares = draft.kind === 'equity' ? (state.sharesOutstanding * draft.equityPct) / (100 - draft.equityPct) : 0;
  const totalShares = state.sharesOutstanding + newShares;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl overflow-hidden border-2 border-navy bg-white shadow-blueprint"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left rail: counterparty roster */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-navy bg-ice md:flex">
          <div className="border-b border-navy bg-navy px-3 py-3 text-ice">
            <div className="font-mono text-[10px] uppercase tracking-widest text-ice/70">
              Counterparty Roster
            </div>
            <div className="mt-1 flex items-center gap-2">
              <Scale size={16} />
              <span className="font-mono text-sm font-bold">Boardroom</span>
            </div>
          </div>
          <div className="thin-scroll flex-1 overflow-y-auto p-2">
            {templates.map((t) => (
              <button
                key={t.id}
                onClick={() => selectTemplate(t.id)}
                className={`mb-2 w-full border px-2 py-2 text-left font-mono transition-colors ${
                  selectedId === t.id
                    ? 'border-navy bg-navy text-ice'
                    : 'border-navy bg-white text-navy hover:bg-ice'
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wide">{t.kind.replace('_', ' ')}</div>
                <div className="text-[10px] opacity-80">{t.counterparty}</div>
                <div className="text-[10px] opacity-80">{t.title}</div>
              </button>
            ))}
          </div>
        </aside>

        {/* Right: term-sheet document */}
        <section className="flex min-w-0 flex-1 flex-col">
          {/* letterhead */}
          <header className="flex items-start justify-between border-b-2 border-navy px-5 py-3">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.25em] text-navy/60">
                Term Sheet
              </div>
              <h2 className="font-mono text-lg font-extrabold uppercase tracking-wide text-navy">
                {draft.title}
              </h2>
              <div className="font-mono text-[11px] text-navy/70">
                {draft.counterparty} · Ref {draft.id.toUpperCase()}
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-sm border border-navy p-1 text-navy hover:bg-navy hover:text-ice"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </header>

          <div className="thin-scroll flex-1 overflow-y-auto bg-graph-paper bg-graph-24 px-5 py-4">
            <div className="mb-3 border border-navy bg-white px-3 py-1 font-mono text-[9px] uppercase tracking-widest text-navy/70">
              Strictly Private &amp; Confidential — Not a Binding Commitment
            </div>

            <Clause title="1. Parties & Facility">
              <Field label="Counterparty" valueText={draft.counterparty} readOnly />
              <Field label="Facility" valueText={draft.title} readOnly />
            </Clause>

            {isLoan && (
              <Clause title="2. Debt Terms">
                <NumberField
                  label="Principal (USD)"
                  value={draft.principalUSD}
                  onChange={(v) => patch({ principalUSD: v })}
                  step={10000}
                />
                <NumberField
                  label="Annual Rate (APR %)"
                  value={+(draft.rateAPY * 100).toFixed(2)}
                  onChange={(v) => patch({ rateAPY: v / 100 })}
                  step={0.25}
                  suffix="%"
                />
                <NumberField
                  label="Term (months)"
                  value={draft.termMonths}
                  onChange={(v) => patch({ termMonths: Math.round(v) })}
                  step={12}
                />
                <Field label="Scheduled Monthly Service" valueText={formatUSD(pay)} readOnly highlight />
                <Field
                  label="DSCR Covenant"
                  valueText="1.25x (breach = credit freeze + penalty APR)"
                  readOnly
                />
              </Clause>
            )}

            {draft.kind === 'trade_credit' && (
              <Clause title="2. Payment Terms (Trade Credit)">
                <div className="flex gap-2">
                  {[30, 60].map((n) => (
                    <button
                      key={n}
                      onClick={() => patch({ termMonths: n })}
                      className={`flex-1 border px-2 py-2 font-mono text-[11px] font-bold ${
                        draft.termMonths === n
                          ? 'border-navy bg-navy text-ice'
                          : 'border-navy bg-white text-navy'
                      }`}
                    >
                      Net-{n}
                    </button>
                  ))}
                </div>
                <Field
                  label="Receivable Lag"
                  valueText={draft.termMonths === 60 ? '2 months (cash arrives later)' : '1 month (cash accelerated)'}
                  readOnly
                />
              </Clause>
            )}

            {draft.kind === 'equity' && (
              <Clause title="2. Equity Terms">
                <NumberField
                  label="Capital Raised (USD)"
                  value={draft.principalUSD}
                  onChange={(v) => patch({ principalUSD: v })}
                  step={50000}
                />
                <NumberField
                  label="Dilution (% of fully-diluted)"
                  value={draft.equityPct}
                  onChange={(v) => patch({ equityPct: v })}
                  step={1}
                  suffix="%"
                />
                <Field label="New Shares Issued" valueText={Math.round(newShares).toLocaleString()} readOnly highlight />
                <Field
                  label="Implied Post-Money"
                  valueText={formatUSD(postMoney)}
                  readOnly
                />
                <Field
                  label="Fully-Diluted Shares"
                  valueText={Math.round(totalShares).toLocaleString()}
                  readOnly
                />
              </Clause>
            )}

            <Clause title={isLoan ? '3. Conditions' : '3. Conditions'}>
              <p className="font-mono text-[10px] leading-relaxed text-navy/80">{draft.summary}</p>
            </Clause>

            {result && (
              <div
                className={`mt-3 border px-3 py-2 font-mono text-[11px] ${
                  result.ok
                    ? 'border-navy bg-ice text-navy'
                    : 'border-red-700 bg-red-50 text-red-700'
                }`}
              >
                {result.ok ? '✓ EXECUTED — ' : '✗ REJECTED — '}
                {result.message}
              </div>
            )}
          </div>

          {/* signature footer */}
          <footer className="flex items-center justify-between gap-2 border-t-2 border-navy bg-ice px-5 py-3">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-navy/60">
              <FileSignature size={14} /> Countersign to bind
            </div>
            <div className="flex gap-2">
              <button
                onClick={onClose}
                className="border border-navy px-3 py-1.5 font-mono text-[11px] font-bold text-navy hover:bg-white"
              >
                Decline
              </button>
              <button
                onClick={countersign}
                className="border border-navy bg-navy px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-ice hover:bg-navy2"
              >
                Countersign &amp; Execute
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- sub-parts */
function Clause({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4 border border-navy bg-white">
      <div className="border-b border-navy bg-navy px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-ice">
        {title}
      </div>
      <div className="space-y-1.5 px-3 py-2">{children}</div>
    </div>
  );
}

function Field({
  label,
  valueText,
  readOnly,
  highlight,
}: {
  label: string;
  valueText: string;
  readOnly?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="font-mono text-[10px] uppercase tracking-wide text-navy/60">{label}</span>
      <span
        className={`tabular-nums font-mono text-[11px] font-bold ${
          highlight ? 'text-navy2' : 'text-navy'
        } ${readOnly ? '' : ''}`}
      >
        {valueText}
      </span>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step = 1,
  suffix = '',
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  suffix?: string;
}) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="font-mono text-[10px] uppercase tracking-wide text-navy/60">{label}</span>
      <span className="flex items-center gap-1">
        {suffix === '%' ? '' : '$'}
        <input
          type="number"
          value={value}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="tabular-nums w-28 border border-navy bg-ice px-2 py-0.5 text-right font-mono text-[11px] font-bold text-navy outline-none focus:bg-white"
        />
        {suffix}
      </span>
    </label>
  );
}
