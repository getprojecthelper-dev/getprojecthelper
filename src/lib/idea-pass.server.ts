import { getCookie, getRequestHeader, getRequestUrl, setCookie } from "@tanstack/react-start/server";

import {
  isLocalTurnstileTestHost,
  LOCAL_TURNSTILE_TEST_SECRET_KEY,
  turnstileHostname,
  verifyTurnstileToken,
} from "./turnstile.server";

/*
 * The homepage idea search stays open to signed-out visitors, so a visitor
 * proves they are human once and then carries a short-lived signed pass.
 * The pass is tied to the visitor's address so it cannot be handed around.
 */
export const IDEA_PASS_COOKIE = "gph_idea_pass";
export const IDEA_PASS_SECONDS = 30 * 60;

const encoder = new TextEncoder();

async function sign(secret: string, text: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`idea-search-pass:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createIdeaPass(secret: string, visitor: string, now = Date.now()) {
  const expires = now + IDEA_PASS_SECONDS * 1000;
  return `${expires}.${await sign(secret, `${expires}:${visitor}`)}`;
}

export async function isIdeaPassValid(
  secret: string,
  visitor: string,
  pass: string | undefined,
  now = Date.now(),
) {
  if (!pass || pass.length > 200) return false;
  const [expiresText, signature] = pass.split(".");
  const expires = Number(expiresText);
  if (!signature || !Number.isSafeInteger(expires) || expires <= now) return false;
  return signature === (await sign(secret, `${expires}:${visitor}`));
}

/** True when this visitor may run an idea search: a valid pass, or a fresh human check. */
export async function ideaSearchAccess(visitor: string, token: string | undefined) {
  try {
    const hostname = turnstileHostname(getRequestUrl().href);
    const local = isLocalTurnstileTestHost(hostname);
    const secret = local ? LOCAL_TURNSTILE_TEST_SECRET_KEY : process.env["TURNSTILE_SECRET_KEY"];
    if (!secret) return false;
    if (await isIdeaPassValid(secret, visitor, getCookie(IDEA_PASS_COOKIE))) return true;
    if (!token) return false;
    await verifyTurnstileToken(token, {
      secret,
      action: "search",
      hostname,
      ip: getRequestHeader("cf-connecting-ip") ?? null,
      allowLocalTestResponse: local,
    });
    setCookie(IDEA_PASS_COOKIE, await createIdeaPass(secret, visitor), {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      partitioned: true,
      maxAge: IDEA_PASS_SECONDS,
      path: "/",
    });
    return true;
  } catch {
    return false;
  }
}
