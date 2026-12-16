import type { EmailMessage, EmailSender } from '@forge-cms/core';

/**
 * A fake sender for tests and local development. It keeps every message in memory so a test can read the
 * code the way a person reads their inbox. NEVER use it in production: the code would be readable.
 */
export class FakeEmailSender implements EmailSender {
  readonly messages: EmailMessage[] = [];

  send(message: EmailMessage): Promise<{ id: string }> {
    this.messages.push(message);
    return Promise.resolve({ id: `fake-${this.messages.length}` });
  }

  /** The six-digit code in the last message sent to `to`. */
  lastCode(to: string): string | undefined {
    const message = [...this.messages].reverse().find((m) => m.to === to);
    return message ? /\b(\d{6})\b/.exec(message.text)?.[1] : undefined;
  }
}

/**
 * A real sender over `fetch` — here Resend's REST API, but any provider works the same way: implement
 * `send`, return the provider's message id, and throw when delivery was refused. Forge catches the throw and
 * logs only its class name (never the address or the code), so do not log `message` here either.
 */
export class ResendEmailSender implements EmailSender {
  constructor(private readonly options: { apiKey: string; from: string; fetch?: typeof fetch }) {}

  async send(message: EmailMessage): Promise<{ id: string }> {
    const response = await (this.options.fetch ?? fetch)('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        from: this.options.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html !== undefined && { html: message.html })
      })
    });
    if (!response.ok) throw new Error(`Email provider answered ${response.status}`);
    const body = (await response.json()) as { id?: string };
    return { id: body.id ?? 'unknown' };
  }
}
