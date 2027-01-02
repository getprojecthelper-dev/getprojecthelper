/**
 * Live AI credit usage meter. An action reserves an estimate up-front, the bar
 * fills while the run is in flight, then settles on the real cost.
 */

import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Zap } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { ACTION_LABELS, formatCredits } from "@/lib/credit-costs";
import { chargeOf } from "@/lib/run-charge";
import { cn } from "@/lib/utils";

interface MeterState {
  /** Number of the run on show; it changes when a newer action starts. */
  run: number;
  active: boolean;
  label: string;
  estimate: number;
  spent: number;
  startedAt: number;
  finishedAt: number | null;
  /** Bumped whenever a run settles or fails, so listeners can refresh balances. */
  revision: number;
}

const initial: MeterState = {
  run: 0,
  active: false,
  label: "",
  estimate: 0,
  spent: 0,
  startedAt: 0,
  finishedAt: null,
  revision: 0,
};

let state: MeterState = initial;
const listeners = new Set<() => void>();

function set(next: Partial<MeterState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const creditMeter = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => state,
  /** Returns the run's number, so only that run can finish what the meter shows. */
  start(action: string): number {
    const meta = ACTION_LABELS[action] ?? { label: "Working", estimate: 3 };
    set({
      run: state.run + 1,
      active: true,
      label: meta.label,
      estimate: meta.estimate,
      spent: 0,
      startedAt: Date.now(),
      finishedAt: null,
    });
    return state.run;
  },
  /** `spent` is the total the ledger charged for this run. */
  finish(run: number, spent: number) {
    // A newer action is on show; only refresh the balance for this one.
    if (run !== state.run) return set({ revision: state.revision + 1 });
    set({ active: false, spent, finishedAt: Date.now(), revision: state.revision + 1 });
  },
  cancel(run: number) {
    if (run !== state.run) return set({ revision: state.revision + 1 });
    set({ active: false, spent: 0, finishedAt: null, revision: state.revision + 1 });
  },
};

/** Wrap any AI server function so the meter runs while it is in flight. */
export function withMeter<A extends unknown[], R>(action: string, fn: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    const run = creditMeter.start(action);
    try {
      const result = await fn(...args);
      creditMeter.finish(run, chargeOf(result) ?? 0);
      return result;
    } catch (error) {
      // A run that fails part-way can still have paid for the AI calls that worked.
      const charged = chargeOf(error);
      if (charged) creditMeter.finish(run, charged);
      else creditMeter.cancel(run);
      throw error;
    }
  };
}

const useMeter = () => useSyncExternalStore(creditMeter.subscribe, creditMeter.get, () => initial);

export function CreditMeter() {
  const meter = useMeter();
  const queryClient = useQueryClient();
  const [tick, setTick] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!meter.active) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 120);
    return () => window.clearInterval(id);
  }, [meter.active]);

  // Refresh balances after every settled or failed run (revision bumps both times).
  useEffect(() => {
    if (meter.revision === 0) return;
    void queryClient.invalidateQueries({ queryKey: ["credits"] });
  }, [meter.revision, queryClient]);

  useEffect(() => {
    if (meter.active || meter.finishedAt) setVisible(true);
    if (!meter.active && meter.finishedAt) {
      const id = window.setTimeout(() => setVisible(false), 4000);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [meter.active, meter.finishedAt]);

  if (!visible) return null;

  // The hold is only a reservation: the live counter keeps climbing past it
  // for long runs, since the final charge is the real usage, not the hold.
  const elapsed = (Date.now() - meter.startedAt) / 1000 + tick * 0;
  const progress = meter.active ? 1 - Math.exp(-elapsed / 14) : 1;
  const running = Number(
    (meter.estimate * (elapsed <= 14 ? progress : 1 - Math.exp(-1) + (elapsed - 14) / 28)).toFixed(
      2,
    ),
  );
  const overHold = meter.active && running > meter.estimate;

  return (
    <div className="credit-run-toast-layer pointer-events-none fixed bottom-5 right-5 w-[21rem] max-w-[calc(100vw-2.5rem)]">
      <div
        className={cn(
          "credit-run-toast rounded-2xl border p-4 shadow-xl backdrop-blur",
          "animate-in fade-in slide-in-from-bottom-2",
          meter.active ? "is-running" : "is-complete",
        )}
        aria-live="polite"
        role="status"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="credit-run-toast__mark" aria-hidden="true">
              {meter.active ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-5">{meter.label}</span>
              <span className="credit-run-toast__eyebrow">
                {meter.active ? "AI IN PROGRESS" : "FINISHED"}
              </span>
            </span>
          </div>
          <span className="credit-run-toast__amount">
            <Zap className="h-3.5 w-3.5" />
            {formatCredits(meter.active ? running : meter.spent)}
            <span>credits</span>
          </span>
        </div>

        <div
          className="credit-run-toast__track mt-4 h-1.5 overflow-hidden rounded-full"
          role="progressbar"
          aria-label={meter.active ? "AI run progress" : "AI run complete"}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(Math.min(100, progress * 100))}
        >
          <div
            className="credit-run-toast__progress h-full rounded-full transition-[width] duration-300 ease-out"
            style={{ width: `${Math.min(100, progress * 100)}%` }}
          />
        </div>

        <p className="credit-run-toast__message mt-3 text-xs">
          {meter.active
            ? overHold
              ? `Above the ${formatCredits(meter.estimate)}-credit hold — the run continues and you pay what it uses.`
              : `Holding ${formatCredits(meter.estimate)} credits — you only pay for what the run uses.`
            : meter.spent === 0
              ? "No credits were used for this run."
              : `Charged ${formatCredits(meter.spent)} credits for this run.`}
        </p>
      </div>
    </div>
  );
}
