import { describe, expect, it } from 'vitest';
import { ADMIN_AUTH_MESSAGES } from './auth-messages.js';

describe('sign-up catalogue', () => {
  it('has Spanish for every sign-up message and none is the English text', () => {
    const keys = [
      'signUpTitle',
      'signUpSubtitle',
      'name',
      'createAccount',
      'creatingAccount'
    ] as const;
    for (const key of keys) {
      expect(ADMIN_AUTH_MESSAGES.es[key]).not.toBe('');
      expect(ADMIN_AUTH_MESSAGES.es[key]).not.toBe(ADMIN_AUTH_MESSAGES.en[key]);
    }
  });
});

import { ADMIN_MESSAGES } from './admin-i18n.js';

describe('field validation messages', () => {
  it('English keeps the server message exactly', () => {
    const msg = 'Field "title" is required.';
    expect(ADMIN_MESSAGES.en.fieldError('required', msg)).toBe(msg);
  });

  it('Spanish writes its own text from the code, without the English field path', () => {
    const es = ADMIN_MESSAGES.es;
    expect(es.fieldError('required', 'Field "treatments.0.nombre" is required.')).toBe(
      'Este campo es obligatorio.'
    );
    // The row index in the path must not be mistaken for the limit.
    expect(es.fieldError('minLength', 'Field "steps.3.title" must be at least 5 characters.')).toBe(
      'Escribe al menos 5 caracteres.'
    );
    expect(es.fieldError('maxRows', 'Field "steps" must have at most 6 rows.')).toBe(
      'Puedes tener como máximo 6 filas.'
    );
    expect(es.fieldError('unheard_of', 'Whatever')).not.toMatch(/Whatever/);
  });
});
