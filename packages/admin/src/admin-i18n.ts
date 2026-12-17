import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import {
  ADMIN_AUTH_MESSAGES,
  resolveAuthLocale,
  type AdminAuthLocale,
  type AdminAuthMessages
} from './auth-messages.js';

/**
 * The admin's one message catalogue (spec 113). It extends the sign-in catalogue (spec 112) so password
 * and code sign-in share this mechanism rather than a second one. Messages are plain strings or typed
 * functions: a value is only ever interpolated by a function, and Angular escapes it when rendered, so
 * a message can never inject markup. Host-defined collection and field labels are not part of it.
 */
export interface AdminMessages extends AdminAuthMessages {
  // Layout and navigation
  skipToMain: string;
  openNavigation: string;
  navLabel: string;
  navContent: string;
  navCollections: string;
  navUsersAccess: string;
  navUsers: string;
  toggleSidebar: string;
  breadcrumbLabel: string;
  breadcrumbAdmin: string;
  breadcrumbDashboard: string;
  breadcrumbMedia: string;
  breadcrumbApiKeys: string;
  breadcrumbSettings: string;
  defaultUserName: string;
  logOut: string;
  logIn: string;
  exit: string;
  switchToLight: string;
  switchToDark: string;
  // Array and blocks fields
  required: string;
  remove: string;
  addRow: string;
  addBlock: string;
  moveUp: string;
  moveDown: string;
  noRows: string;
  noBlocks: string;
  /** Short visible index of a row, e.g. `#2`. */
  rowNumber: (position: number) => string;
  /** "Steps row 2 of 3". */
  rowLabel: (field: string, position: number, total: number) => string;
  /** "Hero block 1 of 2". */
  blockRowLabel: (block: string, position: number, total: number) => string;
  /** Screen-reader name of a row's Remove button. */
  removeNamed: (rowLabel: string) => string;
  moveUpNamed: (rowLabel: string) => string;
  moveDownNamed: (rowLabel: string) => string;
  /** Screen-reader suffix completing "Add row" / "Add block": "to Steps". */
  addToSuffix: (field: string) => string;
  blockTypeTo: (field: string) => string;
  maxReached: (max: number, block: boolean) => string;
  minRequired: (min: number, block: boolean) => string;
  unknownBlock: (type: string) => string;
  /** Shared screens (collections home, workspace, states, confirm dialog). */
  retry: string;
  contentTitle: string;
  contentSubtitle: string;
  couldntLoadCollections: string;
  noCollections: string;
  noCollectionsMessage: string;
  documentCount: (count: number) => string;
  couldntLoadCollection: string;
  couldntLoadDocuments: string;
  searchPlaceholder: string;
  searchNamed: (collection: string) => string;
  filterByStatus: string;
  deleteDocumentTitle: string;
  confirmCannotUndo: string;
  confirmDelete: string;
  confirmCancel: string;
  confirmDeleting: string;
  /** Polite live-region announcement after a move. */
  movedAnnouncement: (rowLabel: string, position: number, total: number) => string;
}

const en: AdminMessages = {
  ...ADMIN_AUTH_MESSAGES.en,
  skipToMain: 'Skip to main content',
  openNavigation: 'Open navigation',
  navLabel: 'Admin',
  navContent: 'Content',
  navCollections: 'Collections',
  navUsersAccess: 'Users & Access',
  navUsers: 'Users',
  toggleSidebar: 'Toggle sidebar',
  breadcrumbLabel: 'Breadcrumb',
  breadcrumbAdmin: 'Admin',
  breadcrumbDashboard: 'Dashboard',
  breadcrumbMedia: 'Media Library',
  breadcrumbApiKeys: 'API Keys',
  breadcrumbSettings: 'Settings',
  defaultUserName: 'Admin User',
  logOut: 'Log out',
  logIn: 'Log in',
  exit: 'Exit',
  switchToLight: 'Switch to light mode',
  switchToDark: 'Switch to dark mode',
  required: '(required)',
  remove: 'Remove',
  addRow: 'Add row',
  addBlock: 'Add block',
  moveUp: 'Move up',
  moveDown: 'Move down',
  noRows: 'No rows yet.',
  noBlocks: 'No blocks yet.',
  rowNumber: (position) => `#${position}`,
  rowLabel: (field, position, total) => `${field} row ${position} of ${total}`,
  blockRowLabel: (block, position, total) => `${block} block ${position} of ${total}`,
  removeNamed: (rowLabel) => `Remove ${rowLabel}`,
  moveUpNamed: (rowLabel) => `Move ${rowLabel} up`,
  moveDownNamed: (rowLabel) => `Move ${rowLabel} down`,
  addToSuffix: (field) => `to ${field}`,
  blockTypeTo: (field) => `Block type to add to ${field}`,
  maxReached: (max, block) =>
    `Maximum of ${max} ${block ? (max === 1 ? 'block' : 'blocks') : max === 1 ? 'row' : 'rows'} reached.`,
  minRequired: (min, block) =>
    `At least ${min} ${block ? (min === 1 ? 'block' : 'blocks') : min === 1 ? 'row' : 'rows'} required.`,
  unknownBlock: (type) =>
    `Unknown block type “${type}”. It is not part of this collection's schema, so it can't be edited here — its stored content is kept as it is unless you remove it.`,
  retry: 'Retry',
  contentTitle: 'Content',
  contentSubtitle: 'Collections available to manage.',
  couldntLoadCollections: "Couldn't load collections",
  noCollections: 'No collections',
  noCollectionsMessage: 'No collections are configured for this admin.',
  documentCount: (count) => (count === 1 ? 'document' : 'documents'),
  couldntLoadCollection: "Couldn't load this collection",
  couldntLoadDocuments: "Couldn't load documents",
  searchPlaceholder: 'Search…',
  searchNamed: (collection) => `Search ${collection}`,
  filterByStatus: 'Filter by status',
  deleteDocumentTitle: 'Delete this document?',
  confirmCannotUndo: 'This action cannot be undone.',
  confirmDelete: 'Delete',
  confirmCancel: 'Cancel',
  confirmDeleting: 'Deleting…',
  movedAnnouncement: (rowLabel, position, total) =>
    `${rowLabel} moved to position ${position} of ${total}.`
};

const es: AdminMessages = {
  ...ADMIN_AUTH_MESSAGES.es,
  skipToMain: 'Saltar al contenido principal',
  openNavigation: 'Abrir navegación',
  navLabel: 'Administración',
  navContent: 'Contenido',
  navCollections: 'Colecciones',
  navUsersAccess: 'Usuarios y acceso',
  navUsers: 'Usuarios',
  toggleSidebar: 'Mostrar u ocultar la barra lateral',
  breadcrumbLabel: 'Ruta de navegación',
  breadcrumbAdmin: 'Administración',
  breadcrumbDashboard: 'Panel',
  breadcrumbMedia: 'Biblioteca de medios',
  breadcrumbApiKeys: 'Claves de API',
  breadcrumbSettings: 'Ajustes',
  defaultUserName: 'Usuario administrador',
  logOut: 'Cerrar sesión',
  logIn: 'Iniciar sesión',
  exit: 'Salir',
  switchToLight: 'Cambiar a modo claro',
  switchToDark: 'Cambiar a modo oscuro',
  required: '(obligatorio)',
  remove: 'Quitar',
  addRow: 'Añadir fila',
  addBlock: 'Añadir bloque',
  moveUp: 'Subir',
  moveDown: 'Bajar',
  noRows: 'Aún no hay filas.',
  noBlocks: 'Aún no hay bloques.',
  rowNumber: (position) => `#${position}`,
  rowLabel: (field, position, total) => `${field}, fila ${position} de ${total}`,
  blockRowLabel: (block, position, total) => `Bloque ${block} ${position} de ${total}`,
  removeNamed: (rowLabel) => `Quitar ${rowLabel}`,
  moveUpNamed: (rowLabel) => `Subir ${rowLabel}`,
  moveDownNamed: (rowLabel) => `Bajar ${rowLabel}`,
  addToSuffix: (field) => `a ${field}`,
  blockTypeTo: (field) => `Tipo de bloque que añadir a ${field}`,
  maxReached: (max, block) =>
    `Máximo de ${max} ${block ? (max === 1 ? 'bloque' : 'bloques') : max === 1 ? 'fila' : 'filas'} alcanzado.`,
  minRequired: (min, block) =>
    `Se requiere al menos ${min} ${block ? (min === 1 ? 'bloque' : 'bloques') : min === 1 ? 'fila' : 'filas'}.`,
  unknownBlock: (type) =>
    `Tipo de bloque desconocido «${type}». No forma parte del esquema de esta colección, así que no se puede editar aquí: su contenido guardado se conserva tal cual salvo que lo quites.`,
  retry: 'Reintentar',
  contentTitle: 'Contenido',
  contentSubtitle: 'Colecciones disponibles para gestionar.',
  couldntLoadCollections: 'No se pudieron cargar las colecciones',
  noCollections: 'Sin colecciones',
  noCollectionsMessage: 'No hay colecciones configuradas para este panel.',
  documentCount: (count) => (count === 1 ? 'documento' : 'documentos'),
  couldntLoadCollection: 'No se pudo cargar esta colección',
  couldntLoadDocuments: 'No se pudieron cargar los documentos',
  searchPlaceholder: 'Buscar…',
  searchNamed: (collection) => `Buscar en ${collection}`,
  filterByStatus: 'Filtrar por estado',
  deleteDocumentTitle: '¿Eliminar este documento?',
  confirmCannotUndo: 'Esta acción no se puede deshacer.',
  confirmDelete: 'Eliminar',
  confirmCancel: 'Cancelar',
  confirmDeleting: 'Eliminando…',
  movedAnnouncement: (rowLabel, position, total) =>
    `${rowLabel} movido a la posición ${position} de ${total}.`
};

export const ADMIN_MESSAGES: Record<AdminAuthLocale, AdminMessages> = { en, es };

/** Built-in languages. Anything else (or nothing) resolves to English. */
export type AdminLocale = AdminAuthLocale;

export interface ForgeAdminI18nOptions {
  /** `'es'`, `'es-ES'`, … Defaults to English. */
  locale?: string;
  /** Partial overrides applied over the resolved language; anything missing falls back to it, then to English. */
  messages?: Partial<AdminMessages>;
}

export const FORGE_ADMIN_I18N_OPTIONS = new InjectionToken<ForgeAdminI18nOptions>(
  'FORGE_ADMIN_I18N_OPTIONS'
);

/** Provide admin language options for the whole app, e.g. `provideForgeAdminI18n({ locale: 'es' })`. */
export function provideForgeAdminI18n(options: ForgeAdminI18nOptions) {
  return { provide: FORGE_ADMIN_I18N_OPTIONS, useValue: options };
}

/** Merges a catalogue with overrides, ignoring `undefined` so a partial override never blanks a message. */
export function resolveAdminMessages(
  locale: string | undefined,
  overrides?: Partial<AdminMessages>
): AdminMessages {
  const base = ADMIN_MESSAGES[resolveAuthLocale(locale)];
  if (!overrides) return base;
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) merged[key] = value;
  }
  return merged as unknown as AdminMessages;
}

/**
 * Reactive message access. Signals only — no browser APIs, no network — so it renders identically on
 * the server and the client and hydrates without a mismatch. The language is static configuration,
 * never detected from the browser.
 */
@Injectable({ providedIn: 'root' })
export class ForgeAdminI18n {
  private readonly initial = inject(FORGE_ADMIN_I18N_OPTIONS, { optional: true });
  private readonly localeSignal = signal<string | undefined>(this.initial?.locale);
  /** The configured language tag (`undefined` = English). */
  readonly locale = this.localeSignal.asReadonly();
  private readonly overrides = signal<Partial<AdminMessages> | undefined>(this.initial?.messages);

  /** The active catalogue. */
  readonly m = computed(() => resolveAdminMessages(this.localeSignal(), this.overrides()));
  /** The resolved built-in language (`'en'` or `'es'`). */
  readonly language = computed<AdminLocale>(() => resolveAuthLocale(this.localeSignal()));

  /** Applies `ForgeAdminConfig.locale`/`messages` (the layout calls this). `undefined` keeps the provided value. */
  configure(options: ForgeAdminI18nOptions): void {
    if (options.locale !== undefined) this.localeSignal.set(options.locale);
    if (options.messages !== undefined) this.overrides.set(options.messages);
  }
}

/** The text in the sidebar mark: the configured initial, else the title's first letter or digit, else `F`. */
export function brandInitial(title: string | undefined, initial: string | undefined): string {
  for (const source of [initial, title]) {
    const first = Array.from(source?.trim() ?? '').find((char) => /[\p{L}\p{N}]/u.test(char));
    if (first !== undefined) return first.toLocaleUpperCase();
  }
  return 'F';
}

/** An image URL the sidebar may render: no `javascript:` or other schemes, no protocol-relative `//`. */
export function safeBrandImage(url: string | undefined): string | null {
  const value = url?.trim();
  if (!value) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return /^(https?:\/\/|data:image\/(png|jpeg|gif|webp|svg\+xml|avif)[;,])/i.test(value)
    ? value
    : null;
}
