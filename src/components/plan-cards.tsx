import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FeatureArt } from "@/components/homepage-features";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCurrency } from "@/hooks/use-currency";
import { usePaymentEnvironment, useRazorpayCheckout } from "@/lib/razorpay";
import { cancelPlan, changePlan, getMyPlan } from "@/lib/plans.functions";
import { listSubscriptionPlanPrices } from "@/lib/subscription-plan-prices.functions";
import { PLANS, getPlan } from "@/lib/plans";

import { cn } from "@/lib/utils";

const RANK = { free: 0, starter: 1, student: 2, professional: 3 } as const;

/** The picture above each plan on the public pricing page. */
const PLAN_ART = {
  free: "understand",
  starter: "document",
  student: "viva",
  professional: "build",
} as const;

const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

export function PlanCards({
  className,
  illustrated = false,
}: {
  className?: string;
  illustrated?: boolean;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const environment = usePaymentEnvironment();
  const { openPlanCheckout, openOneTimePlanCheckout } = useRazorpayCheckout();
  const { detectedCountry } = useCurrency();
  const fetchPlan = useServerFn(getMyPlan);
  const doChange = useServerFn(changePlan);
  const doCancel = useServerFn(cancelPlan);
  const fetchPrices = useServerFn(listSubscriptionPlanPrices);
  const [busy, setBusy] = useState<string | null>(null);

  const { data: mine } = useQuery({
    queryKey: ["my-plan", user?.id, environment],
    queryFn: () => fetchPlan({ data: { environment } }),
    enabled: Boolean(user),
  });
  const { data: configuredPrices } = useQuery({ queryKey: ["subscription-plan-prices"], queryFn: () => fetchPrices() });
  const current = getPlan(mine?.plan);
  const checkoutCurrency = mine?.currency === "INR" || mine?.currency === "USD"
    ? mine.currency
    : detectedCountry === "IN" ? "INR" : "USD";

  const chooseOneTime = async (planId: (typeof PLANS)[number]["id"]) => {
    const plan = getPlan(planId);
    if (!user || !plan.priceId || plan.id === "free" || current.id !== "free") return;
    setBusy(`${planId}-once`);
    try {
      await openOneTimePlanCheckout({ plan: plan.id, ...(user.email ? { customerEmail: user.email } : {}) });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const choose = async (planId: (typeof PLANS)[number]["id"]) => {
    const plan = getPlan(planId);
    if (!user || !plan.priceId) return;
    setBusy(planId);
    try {
      if (current.id === "free" || mine?.provider === "legacy") {
        if (plan.id === "free") return;
        if (mine?.provider === "legacy" && !window.confirm("Starting a new plan does not cancel your previous subscription. Cancel it through your original billing receipt or support to avoid two subscriptions. Continue?")) return;
        await openPlanCheckout({ plan: plan.id, ...(user.email ? { customerEmail: user.email } : {}) });
      } else {
        await doChange({
          data: { environment, plan: planId as "starter" | "student" | "professional" },
        });
        toast.success(`Switched to ${plan.name}. Your updated plan is reflected in your workspace.`);
        setTimeout(() => queryClient.invalidateQueries({ queryKey: ["my-plan"] }), 2500);
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    setBusy("cancel");
    try {
      await doCancel({ data: { environment } });
      toast.success("Your plan stays active until the end of this paid month.");
      setTimeout(() => queryClient.invalidateQueries({ queryKey: ["my-plan"] }), 2500);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={className}>
      {mine?.provider === "legacy" && <p className="mb-5 text-sm text-muted-foreground">Your previous subscription remains active until its paid period ends. Use Previous billing support to cancel it; starting a new plan does not cancel it automatically.</p>}
      <div className="pricing-plan-grid grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {PLANS.filter((plan) => plan.isPublic !== false || current.id === plan.id).map((plan) => {
          const isCurrent = Boolean(user) && current.id === plan.id;
          const currency = checkoutCurrency;
          const priceAmount = isCurrent && mine?.amount != null
            ? mine.amount / 100
            : currency === "USD"
              ? configuredPrices?.find((item) => item.planId === plan.id)?.usdPrice ?? plan.usdPrice
              : configuredPrices?.find((item) => item.planId === plan.id)?.inrPrice ?? plan.inrPrice;
          const price = plan.priceId
            ? new Intl.NumberFormat(currency === "USD" ? "en-US" : "en-IN", {
                style: "currency",
                currency,
                minimumFractionDigits: currency === "USD" ? 2 : 0,
                maximumFractionDigits: currency === "USD" ? 2 : 0,
              }).format(priceAmount ?? plan.inrPrice)
            : illustrated
              ? currency === "USD"
                ? "$0"
                : "₹0"
              : "Free";
          return (
            <div
              key={plan.id}
              data-plan={plan.id}
              className={cn(
                "pricing-plan-card relative flex flex-col rounded-2xl border p-6",
                plan.badge && "pricing-plan-card--featured",
              )}
            >
              {illustrated && <FeatureArt id={PLAN_ART[plan.id]} />}
              {plan.badge && (
                <span className="pricing-plan-badge absolute -top-3 left-6 rounded-full px-3 py-0.5 text-xs font-semibold">
                  {plan.badge}
                </span>
              )}
              <h3 className="pricing-plan-name font-display text-xl">{plan.name}</h3>
              <p className="pricing-plan-tagline text-sm">{plan.tagline}</p>
              <p className="pricing-plan-price mt-4">
                <span className="font-display text-4xl">{price}</span>
                {plan.priceId && <span className="pricing-plan-period text-sm"> / month</span>}
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="pricing-plan-feature flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-6 space-y-2">
                {!user ? (
                  <Button
                    asChild
                    className="pricing-plan-action w-full"
                    variant={plan.badge ? "default" : "outline"}
                  >
                    <Link to="/auth" search={{ mode: "signup" }}>
                      {plan.priceId ? `Get ${plan.name}` : "Start free"}
                    </Link>
                  </Button>
                ) : isCurrent ? (
                  <>
                    <Button className="pricing-plan-action w-full" variant="secondary" disabled>
                      Current plan
                    </Button>
                    {plan.priceId && mine?.provider !== "razorpay_one_time" && !mine?.cancelAtPeriodEnd && (
                      <Button
                        className="pricing-plan-action pricing-plan-action--quiet w-full"
                        variant="ghost"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => mine?.provider === "legacy" ? window.location.assign("/contact") : void cancel()}
                      >
                        {mine?.provider === "legacy" ? "Previous billing support" : "Cancel plan"}
                      </Button>
                    )}
                    {mine?.cancelAtPeriodEnd && mine.periodEnd && (
                      <p className="text-center text-xs text-muted-foreground">
                        Ends {new Date(mine.periodEnd).toLocaleDateString()}
                      </p>
                    )}
                  </>
                ) : plan.priceId ? (
                  <Button
                    className="pricing-plan-action w-full"
                    variant={plan.badge ? "default" : "outline"}
                    disabled={busy !== null || mine?.provider === "razorpay_one_time"}
                    onClick={() => choose(plan.id)}
                  >
                    {busy === plan.id
                      ? "Opening…"
                      : current.id === "free"
                        ? `Get ${plan.name}`
                        : RANK[plan.id] > RANK[current.id]
                          ? `Upgrade to ${plan.name}`
                          : `Switch to ${plan.name}`}
                  </Button>
                ) : null}
                {user && plan.priceId && current.id === "free" && (
                  <Button
                    className="pricing-plan-action pricing-plan-action--quiet w-full"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => chooseOneTime(plan.id)}
                  >
                    {busy === `${plan.id}-once` ? "Opening…" : "Pay once for 1 month"}
                  </Button>
                )}
                {mine?.provider === "razorpay_one_time" && !isCurrent && plan.priceId && (
                  <p className="text-center text-xs text-muted-foreground">Available after your current month ends.</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="pricing-currency-disclaimer">
        {detectedCountry
          ? `Location detected: ${countryName(detectedCountry)}. `
          : ""}
        {mine?.currency
          ? `Prices are shown in ${mine.currency} to match your current subscription.`
          : detectedCountry === "IN"
            ? "New subscriptions are billed in INR for India."
            : "New subscriptions are billed in USD outside India."} Monthly subscriptions renew automatically until canceled. One-time access expires after one month and requires manual renewal.
      </p>
    </div>
  );
}

function errorText(e: unknown) {
  const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";
  return message || "Something went wrong.";
}
