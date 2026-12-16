/**
 * The email transport contract (spec 112). Forge never bundles a provider: the host passes an
 * implementation of {@link EmailSender} (Cloudflare Email, Resend, SES, SMTP, a fake in tests…).
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSender {
  /** Resolves with the provider's message id. A rejection is treated as a delivery failure. */
  send(message: EmailMessage): Promise<{ id: string }>;
}

export interface LoginCodeEmailInput {
  /** The six-digit code. Appears only in the message body, never in a link or the subject. */
  code: string;
  expiresInMinutes: number;
  siteName?: string;
}

/** Builds the sign-in code email (everything but `to`). Override it to localise or brand the message. */
export type LoginCodeEmailTemplate = (input: LoginCodeEmailInput) => Omit<EmailMessage, 'to'>;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** The default template (English): plain text plus a minimal HTML body. No code in the subject. */
export const defaultLoginCodeEmail: LoginCodeEmailTemplate = ({
  code,
  expiresInMinutes,
  siteName
}) => {
  const site = siteName?.trim() || 'the site';
  const subject = siteName?.trim()
    ? `Your sign-in code for ${siteName.trim()}`
    : 'Your sign-in code';
  const text = [
    `Your sign-in code for ${site} is:`,
    '',
    code,
    '',
    `It expires in ${expiresInMinutes} minutes and can be used once.`,
    "If you didn't ask to sign in, you can ignore this message."
  ].join('\n');
  const html =
    `<p>Your sign-in code for ${escapeHtml(site)} is:</p>` +
    `<p style="font-size:28px;font-weight:600;letter-spacing:4px;font-family:monospace">${escapeHtml(code)}</p>` +
    `<p>It expires in ${expiresInMinutes} minutes and can be used once.</p>` +
    `<p>If you didn't ask to sign in, you can ignore this message.</p>`;
  return { subject, text, html };
};
