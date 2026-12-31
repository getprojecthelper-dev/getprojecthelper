# Roadmap

- [x] Align Easy, Intermediate and Hard code guidance across generation, review, corrections and Mentor; verify selected-level and saved-code context with regression tests.

- [x] Fix repeated suggestions in homepage search and project setup; 11 regression tests pass and repeated live homepage searches return different projects.

- [x] Restore a homepage idea pick after email or Google sign-in and carry it into project setup; verified email-session and homepage-return paths in the browser.
- [x] Let a data project continue without a dataset when the live catalogue search returns no options; verified finalisation with no dataset using a mocked empty catalogue response.

- [x] Fix and verify the selected project-plan error disclosure and direct subscription-write exposure; 66 tests pass, direct account writes are denied, and protected server updates remain permitted.
- [x] Admins can no longer redeem credit codes they created; verified with a signed-in admin attempt.
- [x] Subscription price reductions wait for a different admin's approval; raises apply at once.
- [x] Completed projects and their contents are read-only until reopened within the active-project limit.
- [ ] Verify the completed-project lock with a non-admin account (no completed projects exist yet and the test account is an exempt admin).

- [x] Remove remote-font blocking from homepage first paint; verified the headline paints with both font styles pending, styles activate on completion, and the interactive preview remains usable.

- [x] Refresh login/sign-up branding and OTP guidance; keep human verification mandatory and retryable.
- [x] Rename all account emails to Get Project Helper and improve the OTP/reset drafts.

- [x] Identify the Razorpay backend request path, measure its outbound IPv4 from the backend, and assess IP-whitelist suitability without changing payment configuration.
- [x] Replace disconnected Paddle checkout with connected Razorpay orders and monthly subscriptions, including verified fulfillment and credit resets.
- [x] Verify signed-in Razorpay checkout opens at ₹399/month; document webhook setup and live-mode requirements.
- [ ] Complete a human test payment and verify activation/cancellation (requires the user’s Razorpay checkout verification step); publish and configure test/live webhooks in Razorpay.

- [x] Reuse the existing Turnstile widget and saved keys; gate auth and support handlers on action/hostname verification.
- [ ] Verify fresh-token acceptance and replay rejection against the existing widget (blocked: Cloudflare refuses automated-browser challenges; requires a real human check after publishing).

- [x] Persist actual generated project files and folders without overwriting saved edits.
- [x] Connect the complete Explorer, Monaco editor, file tabs, saving, and separate terminal.
- [x] Verify generation, file opening, editing, and restoration in a signed-in project.

- [x] Audit files, remove the obsolete dependency lockfile and disposable compilation cache, and preserve user data and required files.
- [x] Fix and verify previous-page navigation with a safe direct-entry fallback.

- [x] Add admin-controlled Public / Private (maintenance) availability and verify access rules.

- [x] Remove the “Why are Indian prices lower?” question from the pricing page and its source code.
- [x] Rebuild the homepage in the approved editorial product direction.
- [x] Fix login, signup, password recovery, sign-out, and profile management.
- [x] Add and persist separate Easy, Intermediate, and Advanced code-generation levels.
- [x] Verify builds, account flows, project generation settings, and desktop/mobile presentation.
- [x] Refresh project overview cards, remove deadline and health factors, and add conditional continue-building, problem/solution, and dataset content.
- [x] Turn Welcome into the compact workspace and remove the signed-in sidebar.
- [x] Add six one-time project products, localized checkout, ownership, and purchase fulfillment.
- [x] Add public Terms, Refund, and Privacy pages for Sizcon Studios.
- [x] Let administrators set each purchasable project's regular price and discount.
- [x] Refresh login and sign-up with the selected pine-and-coral interactive canvas, preserving account actions.

- [x] Scaffold and brand all six authentication email templates with managed delivery.
- [x] Activate the branded sender domain for authentication email delivery.
- [x] Require a valid signup email OTP before creating a browser session; add the code email, verification/resend UI, and regression tests.
- [ ] Verify signup OTP delivery and acceptance with a real inbox after publishing (requires a user-controlled email recipient).
- [x] Fix Gmail test-email bounces by aligning the visible sender with the verified mail domain and publishing the correction.
- [x] Sent a fresh corrected-sender test to shantanududhankar670@gmail.com at 17:30 UTC on December 11; accepted with no subsequent bounce, unlike the earlier tests. Inbox placement is not recorded by delivery events.

- [x] Remove one-time plan access and credits when Razorpay confirms a full refund or lost dispute.
- [ ] Confirm refund notifications reach the app with a real refunded test payment (needs the refund and dispute events switched on in the Razorpay webhook settings).
- [x] Fix the remaining security issues: project items tied to their owner, private content hidden from direct admin reads, fixed sign-up dates, server-only AI usage records, homepage-only listings for visitors.

- [x] Apply the supplied SEO metadata, non-www URLs, homepage-only WebSite data and owl icons; verified nine sitemap pages plus nine additional public pages, Google verification, all icon responses and 127 passing regression tests.
