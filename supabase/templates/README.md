# Authentication email design

The branded HTML templates use the authentication provider's existing `{{ .Token }}` variable. They do not generate, store, log or send codes independently.

- Confirm signup: **Verify your email | GetProjectHelper** - `supabase/templates/confirmation.html`
- Reauthentication: **Confirm your identity | GetProjectHelper** - `supabase/templates/reauthentication.html`

## Hosted Lovable / Supabase

Open the authentication email templates in the project's cloud dashboard. Select **Confirm signup** and **Reauthentication** respectively, copy each corresponding HTML file into the template body, and set its subject as shown above. Keep the token placeholder unchanged. Save and use the provider's test-email preview to confirm the display and actual code flow in a dedicated test inbox. The local configuration does not automatically update the hosted dashboard.

## Local Supabase

Both templates state that the code expires 10 minutes after it was sent. Set the hosted project's Email OTP Expiration to 600 seconds when applying the templates so the message matches the enforced expiry.

The local `supabase/config.toml` references both templates and sets `auth.email.otp_expiry` to 600 seconds. Restart the local Supabase stack to apply the setting.

The formatting uses inline styles, table layouts, a responsive maximum width, and no image assets or tracking pixel.
