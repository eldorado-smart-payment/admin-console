/**
 * Cookies that hold a staff session.
 *
 * The two token cookies are HttpOnly: only the console's server can read them, so a script running
 * in the page can't steal them. `SIGNED_IN_COOKIE` holds no secret; it lets the page know that a
 * session exists, and it is set and cleared together with the tokens.
 *
 * In production the names start with `__Host-`, which makes browsers refuse the cookie unless it is
 * Secure, has no Domain and covers the whole site. So production must be served over HTTPS.
 */
const PREFIX = process.env.NODE_ENV === "production" ? "__Host-" : "";

export const ACCESS_COOKIE = `${PREFIX}staff_access`;
export const REFRESH_COOKIE = `${PREFIX}staff_refresh`;
export const SIGNED_IN_COOKIE = "signed_in";
