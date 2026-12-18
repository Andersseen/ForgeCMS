/**
 * The sign-in screen's strings (spec 112). The admin has no general translation layer; this is a small,
 * typed catalogue for the sign-in page only (English and Spanish). English wording of the pre-existing
 * strings is unchanged.
 */
export type AdminAuthLocale = 'en' | 'es';

export interface AdminAuthMessages {
  title: string;
  subtitle: string;
  sessionExpired: string;
  email: string;
  password: string;
  showPassword: string;
  hidePassword: string;
  pleaseWait: string;
  signingIn: string;
  submit: string;
  noAccount: string;
  signUp: string;
  useCode: string;
  usePassword: string;
  codeEmailHint: string;
  sendCode: string;
  sendingCode: string;
  codeSentTo: (email: string) => string;
  codeLabel: string;
  codeHint: string;
  codeSentStatus: string;
  resend: string;
  resendIn: (seconds: number) => string;
  resendReady: string;
  differentEmail: string;
  signUpTitle: string;
  signUpSubtitle: string;
  name: string;
  createAccount: string;
  creatingAccount: string;
}

const en: AdminAuthMessages = {
  signUpTitle: 'Create an account',
  signUpSubtitle: 'New accounts start with read/edit access only.',
  name: 'Name',
  createAccount: 'Create account',
  creatingAccount: 'Creating account…',
  title: 'Sign in',
  subtitle: 'Enter your email and password to continue.',
  sessionExpired: 'Your session has expired — please sign in again.',
  email: 'Email',
  password: 'Password',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  pleaseWait: 'Please wait…',
  signingIn: 'Signing in…',
  submit: 'Sign in',
  noAccount: "Don't have an account?",
  signUp: 'Sign up',
  useCode: 'Sign in with a code',
  usePassword: 'Use password instead',
  codeEmailHint: "Enter your email and we'll send you a 6-digit code.",
  sendCode: 'Send code',
  sendingCode: 'Sending…',
  codeSentTo: (email) => `We sent a 6-digit code to ${email}. Check your inbox.`,
  codeLabel: 'Sign-in code',
  codeHint: '6 digits. You can paste it.',
  codeSentStatus: 'Code sent. Check your email.',
  resend: 'Resend code',
  resendIn: (seconds) => `Resend code in ${seconds}s`,
  resendReady: 'You can request a new code.',
  differentEmail: 'Use a different email'
};

const es: AdminAuthMessages = {
  signUpTitle: 'Crear una cuenta',
  signUpSubtitle: 'Las cuentas nuevas empiezan solo con permiso de lectura y edición.',
  name: 'Nombre',
  createAccount: 'Crear cuenta',
  creatingAccount: 'Creando cuenta…',
  title: 'Iniciar sesión',
  subtitle: 'Introduce tu correo y contraseña para continuar.',
  sessionExpired: 'Tu sesión ha caducado: inicia sesión de nuevo.',
  email: 'Correo electrónico',
  password: 'Contraseña',
  showPassword: 'Mostrar contraseña',
  hidePassword: 'Ocultar contraseña',
  pleaseWait: 'Espera un momento…',
  signingIn: 'Iniciando sesión…',
  submit: 'Iniciar sesión',
  noAccount: '¿No tienes cuenta?',
  signUp: 'Regístrate',
  useCode: 'Iniciar sesión con un código',
  usePassword: 'Usar contraseña',
  codeEmailHint: 'Introduce tu correo y te enviaremos un código de 6 dígitos.',
  sendCode: 'Enviar código',
  sendingCode: 'Enviando…',
  codeSentTo: (email) =>
    `Hemos enviado un código de 6 dígitos a ${email}. Revisa tu bandeja de entrada.`,
  codeLabel: 'Código de acceso',
  codeHint: '6 dígitos. Puedes pegarlo.',
  codeSentStatus: 'Código enviado. Revisa tu correo.',
  resend: 'Reenviar código',
  resendIn: (seconds) => `Reenviar código en ${seconds} s`,
  resendReady: 'Ya puedes pedir un código nuevo.',
  differentEmail: 'Usar otro correo'
};

export const ADMIN_AUTH_MESSAGES: Record<AdminAuthLocale, AdminAuthMessages> = { en, es };

/** `'es'`, `'es-ES'`, `'ES'` → Spanish; anything else (or nothing) → English. */
export function resolveAuthLocale(locale: string | undefined): AdminAuthLocale {
  return locale?.trim().toLowerCase().split(/[-_]/)[0] === 'es' ? 'es' : 'en';
}

/** The server's own curated English messages the sign-in page shows, by locale. */
const SERVER_MESSAGES_ES: Record<string, string> = {
  'Invalid or expired code': 'Código no válido o caducado',
  'Invalid email or password': 'Correo o contraseña incorrectos',
  'Invalid email address': 'Correo electrónico no válido',
  'Could not send the code': 'No se pudo enviar el código'
};

export function localizeAuthError(message: string, locale: AdminAuthLocale): string {
  return locale === 'es' ? (SERVER_MESSAGES_ES[message] ?? message) : message;
}

/** Keeps only digits, at most six — what a paste of "123 456" or "123-456" should become. */
export function sanitizeLoginCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}
