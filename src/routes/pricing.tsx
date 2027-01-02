import { Link, createFileRoute } from "@tanstack/react-router";

import brandMark from "@/assets/mentor-mark.webp";
import { FaqList } from "@/components/homepage-faq";
import { PlanCards } from "@/components/plan-cards";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { STARTER_CREDITS } from "@/lib/credit-costs";

import "@/components/pricing.css";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "GetProjectHelper Pricing | Free, Starter, Student & Max" },
      {
        name: "description",
        content:
          "Compare Free, Starter, Student and Max plans for AI credits, project limits, research, documentation and mentor access. Prices are shown in INR in India and USD elsewhere.",
      },
      { property: "og:title", content: "GetProjectHelper Pricing | Free, Starter, Student & Max" },
      {
        property: "og:description",
        content:
          "Compare monthly AI credit allowances, active project limits and included project tools. Prices are shown in INR in India and USD elsewhere.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://getprojecthelper.com/pricing" },
      { property: "og:site_name", content: "GetProjectHelper" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "GetProjectHelper Pricing | Free, Starter, Student & Max" },
      {
        name: "twitter:description",
        content: "Compare monthly AI credits, project limits and tools for every plan.",
      },
    ],
    links: [{ rel: "canonical", href: "https://getprojecthelper.com/pricing" }],
  }),
  component: PricingPage,
});

const FAQ = [
  {
    question: "What is a credit?",
    answer: "Credits measure your AI usage across build steps, documents and Mentor chats.",
  },
  {
    question: "Do unused credits roll over?",
    answer: "No. Each month your credits reset to your plan's amount.",
  },
  {
    question: "What happens when I hit my limit?",
    answer: "AI features pause until your next monthly reset, or until you upgrade.",
  },
  {
    question: "Can I change or cancel my plan?",
    answer:
      "Yes. Upgrades and downgrades apply straight away and the price difference is charged or credited. Cancelling keeps your plan until the end of the paid month.",
  },
];

function PricingPage() {
  const { user } = useAuth();

  return (
    <main className="pricing-page min-h-screen">
      <header className="pricing-header">
        <Link to="/" className="pricing-brand">
          <img src={brandMark} alt="" width={40} height={40} />
          GetProjectHelper
        </Link>
        <nav aria-label="Account">
          {user ? (
            <Button asChild className="pricing-start">
              <Link to="/welcome">Open workspace</Link>
            </Button>
          ) : (
            <>
              <Link to="/auth" search={{ mode: "login" }} className="pricing-signin">
                Sign in
              </Link>
              <Button asChild className="pricing-start">
                <Link to="/auth" search={{ mode: "signup" }}>
                  Start free
                </Link>
              </Button>
            </>
          )}
        </nav>
      </header>

      <div className="pricing-content">
        <h1>Start free, upgrade when your project grows</h1>
        <p className="pricing-lead">
          Every new account gets {STARTER_CREDITS} free credits. Paid plans add more credits, more
          projects and more help.
        </p>

        <PlanCards className="mt-6" illustrated />

        <section className="pricing-questions homepage-faq" aria-labelledby="pricing-faq-title">
          <div>
            <h2 id="pricing-faq-title">Questions about plans</h2>
            <div className="pricing-code">
              <h3>Have a campus or referral code?</h3>
              <p>
                {user
                  ? "Redeem it on your credits page. No payment details needed."
                  : "Create a free account, then redeem it on your credits page. No payment details needed."}
              </p>
              <Button asChild className="pricing-start">
                {user ? (
                  <Link to="/credits">Redeem a code</Link>
                ) : (
                  <Link to="/auth" search={{ mode: "signup" }}>
                    Create a free account
                  </Link>
                )}
              </Button>
            </div>
          </div>
          <FaqList items={FAQ} />
        </section>
      </div>
    </main>
  );
}
