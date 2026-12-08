import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listSubscriptionPlanPrices, saveSubscriptionPlanPrice, type SubscriptionPlanPrice } from "@/lib/subscription-plan-prices.functions";

function PriceEditor({ plan }: { plan: SubscriptionPlanPrice }) {
  const save = useServerFn(saveSubscriptionPlanPrice);
  const queryClient = useQueryClient();
  const [inr, setInr] = useState(String(plan.inrPrice));
  const [usd, setUsd] = useState(String(plan.usdPrice));
  const mutation = useMutation({
    mutationFn: () => save({ data: { planId: plan.planId as "starter" | "student" | "professional", inrPrice: Number(inr), usdPrice: Number(usd) } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["subscription-plan-prices"] });
      await queryClient.invalidateQueries({ queryKey: ["plan-cards"] });
      toast.success(plan.name + " pricing saved.");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return <form className="panel space-y-4 p-5" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
    <h3 className="font-display text-lg">{plan.name}</h3>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-1 text-sm">India monthly price (INR)<Input type="number" min="1" step="0.01" value={inr} onChange={(event) => setInr(event.target.value)} required /></label>
      <label className="space-y-1 text-sm">International monthly price (USD)<Input type="number" min="1" step="0.01" value={usd} onChange={(event) => setUsd(event.target.value)} required /></label>
    </div>
    <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : "Save prices"}</Button>
  </form>;
}

export function AdminSubscriptionPlans() {
  const fetchPrices = useServerFn(listSubscriptionPlanPrices);
  const { data, isPending, error, refetch } = useQuery({ queryKey: ["subscription-plan-prices"], queryFn: () => fetchPrices() });
  return <section className="space-y-4">
    <div><h2 className="font-display text-xl">Subscription pricing</h2><p className="mt-1 text-sm text-muted-foreground">Set monthly INR prices for India and USD prices for all other countries. Price changes apply to new checkouts; existing subscriptions keep their current billing amount.</p></div>
    {isPending ? <p>Loading subscription prices…</p> : error ? <div><p className="text-sm text-destructive">{error.message}</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div> : data?.map((plan) => <PriceEditor key={plan.planId} plan={plan} />)}
  </section>;
}
