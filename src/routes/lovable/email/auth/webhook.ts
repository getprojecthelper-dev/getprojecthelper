import * as React from "react";
import { createAuthEmailHandler } from "@lovable.dev/email-js";
import { createFileRoute } from "@tanstack/react-router";
import { SignupEmail } from "@/lib/email-templates/signup";
import { InviteEmail } from "@/lib/email-templates/invite";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { RecoveryEmail } from "@/lib/email-templates/recovery";
import { EmailChangeEmail } from "@/lib/email-templates/email-change";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";

// Configuration
const SITE_NAME = "Get Project Helper";
const SENDER_DOMAIN = "notify.getprojecthelper.com";
const ROOT_DOMAIN = "getprojecthelper.com";
// Match the verified sender so SPF/DKIM align with the visible From address.
const FROM_DOMAIN = SENDER_DOMAIN;
const SITE_URL = `https://${ROOT_DOMAIN}`;

// The SDK handler owns verification, dispatch, and retry semantics; this file
// owns only the email decisions: subjects, templates, and per-type props.
export const Route = createFileRoute("/lovable/email/auth/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const handler = createAuthEmailHandler({
          apiKey: process.env["LOVABLE_API_KEY"]!,
          from: { name: SITE_NAME, address: `noreply@${FROM_DOMAIN}` },
          senderDomain: SENDER_DOMAIN,
          sendUrl: process.env["LOVABLE_SEND_URL"],
          emails: {
            signup: {
              subject: "Get Project Helper — Your verification code",
              render: (data) =>
                React.createElement(SignupEmail, {
                  siteName: SITE_NAME,
                  siteUrl: SITE_URL,
                  recipient: data.email,
                  token: data.token ?? "",
                }),
            },
            invite: {
              subject: "Get Project Helper — You’re invited",
              render: (data) =>
                React.createElement(InviteEmail, {
                  siteName: SITE_NAME,
                  siteUrl: SITE_URL,
                  confirmationUrl: data.url,
                }),
            },
            magiclink: {
              subject: "Get Project Helper — Your sign-in link",
              render: (data) =>
                React.createElement(MagicLinkEmail, {
                  siteName: SITE_NAME,
                  confirmationUrl: data.url,
                }),
            },
            recovery: {
              subject: "Get Project Helper — Reset your password",
              render: (data) =>
                React.createElement(RecoveryEmail, {
                  siteName: SITE_NAME,
                  confirmationUrl: data.url,
                }),
            },
            email_change: {
              subject: "Get Project Helper — Confirm your new email",
              render: (data) =>
                React.createElement(EmailChangeEmail, {
                  siteName: SITE_NAME,
                  oldEmail: data.old_email ?? "",
                  email: data.email,
                  newEmail: data.new_email ?? "",
                  confirmationUrl: data.url,
                }),
            },
            reauthentication: {
              subject: "Get Project Helper — Your verification code",
              render: (data) =>
                React.createElement(ReauthenticationEmail, { token: data.token ?? "" }),
            },
          },
        });
        try {
          const response = await handler(request);
          // SDK handles signature validation. Log only accepted or provider/server error responses, not payloads.
          if (response.status !== 401 && response.status !== 403) {
            try {
              const { recordHealthEmailLog } = await import("@/lib/website-health-email.server");
              await recordHealthEmailLog("webhook", "auth_email", response.ok ? "accepted" : "rejected",
                "Auth email handler returned HTTP " + response.status + (response.ok ? "; inbox delivery is unverified." : "; inspect provider logs."));
            } catch { /* keep the original response */ }
          }
          return response;
        } catch (error) {
          try {
            const { recordHealthEmailLog } = await import("@/lib/website-health-email.server");
            await recordHealthEmailLog("webhook", "auth_email", "rejected", "Auth email handler threw an error; inspect provider logs.");
          } catch { /* keep the original error */ }
          throw error;
        }
      },
    },
  },
});
