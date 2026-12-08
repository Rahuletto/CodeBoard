import { createAuthClient } from 'better-auth/react';

// Origin-neutral: better-auth defaults to the current origin in the browser.
export const authClient = createAuthClient();

export type AuthClient = typeof authClient;
