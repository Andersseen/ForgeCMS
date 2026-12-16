import type { H3Event } from 'h3';
import type { EmailMessage, EmailSender } from '@forge-cms/core';

/**
 * Sign-in codes for the e2e suite only (spec 112). The public demo never enables them: the code would sit
 * in a response a test can read. They are on only when `FORGE_E2E_LOGIN_CODE=1` is set on the dev server
 * (see `playwright.config.ts`) and never when a D1 database is bound.
 */
export function loginCodeE2eEnabled(env: { DB?: unknown } | undefined): boolean {
  if (env?.DB) return false;
  return typeof process !== 'undefined' && process.env['FORGE_E2E_LOGIN_CODE'] === '1';
}

const CAPTURE_KEY = Symbol.for('forge-cms.www.e2e-emails');
type Captured = { messages: EmailMessage[] };
const store = ((globalThis as Record<symbol, unknown>)[CAPTURE_KEY] ??= {
  messages: []
}) as Captured;

/** A fake `EmailSender` that keeps every message in memory so the e2e test can read the code. */
export const capturingEmailSender: EmailSender = {
  send(message) {
    store.messages.push(message);
    return Promise.resolve({ id: `e2e-${store.messages.length}` });
  }
};

export function lastCapturedEmail(to: string): EmailMessage | undefined {
  return [...store.messages].reverse().find((message) => message.to === to);
}

/** `waitUntil` of the host platform, when it has one (Cloudflare), so the send runs in the background. */
export function platformWaitUntil(
  event: H3Event
): ((promise: Promise<unknown>) => void) | undefined {
  const context = (event.context.cloudflare as { context?: { waitUntil?: unknown } } | undefined)
    ?.context;
  const waitUntil = context?.waitUntil;
  return typeof waitUntil === 'function'
    ? (promise) => (waitUntil as (p: Promise<unknown>) => void).call(context, promise)
    : undefined;
}
