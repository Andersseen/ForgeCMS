import { UsersCollectionAuthAdapter, defineUsersCollection } from '@forge-cms/auth';
import type { EmailSender } from '@forge-cms/core';
import { D1DatabaseAdapter } from '@forge-cms/cloudflare';
import type { D1Database } from '@forge-cms/cloudflare';
import {
  DatabaseAuthThrottle,
  ForgeCmsRuntime,
  handleLogin,
  handleLoginCodeRequest,
  handleLoginCodeVerify
} from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';
import { FakeEmailSender, ResendEmailSender } from './email.js';

export interface Env {
  DB: D1Database;
  /** At least 32 bytes: `wrangler secret put AUTH_SECRET`. */
  AUTH_SECRET: string;
  /** `wrangler secret put RESEND_API_KEY` — leave unset to use the in-memory fake (development only). */
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

/** The fake is only ever chosen when no real provider is configured. */
const fakeSender = new FakeEmailSender();

function emailSenderFor(env: Env): EmailSender {
  if (env.RESEND_API_KEY && env.MAIL_FROM) {
    return new ResendEmailSender({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM });
  }
  return fakeSender;
}

async function createRuntime(env: Env) {
  const database = new D1DatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter({
    loginCode: { enabled: true, emailSender: emailSenderFor(env), siteName: 'My site' }
  }).init({ ...env, userDatabase: database });

  const runtime = new ForgeCmsRuntime({
    collections: [defineUsersCollection()],
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env
  });
  runtime.init();
  await runtime.syncSchema(); // users, _forge_login_codes, …

  // Counters live in the same D1 database (a Pages-compatible limiter; Workers could use bindings instead).
  const limiter = new DatabaseAuthThrottle({ database });
  await limiter.syncSchema();
  return { runtime, limiter };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'POST') return new Response('Not found', { status: 404 });

    const { runtime, limiter } = await createRuntime(env);
    // Cloudflare sets this header; never trust a client address header on another platform.
    const throttle = limiter.forClient(request.headers.get('cf-connecting-ip') ?? 'unknown');
    const context = { request, env };

    switch (url.pathname) {
      case '/api/auth/login':
        return handleLogin(context, { runtime, throttle });
      case '/api/auth/login-code/request':
        // `waitUntil`: the email is sent after the response, so an address with an account and one
        // without answer in the same time.
        return handleLoginCodeRequest(context, {
          runtime,
          throttle,
          waitUntil: (promise) => ctx.waitUntil(promise)
        });
      case '/api/auth/login-code/verify':
        return handleLoginCodeVerify(context, { runtime, throttle });
      default:
        return new Response('Not found', { status: 404 });
    }
  }
};
