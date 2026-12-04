# Project Helper

**Project Helper** is a student-focused platform that turns a project idea into a complete, portfolio-ready project — with real code files, documentation, and guidance at every step.

Live site: https://www.getprojecthelper.com

## What it does

### For students

- **Guided project creation** — Describe an idea (or pick a problem statement) and the platform plans a full project: roadmap, folder structure, and every file the project needs.
- **Project workspace** — A split-screen builder: the implementation roadmap on one side, a VS Code-style code editor (file tree + editor) on the other. Click **Generate** on any step and the code is written live into the right file in front of you.
- **Real, editable files** — Every project file is saved to your workspace. You can edit code directly in the editor, and your changes are preserved — regeneration never overwrites your edits.
- **Notebooks** — Jupyter notebooks (`.ipynb`) open as readable Python with cell markers, and edits save back as valid notebooks.
- **Three code levels** — Choose how the code is written:
  - **Essential** — simple, readable code for beginners
  - **Intermediate** — clean, modular, professional code
  - **Production** — robust, efficient, real-world engineering
- **AI Mentor** — Ask questions about your project and get help debugging or understanding the code.
- **Documentation & Viva prep** — Generate project documentation, README files, reports, and viva (oral exam) question-and-answer material.
- **Downloads** — Export your finished project as a ZIP.
- **Project domains** — Software Development, Project Management, and Data Science, with dataset recommendations for data projects.
- **Buy projects (store)** — A premade-projects store where complete projects can be purchased (currently locked — "Launching soon").

### Plans & credits

AI usage is metered in credits based on actual model token usage:

| Plan         | Price   | Monthly credits                          | Active projects |
| ------------ | ------- | ---------------------------------------- | --------------- |
| Free         | ₹0      | 100K token-equivalent (one-time welcome) | 1               |
| Starter      | ₹199/mo | 1M token-equivalent                      | 2               |
| Student      | ₹399/mo | 3M token-equivalent                      | 5               |
| Professional | ₹999/mo | 10M token-equivalent                     | 15              |

- Credits settle at real model rates (1,000 input tokens = 1 credit; 1,000 output tokens = 5 credits).
- When credits run out, AI features pause until the next monthly reset or an upgrade.
- New checkout prices are billed in INR.
- Subscriptions are handled through Razorpay checkout with provider-verified activation.

### For admins

An admin panel with a dedicated sidebar:

- **User Info** — registered users, credits used, subscriptions purchased, projects created, newest registrations, redeem codes, heaviest consumers
- **Credits** — credit usage over days/weeks/months and usage broken down by feature
- **Building** — see what users are building and open their projects
- **Token Tracker** — GPT Luna 6 token and cost tracking (internal pricing tool)
- **Premade Project Listing** — manage store listings and open/lock the store
- **Website availability** — switch the public site between live and maintenance mode (admins keep access)

## Tech stack

- **Frontend:** React 19 + TanStack Start (SSR), Tailwind CSS v4, shadcn components
- **Editor:** Monaco (the editor engine behind VS Code), lazy-loaded after hydration
- **Backend:** Lovable Cloud (auth, database, row-level security)
- **AI:** Direct OpenAI integration (GPT Luna 6 model) for the builder, mentor, and PM tools
- **Payments:** Razorpay subscriptions and one-time project orders
- **Email:** Transactional email via notify.getprojecthelper.com

## Key behaviors

- Users only ever see their own projects; admin views are role-checked server-side.
- Project creation enforces the plan's active-project limit at the database level.
- Credit holds reserve an estimate before a run; settlement charges only actual usage.
- The site can be put in maintenance mode without locking out admins or sign-in.

## Project scope and principles

## Product scope

Students can create and manage projects across domains such as software development, data science, research, business, cybersecurity, cloud, engineering, and custom projects. The product includes:

- A guided project lifecycle and project workspace
- Plans, requirements, tasks, research, build support, testing, documents, review, presentation, and showcase areas
- A project-aware AI mentor
- Documentation and portfolio-oriented project outputs
- Credits and subscription plans for AI usage
- An admin area for operational and availability controls

When adding a feature, keep it connected to a specific project and its lifecycle. Do not add placeholder interactions or make unsupported claims about generated results, citations, metrics, or progress.

## Tech stack

- React 19 with TanStack Start and TanStack Router
- TypeScript
- Tailwind CSS v4 and Radix-based UI primitives
- Drizzle ORM and Postgres-backed Lovable Cloud services
- OpenAI-powered server-side AI features
- Razorpay subscriptions and one-time project orders
- Bun for package management and scripts


## Razorpay setup

The linked Razorpay connection supplies credentials securely at runtime. Do not commit keys or add a credential-bearing `.env` file. Checkout verifies payment by reading Razorpay through the connection, not by trusting the browser or webhook body; the private signing key is not exposed to the app.

After publishing, add a webhook in Razorpay **Accounts & Settings → Webhooks → Add New Webhook**:

- URL: `https://www.getprojecthelper.com/api/public/razorpay-webhook`
- Events: `payment.captured`, `payment.authorized`, `order.paid`, `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`.
- Leave the webhook Secret field empty: the app independently verifies known orders/subscriptions through Razorpay before writing payment state.
- Configure separate webhooks in test and live modes. For preview testing use `https://project--340a8cfe-0ebb-47c8-8fe1-b3be45e9420d-dev.lovable.app/api/public/razorpay-webhook`.

Use the cards listed for **Subscriptions** on https://razorpay.com/docs/payments/payments/test-card-details/ to test a monthly plan. Standard Checkout can ask for human verification in automated browsers; complete that step manually. No balance or project is granted from a browser success callback alone.

Before going live, complete Razorpay KYC/site review, register the published domain, and enter the live key pair on the **existing connection**. Preview and published sites share this connection and will both take real payments after the switch. Live plans are created automatically on first use; configure the live webhook again and publish. Verify with a small real payment and refund it. Legacy subscriptions do not migrate; cancellation/refunds use the original receipt/provider support. Tax handling remains the seller's responsibility.
