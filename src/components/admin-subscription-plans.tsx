import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { decideSubscriptionPriceRequest, listSubscriptionPlanPrices, listSubscriptionPriceRequests, saveSubscriptionPlanPrice, type PendingPriceRequest, type SubscriptionPlanPrice } from "@/lib/subscription-plan-prices.functions";

function PriceEditor({ plan }: { plan: SubscriptionPlanPrice }) {
  const save = useServerFn(saveSubscriptionPlanPrice);
  const queryClient = useQueryClient();
  const [inr, setInr] = useState(String(plan.inrPrice));
  const [usd, setUsd] = useState(String(plan.usdPrice));
  const mutation = useMutation({
    mutationFn: () => save({ data: { planId: plan.planId as "starter" | "student" | "professional", inrPrice: Number(inr), usdPrice: Number(usd) } }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["subscription-plan-prices"] });
      await queryClient.invalidateQueries({ queryKey: ["subscription-price-requests"] });
      await queryClient.invalidateQueries({ queryKey: ["plan-cards"] });
      if (result.pending) toast.info(plan.name + " price reduction is waiting for another admin to approve it.");
      else toast.success(plan.name + " pricing saved.");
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

function PendingRequest({ request }: { request: PendingPriceRequest }) {
  const decide = useServerFn(decideSubscriptionPriceRequest);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (approve: boolean) => decide({ data: { id: request.id, approve } }),
    onSuccess: async (_result, approve) => {
      await queryClient.invalidateQueries({ queryKey: ["subscription-price-requests"] });
      await queryClient.invalidateQueries({ queryKey: ["subscription-plan-prices"] });
      await queryClient.invalidateQueries({ queryKey: ["plan-cards"] });
      toast.success(approve ? request.name + " price reduction approved." : "Price reduction request removed.");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return <div className="panel flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
    <div className="min-w-0">
      <p className="font-medium">{request.name}: ₹{request.inrPrice} · ${request.usdPrice} per month</p>
      <p className="text-muted-foreground">{request.requestedByYou ? "Requested by you — another admin must approve it." : "Requested by another admin."}</p>
    </div>
    <div className="flex shrink-0 gap-2">
      {request.requestedByYou ? null : <Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate(true)}>Approve</Button>}
      <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate(false)}>{request.requestedByYou ? "Cancel request" : "Reject"}</Button>
    </div>
  </div>;
}

export function AdminSubscriptionPlans() {
  const fetchRequests = useServerFn(listSubscriptionPriceRequests);
  const requests = useQuery({ queryKey: ["subscription-price-requests"], queryFn: () => fetchRequests() });
  const fetchPrices = useServerFn(listSubscriptionPlanPrices);
  const { data, isPending, error, refetch } = useQuery({ queryKey: ["subscription-plan-prices"], queryFn: () => fetchPrices() });
  return <section className="space-y-4">
    <div><h2 className="font-display text-xl">Subscription pricing</h2><p className="mt-1 text-sm text-muted-foreground">Set monthly INR prices for India and USD prices for all other countries. Price changes apply to new checkouts; existing subscriptions keep their current billing amount. Lowering a price needs approval from a different admin before it applies.</p></div>
    {requests.data?.length ? <div className="space-y-2"><h3 className="text-sm font-medium">Price reductions waiting for approval</h3>{requests.data.map((request) => <PendingRequest key={request.id} request={request} />)}</div> : null}
    {isPending ? <p>Loading subscription prices…</p> : error ? <div><p className="text-sm text-destructive">{error.message}</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div> : data?.map((plan) => <PriceEditor key={plan.planId} plan={plan} />)}
  </section>;
}
