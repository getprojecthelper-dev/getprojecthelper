import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Notice | GetProjectHelper" },
      { name: "description", content: "How GetProjectHelper collects, uses, protects and shares personal data." },
      { property: "og:title", content: "GetProjectHelper Privacy Notice" },
      { property: "og:description", content: "How GetProjectHelper collects, uses, protects and shares personal data." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://getprojecthelper.com/privacy" },
      { property: "og:site_name", content: "GetProjectHelper" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "GetProjectHelper Privacy Notice" },
      { name: "twitter:description", content: "How GetProjectHelper collects, uses, protects and shares personal data." },
    ],
    links: [{ rel: "canonical", href: "https://getprojecthelper.com/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage title="Privacy Notice" description="This notice explains how GetProjectHelper handles personal data when you use the service.">
      <section>
        <h2>1. Who controls your data</h2>
        <p><strong>GetProjectHelper</strong> controls personal data processed through this service, except where another provider acts independently for its own purposes.</p>
      </section>
      <section>
        <h2>2. Data we collect</h2>
        <ul>
          <li><strong>Account data:</strong> name, email address, login identifiers and profile preferences.</li>
          <li><strong>Project content:</strong> ideas, prompts, documents, code, datasets, messages and other material you submit.</li>
          <li><strong>Usage data:</strong> features used, AI-credit activity, purchase status, timestamps and interaction records.</li>
          <li><strong>Technical data:</strong> IP address, device, browser, diagnostic logs and security events.</li>
          <li><strong>Support data:</strong> messages and information supplied when requesting help or exercising a right.</li>
        </ul>
        <p>Payment card information is collected and processed by Razorpay rather than stored by GetProjectHelper.</p>
      </section>
      <section>
        <h2>3. Why we use data</h2>
        <p>We process account and project data to perform our contract by providing the workspace, AI assistance, saved projects and purchased content. We process usage and technical data for our legitimate interests in security, fraud prevention, troubleshooting and product improvement. We process information where necessary to comply with tax, accounting and legal obligations. Where consent is required, such as for optional marketing or non-essential cookies, you may withdraw it.</p>
      </section>
      <section>
        <h2>4. Who receives data</h2>
        <p>We share only what is reasonably necessary with service providers supporting hosting, authentication, AI processing, analytics and customer support; professional advisers such as legal and accounting providers; and authorities when required by law. Razorpay receives the information needed to process new payments, recurring subscriptions and refunds securely. Sizcon Studios remains responsible for billing support and applicable tax compliance.</p>
      </section>
      <section>
        <h2>5. Retention</h2>
        <p>We retain account and project data while your account is active and for a reasonable period afterwards so we can provide the service, resolve disputes and meet legal obligations. Transaction and tax records may be retained for legally required periods. Data is deleted or anonymised when it is no longer needed.</p>
      </section>
      <section>
        <h2>6. Security</h2>
        <p>We use appropriate technical and organisational measures, including access controls, encrypted connections and restricted administrative access. No online service can guarantee absolute security.</p>
      </section>
      <section>
        <h2>7. International processing</h2>
        <p>Some providers may process data outside India. Where required, we use contractual and legal safeguards appropriate to the destination and the data involved.</p>
      </section>
      <section>
        <h2>8. Your rights</h2>
        <p>Subject to applicable Indian law, including the Digital Personal Data Protection Act, 2023 as brought into force, you may request access to or correction and erasure of your personal data, withdraw consent where processing relies on it, raise a grievance and nominate another person to exercise relevant rights. Other local laws may provide additional rights. Requests can be made through the support channel published within GetProjectHelper. We may verify your identity before acting on a request.</p>
      </section>
      <section>
        <h2>9. Cookies</h2>
        <p>GetProjectHelper uses essential browser storage and cookies for sign-in, security, preferences and core operation. If optional analytics or marketing cookies are introduced, we will provide appropriate information and choices. You can also control cookies through your browser, although blocking essential cookies may prevent sign-in or saved preferences.</p>
      </section>
      <section>
        <h2>10. Changes</h2>
        <p>We may update this notice as the service or law changes. The effective date above identifies the current version, and material changes will be communicated appropriately.</p>
      </section>
    </LegalPage>
  );
}
