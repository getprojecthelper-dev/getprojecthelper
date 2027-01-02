import "./homepage-faq.css";

import { Plus } from "lucide-react";

import owl from "@/assets/mentor-mark.webp";

const QUESTIONS = [
  {
    question: "What can I start with?",
    answer:
      "Bring a job description, a college project idea, or a professional goal. If you are not sure what to build, ask AI to suggest an idea for a domain you choose.",
  },
  {
    question: "What can GetProjectHelper help me create?",
    answer:
      "Build a guided project workspace with requirements, research, relevant datasets, project files, tasks, schedule and budget planning, code, testing and documentation. Available sections depend on the project. Documents can include a synopsis, project report, research paper, literature review and README.",
  },
  {
    question: "Do I need to be an experienced developer?",
    answer:
      "No. Choose an appropriate code complexity, follow the implementation steps, review code explanations, and ask the AI Mentor questions about your project.",
  },
  {
    question: "Can I start from a ready-made project?",
    answer:
      "Yes. Browse the ready-made projects to find a starting point, then make it your own. Availability is shown on each project.",
  },
];

export function FaqList({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <div className="homepage-faq__list landing-scroll-reveal">
      {/* A shared name lets the browser keep one answer open at a time. */}
      {items.map(({ question, answer }, index) => (
        <details key={question} name="faq" open={index === 0}>
          <summary>
            {question}
            <Plus className="size-5" aria-hidden="true" />
          </summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}

export function HomepageFaq() {
  return (
    <section
      id="faq"
      aria-labelledby="landing-faq-title"
      className="landing-faq border-b px-5 py-14 sm:px-8"
    >
      <div className="homepage-faq mx-auto max-w-[90rem]">
        <div className="landing-scroll-reveal">
          <h2
            id="landing-faq-title"
            className="font-display text-2xl font-semibold leading-tight tracking-[-.05em] sm:text-[2rem]"
          >
            Frequently asked questions
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#52525b] sm:text-base">
            Quick answers about building, learning and buying projects.
          </p>
          <svg className="homepage-faq__art" viewBox="0 0 400 200" fill="none" aria-hidden="true">
            <path
              d="M0 164c66-30 134 22 200 0s134-22 200 0"
              stroke="#fff"
              strokeWidth="4"
              strokeDasharray="10 10"
            />
            <circle cx="150" cy="102" r="70" fill="#fff" />
            <image href={owl} x="63" y="10" width="174" height="174" />
            <path
              d="M248 34h72a14 14 0 0 1 14 14v52a14 14 0 0 1-14 14h-62l-24 18V48a14 14 0 0 1 14-14Z"
              fill="#4285f4"
            />
            <path
              d="M273 64a11.500 11.500 0 1 1 16 10.600c-3.600 1.600-4.500 3.600-4.500 7.400"
              stroke="#fff"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <circle cx="284.500" cy="96" r="4.500" fill="#fff" />
            <circle cx="46" cy="58" r="10" fill="#ea4335" />
            <circle cx="358" cy="142" r="9" fill="#fbbc04" />
          </svg>
        </div>
        <FaqList items={QUESTIONS} />
      </div>
    </section>
  );
}
