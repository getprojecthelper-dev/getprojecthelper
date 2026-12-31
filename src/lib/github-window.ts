/**
 * Lets the build page stay open while the student signs in on GitHub in a small window.
 * GitHub cuts the link between the two windows, so they talk over a channel that only
 * pages of this site can hear.
 */

export interface GithubReturn {
  state: string;
  /** Missing when the student didn't approve access. */
  code?: string | undefined;
}

const CHANNEL = "github-sign-in";

/** Must run directly in the click, or browsers block it. Null when blocked. */
export function openGithubWindow(): Window | null {
  const left = window.screenX + Math.max(0, (window.outerWidth - 640) / 2);
  const top = window.screenY + Math.max(0, (window.outerHeight - 760) / 2);
  const opened = window.open("", CHANNEL, `popup,width=640,height=760,left=${left},top=${top}`);
  if (opened) {
    try {
      opened.document.title = "GitHub";
      opened.document.body.textContent = "Opening GitHub…";
    } catch {
      // A window left over from an earlier try can still be showing GitHub.
    }
  }
  return opened;
}

/** Waits for the sign-in this page started. Returns a function that stops waiting. */
export function waitForGithub(state: string, onReturn: (result: GithubReturn) => void) {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<{ result?: GithubReturn }>) => {
    if (data.result?.state !== state) return;
    channel.postMessage({ received: state });
    // Closing at once could drop the reply.
    channel.onmessage = null;
    setTimeout(() => channel.close(), 1000);
    onReturn(data.result);
  };
  return () => channel.close();
}

/** Called in the small window. False when no page is waiting for this sign-in. */
export function returnToProject(result: GithubReturn, timeout = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = new BroadcastChannel(CHANNEL);
    const finish = (received: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(received);
    };
    const timer = setTimeout(() => finish(false), timeout);
    channel.onmessage = ({ data }: MessageEvent<{ received?: string }>) => {
      if (data.received === result.state) finish(true);
    };
    channel.postMessage({ result });
  });
}
