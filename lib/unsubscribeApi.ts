/**
 * Public unsubscribe endpoints (email broadcast contract §5). Customers open
 * these from their inbox, so there is no login: the token is the credential,
 * and no Authorization header is ever sent.
 */
export const UNSUBSCRIBE_URL = `${process.env.NEXT_PUBLIC_API_BASE}/misc/email/unsubscribe/`;

export type Subscription = { email: string; subscribed: boolean; unsubscribed_at: string | null };

export class UnsubscribeError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "UnsubscribeError";
  }
}

const INVALID = "This unsubscribe link isn't valid. Use the link in the latest email we sent you.";

async function call(method: "GET" | "POST" | "DELETE", token: string): Promise<Subscription> {
  let res: Response;
  try {
    res = await fetch(
      method === "GET" ? `${UNSUBSCRIBE_URL}?token=${encodeURIComponent(token)}` : UNSUBSCRIBE_URL,
      {
        method,
        headers: method === "GET" ? undefined : { "Content-Type": "application/json" },
        // The token goes in unchanged, exactly as it came in the link.
        body: method === "GET" ? undefined : JSON.stringify({ token }),
      },
    );
  } catch {
    throw new UnsubscribeError("We couldn't reach our servers. Check your connection and try again.", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new UnsubscribeError(body?.message || (res.status === 404 ? INVALID : "Something went wrong. Please try again."), res.status);
  }
  return body.data as Subscription;
}

export const getSubscription = (token: string) => call("GET", token);
export const unsubscribe = (token: string) => call("POST", token);
export const resubscribe = (token: string) => call("DELETE", token);
