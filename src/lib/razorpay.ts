import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getPaymentEnvironment, startOneTimePlanCheckout, startPlanCheckout, startProjectCheckout, verifyOneTimePlanPayment, verifyPlanPayment, verifyProjectPayment } from "@/lib/razorpay.functions";

type CheckoutResult = { razorpay_payment_id: string; razorpay_order_id?: string; razorpay_subscription_id?: string; razorpay_signature: string };
type CheckoutInstance = { open: () => void; on: (name: string, handler: (response: { error?: { description?: string } }) => void) => void };
type RazorpayWindow = Window & { Razorpay?: new (options: Record<string, unknown>) => CheckoutInstance };
let loading: Promise<void> | null = null;
async function loadCheckout() {
  if ((window as RazorpayWindow).Razorpay) return;
  if (!loading) loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => (window as RazorpayWindow).Razorpay ? resolve() : reject(new Error("Checkout could not be loaded."));
    script.onerror = () => { script.remove(); reject(new Error("Checkout could not be loaded.")); };
    document.head.appendChild(script);
  }).catch(error => { loading = null; throw error; });
  await loading;
}
export function usePaymentEnvironment() {
  const getEnvironment = useServerFn(getPaymentEnvironment);
  const { data } = useQuery({ queryKey: ["payment-environment"], queryFn: () => getEnvironment(), staleTime: 60000 });
  return data?.environment ?? "sandbox";
}
export function useRazorpayCheckout() {
  const startProject = useServerFn(startProjectCheckout);
  const confirmProject = useServerFn(verifyProjectPayment);
  const startPlan = useServerFn(startPlanCheckout);
  const confirmPlan = useServerFn(verifyPlanPayment);
  const startOneTime = useServerFn(startOneTimePlanCheckout);
  const confirmOneTime = useServerFn(verifyOneTimePlanPayment);
  const qc = useQueryClient();
  const refresh = async () => {
    await Promise.all(["my-plan", "credits", "project-purchases", "project-purchase"].map(key => qc.invalidateQueries({ queryKey: [key] })));
  };
  const open = async (options: Record<string, unknown>, verify: (response?: CheckoutResult) => Promise<boolean>, destination: string) => {
    await loadCheckout();
    const Checkout = (window as RazorpayWindow).Razorpay;
    if (!Checkout) throw new Error("Checkout could not be loaded.");
    let checking = false;
    const check = async (completed: boolean, response?: CheckoutResult) => {
      if (checking) return;
      checking = true;
      try {
        const paid = response ? await verify(response) : false;
        await refresh();
        if (paid) window.location.assign(destination);
        else if (completed) toast.info("Payment is being confirmed. Your workspace will update once it is verified.");
      } catch (error) { toast.error(error instanceof Error ? error.message : "Payment could not be checked."); }
      finally { checking = false; }
    };
    const checkout = new Checkout({ ...options, name: "Project Helper", handler: (response: CheckoutResult) => void check(true, response), modal: { ondismiss: () => void check(false) } });
    checkout.on("payment.failed", response => toast.error(response.error?.description ?? "Payment failed. You can try again."));
    checkout.open();
  };
  return {
    openProjectCheckout: async (options: { catalogProjectId: string; customerEmail?: string }) => {
      const order = await startProject({ data: { listingId: options.catalogProjectId } });
      if (!order.providerOrderId) throw new Error("Checkout is not ready yet.");
      await open({ key: order.keyId, order_id: order.providerOrderId, amount: order.amount, currency: order.currency, ...(options.customerEmail ? { prefill: { email: options.customerEmail } } : {}) }, async response => response.razorpay_order_id === order.providerOrderId && (await confirmProject({ data: { orderId: order.orderId, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature } })).paid, `/checkout/success?project=${encodeURIComponent(options.catalogProjectId)}`);
    },
    openPlanCheckout: async (options: { plan: "starter" | "student" | "professional"; customerEmail?: string }) => {
      const sub = await startPlan({ data: { plan: options.plan } });
      await open({ key: sub.keyId, subscription_id: sub.subscriptionId, ...(options.customerEmail ? { prefill: { email: options.customerEmail } } : {}) }, async response => response.razorpay_subscription_id === sub.subscriptionId && (await confirmPlan({ data: { subscriptionId: sub.subscriptionId, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature } })).active, "/welcome?plan=success");
    },
    openOneTimePlanCheckout: async (options: { plan: "starter" | "student" | "professional"; customerEmail?: string }) => {
      const order = await startOneTime({ data: { plan: options.plan } });
      await open({ key: order.keyId, order_id: order.providerOrderId, amount: order.amount, currency: order.currency, ...(options.customerEmail ? { prefill: { email: options.customerEmail } } : {}) },
        async response => response.razorpay_order_id === order.providerOrderId && (await confirmOneTime({ data: { orderId: order.orderId, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature } })).active,
        "/welcome?plan=success");
    },
  };
}
