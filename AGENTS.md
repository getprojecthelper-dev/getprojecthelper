<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Scope authentication-specific pine/coral tokens to `.auth-stage` in `src/styles.css` so account-page styling cannot alter the shared workspace theme.
- Persist website availability in a singleton public-readable setting with admin-only RLS writes and an authenticated, role-checked server function; the shared maintenance gate polls it and preserves login/recovery and admin access. This replaces hardcoded maintenance without treating the presentation gate as data authorization.
- Workspace Back uses router-tracked browser history and falls back to Welcome on direct entry; disable it at the history root on Welcome to avoid no-op clicks and navigation outside the app.
- Use Bun and `bun.lock` as the sole dependency lockfile; a stale npm lockfile can install a different, incomplete dependency graph.
- Subscription plans live in `src/lib/plans.ts`; each paid plan bill resets the credit balance via the `reset_plan_credits` DB function, and a DB trigger enforces active-project limits so every creation path is covered.
- Project workspace entries persist separately from teaching steps; generation merges complete files atomically without replacing user edits, and file saves use owner checks plus revision matching to prevent lost changes.
- Load bundled Monaco only after hydration through the lazy editor module so server rendering never imports browser-only editor code or depends on a CDN.
- Resolve implementation file buttons with the same path normalization as workspace collection; unnamed and terminal blocks stay inline because they have no saved file, and each click is a new editor request so repeated opens work.
- Buy-project listings live in `premade_listings` (admin-written via role-checked server functions, live rows publicly readable); each listing owns its own one-time checkout price so admins can add projects without code changes.
- Razorpay checkout uses server-stored INR prices and provider-confirmed payments; atomic fulfillment and paid-cycle credit resets prevent duplicate workspaces or allowances. Legacy payment columns are retained as deprecated accounting records, never reused for new checkout.
- AI JSON calls settle credits only after the reply parses; unreadable or cut-off replies release the hold so users are never charged for nothing.

- Turnstile is redeemed inside each auth/support handler with exact action and request-host checks and a timeout; reset each widget after attempts so tokens cannot be replayed. Keep both keys in platform secrets and return only the public site key.

- Auth emails use the managed SDK handler with all six action types and shared email-safe styles; keep verification and delivery inside the SDK to preserve managed retry semantics.
- The admin console lives at /getuseradmin (no /admin redirect, by owner request); admin plan removal cancels at Razorpay immediately before marking rows canceled so billing and sync can't revive it.

- All Razorpay checkout paths use the shared contact options with only the current account email, an explicitly blank editable phone, and card saving disabled; browser-remembered provider details are not app account data.
- AuthProvider redirects signed-in visitors only from /auth, or from / when a homepage idea pick is pending after sign-in; password recovery takes precedence so homepage browsing and recovery both remain available.
- Keep remote font styles out of CSS imports and load them as nonblocking head links, activating only after download; first paint must use the existing system fallbacks without waiting for Google Fonts.
- Subscription writes are server-only; retain owner/admin read policies and route cancellation/removal through authenticated, authorized server handlers to prevent fabricated paid access.
- Shared PM insert failures return a generic retry message, never destination names or raw database errors, to keep storage internals private.
- Subscription price reductions go through `subscription_plan_price_requests` and apply only via the service-role approval function, which rejects the requester as approver; raises upsert directly. Keeps a single admin from cutting a price and buying at it.
- Completed projects are read-only in the database (project row and every `project_id` child table, admin-owned projects exempt), and `holdCredits` refuses AI work on them before reserving credits so nobody is charged for a save that will be rejected.
- One-time plan refunds and lost disputes are confirmed by a fresh Razorpay read, then revoked atomically by `revoke_razorpay_plan_order` (plan ended, purchase's credits removed); refunded orders never fulfil again, so returned money cannot fund AI work.
- Every `project_id` child table with a `user_id` has the `enforce_project_child_owner` trigger, and admin dashboards read other users' project content and balances only through role-checked server functions (no admin RLS read on those tables); add both to any new child table so items cannot be misfiled or read directly.
- `ai_usage_events` is written only by server code with the service role; clients have read access to their own rows only, so usage and cost reports cannot be forged.
- GitHub publishing signs in once per publish and revokes that token in a `finally`; never store GitHub tokens. The callback route renames GitHub's `code`/`error_description` before the app loads because the Supabase client would read them as its own sign-in. `project_github_repos` is server-written and stays writable for completed projects, since it is a link rather than project content. The student's file and repository choices stay in the tab's session storage and the signed state carries their digest, so a push never sends anything they did not confirm. The build page's pop-up instead keeps its choices in memory and receives the sign-in over a same-origin channel matched by state; `pushed_files` holds only fingerprints, so it can list changes without storing or re-reading GitHub content.
- Roadmaps list the project's requirements first and plan any number of steps to cover them; `buildRoadmap` adds a step for a requirement the AI left out, so a plan is never silently incomplete. Project management keeps its fixed deliverables.
- `updateSteps` re-plans only unbuilt steps: built ones, the overview and the folder step are kept, new steps are inserted before old pending ones are removed, so a failure never leaves a project without a plan.
- Material Symbols are requested by name from `ICON_NAMES` in `src/lib/icon-font.ts` (the full font is 1.4 MB); `MaterialIcon` only accepts those names, so a missing icon is a type error. The mentor chat loads on demand from `MentorDock` because it carries highlighting, maths and diagram code.
- `isPrivateFile` in `src/lib/private-files.ts` is the one rule for files that may hold real keys: they are never pushed to GitHub, and `savedCodeContext` gives the AI only their setting names, never their values.
- One rule decides the active plan: `planInUse` in `src/lib/payment-rules.ts` and `current_plan()` in the database must match, and the server records the payment mode in `payment_mode` so the project limit ignores plans from the other mode. Allowances live in `projectLimit` in `plans.ts` and `plan_project_limit()`; a test compares them.
- Listings, purchases and plans take their payment mode from the server's keys, never from the browser, so a link to a test listing cannot open in live mode.
- Every file save goes through `saveFileContent` with the revision it was based on. Code editor remembers the version each unsaved edit started from and asks which to keep when a newer one exists.
- `src/lib/fix-history.ts` is the only reader of `fix_notes`: Build shows fixes and the workspace applies them from it, original parts stay unchanged, and a fix that can't be placed exactly is reported instead of guessed.
- `settleCredits` adds to a per-request total that `reportRunCharge` returns with the reply, so the meter shows one action's full charge; AI Mentor sends its own as a `data-credits` part.
- Maintenance is also enforced by the `t_maintenance_read_only` trigger on `projects` and its child tables; add it to new ones, as the screen alone stops nothing.
- The store's carousel shows available listings marked "Show on homepage", or the newest when none are; search and category live in the address, and a listing without a picture gets its category's drawing from `store-art.tsx`.
