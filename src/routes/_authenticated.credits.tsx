import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, ChevronDown, ChevronUp, Gift, Zap } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { PlanCards } from "@/components/plan-cards";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { STARTER_CREDITS, formatCredits } from "@/lib/credit-costs";
import { getMyCredits, redeemCode } from "@/lib/credits.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/credits")({
  head: () => ({
    meta: [
      { title: "AI credits — GetProjectHelper" },
      {
        name: "description",
        content:
          "Track your AI credit balance, usage history and redeem referral codes in GetProjectHelper.",
      },
      { property: "og:title", content: "AI credits — GetProjectHelper" },
      { property: "og:description", content: "Your balance, usage history and monthly plans." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CreditsPage,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <div className="mx-auto max-w-md p-10">
      <ErrorState message={error instanceof Error ? error.message : "Something went wrong."} />
    </div>
  ),
  notFoundComponent: () => (
    <EmptyState title="Nothing here" description="This page does not exist." />
  ),
});

const KIND_LABEL: Record<string, string> = {
  grant: "Starter credits",
  redeem: "Code redeemed",
  purchase: "Plan credits",
  hold: "Reserved",
  spend: "AI run",
  refund: "Returned",
  adjust: "Adjustment",
};

function CreditsPage() {
  const fetchCredits = useServerFn(getMyCredits);
  const redeem = useServerFn(redeemCode);
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [showAllTransactions, setShowAllTransactions] = useState(false);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["credits"],
    queryFn: () => fetchCredits(),
  });

  const redeemMutation = useMutation({
    mutationFn: (value: string) => redeem({ data: { code: value } }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setCode("");
      void qc.invalidateQueries({ queryKey: ["credits"] });
      toast.success(`${formatCredits(result.credits)} credits added to your balance.`);
    },
    onError: (err: unknown) =>
      toast.error(err instanceof Error ? err.message : "That code could not be redeemed."),
  });

  if (isPending) return <LoadingState label="Loading your credits…" />;
  if (isError)
    return (
      <div className="mx-auto max-w-md p-10">
        <ErrorState
          message={error instanceof Error ? error.message : "Could not load your credits."}
          onRetry={() => void refetch()}
        />
      </div>
    );

  const visibleTransactions = showAllTransactions
    ? data.transactions
    : data.transactions.slice(0, 5);

  return (
    <main className="credits-page mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        title="AI credits"
        description="Credits pay for every AI run — planning, writing sections, and fixing errors. Unused reserved credits always come back to you."
      />

      <section className="credits-summary grid gap-4 sm:grid-cols-3" aria-label="Credit summary">
        <div className="credits-stat-card credits-stat-card--balance rounded-xl border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Balance</p>
          <p className="mt-2 flex items-center gap-2 font-display text-3xl">
            <Zap className="h-6 w-6 text-primary" />
            {formatCredits(data.balance)}
          </p>
        </div>
        <div className="credits-stat-card rounded-xl border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Total received</p>
          <p className="mt-2 font-display text-3xl">{formatCredits(data.lifetimeGranted)}</p>
        </div>
        <div className="credits-stat-card rounded-xl border border-border bg-card p-5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Total used</p>
          <p className="mt-2 font-display text-3xl">{formatCredits(data.lifetimeSpent)}</p>
        </div>
      </section>

      <section className="credits-redeem rounded-xl border border-border bg-card p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-display text-lg">
          <Gift className="h-4 w-4 text-primary" />
          Redeem a code
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Got a referral or campus code? Enter it to top up your balance.
        </p>
        <form
          className="credits-redeem__form mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.trim()) redeemMutation.mutate(code.trim());
          }}
        >
          <Input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="STUDENT50"
            className="font-mono uppercase sm:max-w-xs"
            maxLength={40}
          />
          <Button type="submit" disabled={!code.trim() || redeemMutation.isPending}>
            {redeemMutation.isPending ? "Checking…" : "Redeem"}
          </Button>
        </form>
      </section>

      <section>
        <h2 className="font-display text-lg">Plans</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every new account starts with {STARTER_CREDITS} free credits. Compare monthly plans for
          more credits and room to manage projects.
        </p>
        <PlanCards className="credits-plan-list mt-5" />
      </section>

      <section id="transactions" className="credits-activity scroll-mt-24">
        <h2 className="font-display text-lg">Recent activity</h2>
        {data.transactions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No credit activity yet.</p>
        ) : (
          <ul id="credit-transaction-list" className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
            {visibleTransactions.map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {KIND_LABEL[tx.kind] ?? tx.kind}
                    {tx.feature ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {tx.feature.replace(/_/g, " ")}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(tx.created_at).toLocaleString()}
                    {tx.status && tx.status !== "settled" ? ` · ${tx.status}` : ""}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-mono tabular-nums",
                    tx.delta >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-foreground",
                  )}
                >
                  {tx.delta >= 0 ? "+" : "−"}
                  {formatCredits(Math.abs(tx.delta))}
                </span>
              </li>
            ))}
          </ul>
        )}
        {data.transactions.length > 5 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-3 gap-2 text-muted-foreground hover:text-foreground"
            aria-expanded={showAllTransactions}
            aria-controls="credit-transaction-list"
            onClick={() => setShowAllTransactions((current) => !current)}
          >
            {showAllTransactions ? (
              <>
                Show less <ChevronUp className="h-4 w-4" />
              </>
            ) : (
              <>
                View all {data.transactions.length} entries <ChevronDown className="h-4 w-4" />
              </>
            )}
          </Button>
        )}
      </section>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5" />
        Reserved credits that an AI run does not use are returned automatically.
      </p>
    </main>
  );
}
