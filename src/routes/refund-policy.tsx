import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/refund-policy")({
  head: () => ({
    meta: [
      { title: "Refund Policy | GetProjectHelper" },
      { name: "description", content: "Learn how to request a refund for GetProjectHelper credit packs and ready-made project purchases." },
      { property: "og:title", content: "GetProjectHelper Refund Policy" },
      { property: "og:description", content: "How to request a refund for GetProjectHelper credit packs and ready-made project purchases." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://getprojecthelper.com/refund-policy" },
      { property: "og:site_name", content: "GetProjectHelper" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "GetProjectHelper Refund Policy" },
      { name: "twitter:description", content: "How to request a refund for GetProjectHelper credit packs and ready-made project purchases." },
    ],
    links: [{ rel: "canonical", href: "https://getprojecthelper.com/refund-policy" }],
  }),
  component: RefundPolicyPage,
});

function RefundPolicyPage() {
  return (
      <LegalPage title="Refund Policy" description="A straightforward 30-day refund policy for purchases made through GetProjectHelper.">
      <section>
        <h2>30-day money-back guarantee</h2>
        <p>Sizcon Studios offers a 30-day money-back guarantee. If you are not satisfied with a credit pack or project purchase, you may request a full refund within 30 days of the order date.</p>
      </section>
      <section>
        <h2>How to request a refund</h2>
        <p>To request a refund, use our <a href="/contact">Contact page</a> with the email address associated with your purchase and your payment reference. Approved refunds for new purchases are processed through Razorpay. For purchases made through a previous provider, use the support details in your original billing receipt.</p>
      </section>
      <section>
        <h2>Processing</h2>
        <p>Approved refunds are returned to the original payment method. Bank processing times can vary. Where required, applicable taxes, including GST, are adjusted as part of the refund.</p>
      </section>
      <section>
        <h2>Your statutory rights</h2>
        <p>This policy does not limit rights or remedies available under applicable consumer-protection law.</p>
      </section>
    </LegalPage>
  );
}
