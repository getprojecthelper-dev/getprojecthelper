import { getRequest } from "@tanstack/react-start/server";

/** Credits settled while handling each request. One action is one request, even with several AI calls. */
const settled = new WeakMap<Request, number>();

function currentRequest() {
  try {
    return getRequest();
  } catch {
    return undefined; // outside a request
  }
}

export function addToRunCharge(credits: number) {
  const request = currentRequest();
  if (request) settled.set(request, (settled.get(request) ?? 0) + credits);
}

export function runCharge(): number | undefined {
  const request = currentRequest();
  return request && settled.get(request);
}
