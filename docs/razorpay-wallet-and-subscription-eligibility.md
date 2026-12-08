# Razorpay wallet and subscription eligibility

## What the integration uses

- Monthly auto-renewing plans use Razorpay's Subscriptions API and its Standard Checkout flow.
- Existing premade project purchases use the Orders API.
- New manual-renewal plan access creates a one-time Razorpay Order and grants a one-month plan period only after server verification.
- Standard Checkout does not set a card-only `method` or method `config`; the application does not render separate Apple Pay or Google Pay buttons. Razorpay Checkout decides which methods to show for the actual order, merchant account, customer and device.

## Wallet and recurring payment limits

- Apple Pay is not a documented Razorpay Subscriptions mandate method for this integration. It may appear automatically for eligible Standard Checkout sessions once Razorpay has enabled it for the merchant and verified the website domain. It is intended for eligible one-time Orders payments here.
- Razorpay documents Google Pay in Standard Checkout under UPI. UPI and UPI AutoPay are India payment methods and do not support international-currency payments. Do not promise Google Pay in a USD subscription flow. If Razorpay enables an international Google Pay flow for this account/country/device, its Standard Checkout will surface it where supported.
- INR subscriptions remain on Razorpay Subscriptions; Razorpay can offer UPI AutoPay to eligible users when enabled on the merchant account. Payment method selection is managed by Razorpay Checkout and mandate authorization, not a custom app button.
- International recurring card support and available billing currencies depend on the merchant's Razorpay activation. Settlement for Indian merchants is in INR.

## Merchant setup that code cannot complete

1. Enable international payments and international recurring card acceptance for the Razorpay account, and confirm the exact currencies and business category are approved.
2. Request Apple Pay activation in Razorpay and complete domain verification for the production HTTPS domain. Serve Razorpay's exact association file from `/.well-known/apple-developer-merchantid-domain-association` without redirects.
3. Enable UPI AutoPay for the account if it is not already enabled. Razorpay controls eligible banks, apps, mandate limits and customer/device availability.
4. Configure a webhook for this deployed endpoint and place the corresponding environment-specific secret in server environment variable `RAZORPAY_WEBHOOK_SECRET`. Never use the API secret as the webhook secret. Configure relevant `payment.captured`, `order.paid`, and `subscription.*` events.
5. Keep `RAZORPAY_CONNECTION_KEY_ID`, `RAZORPAY_CONNECTION_KEY`, `LOVABLE_API_KEY`, and `RAZORPAY_WEBHOOK_SECRET` server-only. Do not place them in client-side environment variables.

## Server verification

Checkout callbacks are verified with Razorpay's HMAC-SHA256 signature using the server-side API key secret and the provider ID stored in the database. The application then checks the payment against Razorpay's authenticated Orders/Subscriptions APIs before entitlement or credits change. Webhook requests are HMAC-verified against the raw request body before JSON parsing; duplicate deliveries are safe because fulfillment and subscription credit resets are idempotent.

If a wallet does not appear after the account setup, test the live HTTPS site on a supported device/browser with an eligible wallet and card. Razorpay Checkout intentionally owns this eligibility decision; the app must not show a wallet button in advance when Razorpay cannot process that method for the current transaction.
