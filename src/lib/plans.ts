/** Subscription plan allowances are expressed in customer-facing AI credits. */
export type PlanId = "free" | "starter" | "student" | "professional";

export interface Plan {
  id: PlanId;
  name: string;
  inrPrice: number;
  /** International monthly price in USD. */
  usdPrice: number;
  currency?: "INR" | "USD";
  priceId: string | null;
  tagline: string;
  credits: number;
  /** The database enforces the same numbers in plan_project_limit(). */
  projectLimit: number;
  badge?: string;
  /** Hidden from new purchases while existing subscribers keep their plan. */
  isPublic?: boolean;
  features: string[];
}

const projectsLine = (limit: number) => `${limit} active project${limit === 1 ? "" : "s"}`;

const ALLOWANCES: Plan[] = [
  {
    id: "free",
    name: "Free",
    inrPrice: 0,
    usdPrice: 0,
    priceId: null,
    tagline: "Explore your first project idea",
    credits: 100,
    projectLimit: 1,
    features: [
      "100 free joining credits",
      "Download files and folders as ZIP",
      "Project documentation",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    inrPrice: 199,
    usdPrice: 1,
    currency: "USD",
    priceId: "starter_monthly",
    tagline: "Plan your first complete project",
    badge: "Special discount",
    credits: 1000,
    projectLimit: 2,
    features: [
      "1,000 AI credits",
      "Everything in Free",
      "Requirements, tasks and schedule",
      "Research and dataset guidance",
      "Core project documents",
      "Standard AI Mentor",
    ],
  },
  {
    id: "student",
    name: "Student",
    inrPrice: 399,
    usdPrice: 4.99,
    priceId: "student_monthly",
    tagline: "For students building standout projects",
    badge: "Best value",
    credits: 1000,
    projectLimit: 3,
    features: [
      "1,000 credits each month",
      "Better project suggestions",
      "Find relevant research papers",
      "Student viva practice",
      "Project documentation",
      "AI Project Mentor",
      "Build projects from a job description",
    ],
  },
  {
    id: "professional",
    name: "Max",
    inrPrice: 999,
    usdPrice: 11.99,
    priceId: "professional_monthly",
    tagline: "For serious, production-ready builds",
    credits: 3000,
    projectLimit: 15,
    features: [
      "3,000 total credits",
      "Everything in Student",
      "Production-level code",
    ],
  },
];

/** The project line comes from projectLimit, so Pricing can't promise a different number. */
export const PLANS: Plan[] = ALLOWANCES.map((plan) => ({
  ...plan,
  features: [plan.features[0]!, projectsLine(plan.projectLimit), ...plan.features.slice(1)],
}));

export const getPlan = (id: string | null | undefined): Plan =>
  PLANS.find((p) => p.id === id) ?? PLANS[0]!;

export const planForPriceId = (priceId: string | null | undefined): Plan | null =>
  PLANS.find((p) => p.priceId && p.priceId === priceId) ?? null;
