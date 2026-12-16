import { describe, expect, it } from 'vitest';
import { defaultLoginCodeEmail } from './index.js';

describe('defaultLoginCodeEmail', () => {
  it('puts the code in the body only, never in the subject', () => {
    const message = defaultLoginCodeEmail({ code: '123456', expiresInMinutes: 10 });
    expect(message.text).toContain('123456');
    expect(message.html).toContain('123456');
    expect(message.subject).not.toContain('123456');
    expect(message.text).toContain('10 minutes');
  });

  it('escapes the site name in the HTML body', () => {
    const message = defaultLoginCodeEmail({
      code: '000000',
      expiresInMinutes: 5,
      siteName: '<b>x</b> & "y"'
    });
    expect(message.html).not.toContain('<b>x</b>');
    expect(message.html).toContain('&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;');
  });
});
