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
  navDashboard: string;
  navAnalytics: string;
  /** Dashboard (spec 115): every string the reusable dashboard shows. */
  dashboardTitle: string;
  dashboardSubtitle: string;
  dashboardCouldntLoad: string;
  dashboardLoading: string;
  dashboardStatsLabel: string;
  dashboardTotalDocuments: string;
  dashboardPublishedDocuments: string;
  dashboardDraftDocuments: string;
  dashboardCollectionCount: string;
  dashboardAcrossCollections: (count: number) => string;
  dashboardUnavailable: string;
  dashboardPartial: string;
  dashboardNoDrafts: string;
  dashboardCollectionsHeading: string;
  dashboardOpenCollection: (name: string) => string;
  dashboardOpenAll: string;
  dashboardCollectionStats: (published: number | null, drafts: number | null) => string;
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
  /** Collection list. */
  newDocument: string;
  noneYet: (collection: string) => string;
  emptyReadOnly: string;
  emptyCreate: string;
  statusColumn: string;
  actionsColumn: string;
  idColumn: string;
  titleColumn: string;
  statusAll: string;
  statusPublished: string;
  statusDraft: string;
  publish: string;
  unpublish: string;
  publishing: string;
  unpublishing: string;
  sortedAscending: string;
  sortedDescending: string;
  editNamed: (label: string) => string;
  deleteNamed: (label: string) => string;
  pageOf: (page: number, totalPages: number, totalDocs: number) => string;
  previous: string;
  next: string;
  /** Document editor and form. */
  newDocumentTitle: string;
  editDocumentTitle: string;
  create: string;
  save: string;
  saving: string;
  reloadLatest: string;
  couldntLoadDocument: string;
  collectionNotFound: (slug: string) => string;
  conflictMessage: string;
  sessionExpiredBlocked: string;
  readOnlyBlocked: string;
  leaveTitle: string;
  leaveMessage: string;
  leaveConfirm: string;
  leaveStay: string;
  discardTitle: string;
  discardMessage: string;
  discardConfirm: string;
  discardKeep: string;
  /** Request-level errors (see `describeAdminError`). */
  errValidation: string;
  /**
   * The text under an invalid field. `code` is the server's validation code, `message` its English text.
   * English returns the server's message unchanged; other catalogues write their own from the code.
   */
  fieldError: (code: string, message: string) => string;
  errAuth: string;
  errNetwork: string;
  errAborted: string;
  errInvalidResponse: string;
  errForbidden: string;
  errNotFound: string;
  errTooLarge: string;
  errRateLimited: string;
  errServer: string;
  errGeneric: string;
  /** Relation and upload pickers. */
  selectedSuffix: (label: string) => string;
  removeOption: (option: string, field: string) => string;
  searchNamedPicker: (collection: string) => string;
  searchPlaceholderFor: (collection: string) => string;
  searchResultsFor: (label: string) => string;
  searching: string;
  noMatches: string;
  resultCount: (count: number) => string;
  chooseAnother: string;
  fileBadge: string;
  hideLibrary: string;
  chooseExisting: string;
  mediaLibrary: string;
  libraryEmpty: string;
  uploading: string;
  loadingLibrary: string;
  selectItem: (label: string) => string;
  /** Rich-text editor. */
  richTextDefault: string;
  richParagraph: string;
  richHeading: string;
  richQuote: string;
  richBlockName: (label: string, position: number, total: number) => string;
  richTypeOf: (name: string) => string;
  richTextOf: (name: string) => string;
  richNoContent: string;
  richJsonNote: string;
  /** Users workspace. */
  usersTitle: string;
  usersSubtitle: string;
  newUser: string;
  editUserTitle: string;
  newUserTitle: string;
  nameLabel: string;
  emailLabel: string;
  roleLabel: string;
  passwordLabel: string;
  passwordKeepLabel: string;
  roleAdmin: string;
  roleEditor: string;
  roleViewer: string;
  soleAdminRoleHint: string;
  soleAdminHint: string;
  sessionExpiredTitle: string;
  sessionExpiredUsers: string;
  accessDeniedTitle: string;
  accessDeniedUsers: string;
  couldntLoadUsers: string;
  unknownUser: string;
  youBadge: string;
  usersTable: string;
  deleteUserTitle: string;
  deleteUserMessage: (email: string) => string;
  emailPasswordRequired: string;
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
  navDashboard: 'Dashboard',
  navAnalytics: 'Analytics',
  dashboardTitle: 'Dashboard',
  dashboardSubtitle: 'An overview of the content you can access.',
  dashboardCouldntLoad: "Couldn't load the dashboard",
  dashboardLoading: 'Loading dashboard…',
  dashboardStatsLabel: 'Content summary',
  dashboardTotalDocuments: 'Documents',
  dashboardPublishedDocuments: 'Published',
  dashboardDraftDocuments: 'Drafts',
  dashboardCollectionCount: 'Collections',
  dashboardAcrossCollections: (count) =>
    `across ${count} ${count === 1 ? 'collection' : 'collections'}`,
  dashboardUnavailable: 'Unavailable',
  dashboardPartial: 'Some counts could not be loaded and are shown as unavailable.',
  dashboardNoDrafts: 'No collection has draft status.',
  dashboardCollectionsHeading: 'Collections',
  dashboardOpenCollection: (name) => `Open ${name}`,
  dashboardOpenAll: 'All collections',
  dashboardCollectionStats: (published, drafts) =>
    [
      published === null ? null : `${published} published`,
      drafts === null ? null : `${drafts} ${drafts === 1 ? 'draft' : 'drafts'}`
    ]
      .filter((part) => part !== null)
      .join(' · '),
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
    `${rowLabel} moved to position ${position} of ${total}.`,
  newDocument: 'New',
  noneYet: (collection) => `No ${collection.toLowerCase()} yet`,
  emptyReadOnly: 'Documents in this collection will show up here once they are published.',
  emptyCreate: 'Create the first document in this collection to start managing content.',
  statusColumn: 'Status',
  actionsColumn: 'Actions',
  idColumn: 'ID',
  titleColumn: 'Title',
  statusAll: 'All',
  statusPublished: 'Published',
  statusDraft: 'Draft',
  publish: 'Publish',
  unpublish: 'Unpublish',
  publishing: 'Publishing…',
  unpublishing: 'Unpublishing…',
  sortedAscending: 'sorted ascending',
  sortedDescending: 'sorted descending',
  editNamed: (label) => `Edit ${label}`,
  deleteNamed: (label) => `Delete ${label}`,
  pageOf: (page, totalPages, totalDocs) => `Page ${page} of ${totalPages} · ${totalDocs} documents`,
  previous: 'Previous',
  next: 'Next',
  newDocumentTitle: 'New document',
  editDocumentTitle: 'Edit document',
  create: 'Create',
  save: 'Save',
  saving: 'Saving…',
  reloadLatest: 'Reload latest version',
  couldntLoadDocument: "Couldn't load this document",
  collectionNotFound: (slug) => `Collection "${slug}" was not found.`,
  conflictMessage:
    'Someone else saved this document after you opened it, so your changes were not saved. ' +
    'They are still here: copy anything you need, then reload the latest version.',
  sessionExpiredBlocked:
    "Your session expired. Your changes are still here, but they can't be saved until you sign in again.",
  readOnlyBlocked:
    "Your account can't edit content. Your changes are still here but can't be saved.",
  leaveTitle: 'Leave without saving?',
  leaveMessage: 'You have unsaved changes. If you leave now, they will be lost.',
  leaveConfirm: 'Leave without saving',
  leaveStay: 'Stay',
  discardTitle: 'Discard your changes?',
  discardMessage:
    'Reloading replaces what you typed with the latest saved version. Your changes will be lost.',
  discardConfirm: 'Discard and reload',
  discardKeep: 'Keep editing',
  errValidation: 'Fix the highlighted fields and try again.',
  fieldError: (_code, message) => message,
  errAuth: "You're not signed in, or your session expired. Please sign in again.",
  errNetwork: "Couldn't reach the server. Check your connection and try again.",
  errAborted: 'The request was cancelled.',
  errInvalidResponse: 'The server sent an unexpected response. Please try again.',
  errForbidden: "You don't have permission to do this.",
  errNotFound: 'This document no longer exists.',
  errTooLarge: 'That is too large to upload.',
  errRateLimited: 'Too many requests. Wait a moment and try again.',
  errServer: 'Something went wrong on the server. Please try again.',
  errGeneric: 'Something went wrong. Please try again.',
  selectedSuffix: (label) => `${label} selected`,
  removeOption: (option, field) => `Remove ${option}${field ? ` from ${field}` : ''}`,
  searchNamedPicker: (collection) => `Search ${collection}`,
  searchPlaceholderFor: (collection) => `Search ${collection}…`,
  searchResultsFor: (label) => `Search results for ${label}`,
  searching: 'Searching…',
  noMatches: 'No matches.',
  resultCount: (count) => `${count} ${count === 1 ? 'result' : 'results'}.`,
  chooseAnother: 'Choose another',
  fileBadge: 'file',
  hideLibrary: 'Hide library',
  chooseExisting: 'Choose existing',
  mediaLibrary: 'Media library',
  libraryEmpty: 'The library is empty.',
  uploading: 'Uploading…',
  loadingLibrary: 'Loading library…',
  selectItem: (label) => `Select ${label}`,
  richTextDefault: 'Rich text',
  richParagraph: 'Paragraph',
  richHeading: 'Heading',
  richQuote: 'Quote',
  richBlockName: (label, position, total) => `${label} block ${position} of ${total}`,
  richTypeOf: (name) => `${name} type`,
  richTextOf: (name) => `${name} text`,
  richNoContent: 'No content yet.',
  richJsonNote:
    'This document uses nodes the block editor cannot represent, so it is shown as JSON.',
  usersTitle: 'Users',
  usersSubtitle: 'Manage team members and their roles.',
  newUser: 'New User',
  editUserTitle: 'Edit user',
  newUserTitle: 'New user',
  nameLabel: 'Name',
  emailLabel: 'Email',
  roleLabel: 'Role',
  passwordLabel: 'Password',
  passwordKeepLabel: 'New password (leave blank to keep)',
  roleAdmin: 'Admin',
  roleEditor: 'Editor',
  roleViewer: 'Viewer',
  soleAdminRoleHint:
    "This is the only admin — their role can't be changed until another admin exists.",
  soleAdminHint: "The only admin can't be deleted or demoted until another admin exists.",
  sessionExpiredTitle: 'Session expired',
  sessionExpiredUsers: 'Your session expired. Sign in again to manage users.',
  accessDeniedTitle: 'Access denied',
  accessDeniedUsers: "You don't have permission to manage users.",
  couldntLoadUsers: 'Unable to load users',
  unknownUser: 'Unknown',
  youBadge: '(you)',
  usersTable: 'Users',
  deleteUserTitle: 'Delete this user?',
  deleteUserMessage: (email) => `Delete user ${email}? This cannot be undone.`,
  emailPasswordRequired: 'Email and password are required.'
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
  navDashboard: 'Panel',
  navAnalytics: 'Analítica',
  dashboardTitle: 'Panel',
  dashboardSubtitle: 'Resumen del contenido al que tienes acceso.',
  dashboardCouldntLoad: 'No se pudo cargar el panel',
  dashboardLoading: 'Cargando el panel…',
  dashboardStatsLabel: 'Resumen del contenido',
  dashboardTotalDocuments: 'Documentos',
  dashboardPublishedDocuments: 'Publicados',
  dashboardDraftDocuments: 'Borradores',
  dashboardCollectionCount: 'Colecciones',
  dashboardAcrossCollections: (count) => `en ${count} ${count === 1 ? 'colección' : 'colecciones'}`,
  dashboardUnavailable: 'No disponible',
  dashboardPartial: 'Algunos recuentos no se pudieron cargar y se muestran como no disponibles.',
  dashboardNoDrafts: 'Ninguna colección tiene estado de borrador.',
  dashboardCollectionsHeading: 'Colecciones',
  dashboardOpenCollection: (name) => `Abrir ${name}`,
  dashboardOpenAll: 'Todas las colecciones',
  dashboardCollectionStats: (published, drafts) =>
    [
      published === null ? null : `${published} ${published === 1 ? 'publicado' : 'publicados'}`,
      drafts === null ? null : `${drafts} ${drafts === 1 ? 'borrador' : 'borradores'}`
    ]
      .filter((part) => part !== null)
      .join(' · '),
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
    `${rowLabel} movido a la posición ${position} de ${total}.`,
  newDocument: 'Nuevo',
  noneYet: (collection) => `Aún no hay ${collection.toLowerCase()}`,
  emptyReadOnly: 'Los documentos de esta colección aparecerán aquí cuando se publiquen.',
  emptyCreate: 'Crea el primer documento de esta colección para empezar a gestionar contenido.',
  statusColumn: 'Estado',
  actionsColumn: 'Acciones',
  idColumn: 'ID',
  titleColumn: 'Título',
  statusAll: 'Todos',
  statusPublished: 'Publicado',
  statusDraft: 'Borrador',
  publish: 'Publicar',
  unpublish: 'Despublicar',
  publishing: 'Publicando…',
  unpublishing: 'Despublicando…',
  sortedAscending: 'orden ascendente',
  sortedDescending: 'orden descendente',
  editNamed: (label) => `Editar ${label}`,
  deleteNamed: (label) => `Eliminar ${label}`,
  pageOf: (page, totalPages, totalDocs) =>
    `Página ${page} de ${totalPages} · ${totalDocs} documentos`,
  previous: 'Anterior',
  next: 'Siguiente',
  newDocumentTitle: 'Nuevo documento',
  editDocumentTitle: 'Editar documento',
  create: 'Crear',
  save: 'Guardar',
  saving: 'Guardando…',
  reloadLatest: 'Recargar la última versión',
  couldntLoadDocument: 'No se pudo cargar este documento',
  collectionNotFound: (slug) => `No se encontró la colección "${slug}".`,
  conflictMessage:
    'Otra persona guardó este documento después de que lo abrieras, así que tus cambios no se guardaron. ' +
    'Siguen aquí: copia lo que necesites y recarga la última versión.',
  sessionExpiredBlocked:
    'Tu sesión ha caducado. Tus cambios siguen aquí, pero no se pueden guardar hasta que vuelvas a iniciar sesión.',
  readOnlyBlocked:
    'Tu cuenta no puede editar contenido. Tus cambios siguen aquí pero no se pueden guardar.',
  leaveTitle: '¿Salir sin guardar?',
  leaveMessage: 'Tienes cambios sin guardar. Si sales ahora, se perderán.',
  leaveConfirm: 'Salir sin guardar',
  leaveStay: 'Quedarme',
  discardTitle: '¿Descartar tus cambios?',
  discardMessage:
    'Al recargar, lo que escribiste se sustituye por la última versión guardada. Tus cambios se perderán.',
  discardConfirm: 'Descartar y recargar',
  discardKeep: 'Seguir editando',
  errValidation: 'Corrige los campos resaltados e inténtalo de nuevo.',
  fieldError: (code, message) => {
    // The numbers live after the quoted field name (which may itself contain a row index).
    const rest = message.replace(/^(Field|Row) "[^"]*"( locale "[^"]*")?/, '');
    const n = /(\d+(?:\.\d+)?)/.exec(rest)?.[1] ?? '';
    switch (code) {
      case 'required':
        return 'Este campo es obligatorio.';
      case 'minLength':
        return `Escribe al menos ${n} caracteres.`;
      case 'maxLength':
        return `Escribe como máximo ${n} caracteres.`;
      case 'min':
        return `El valor debe ser como mínimo ${n}.`;
      case 'max':
        return `El valor debe ser como máximo ${n}.`;
      case 'minRows':
        return `Añade al menos ${n} filas.`;
      case 'maxRows':
        return `Puedes tener como máximo ${n} filas.`;
      case 'type_number':
        return 'Introduce un número.';
      case 'email_format':
        return 'Introduce un correo electrónico válido.';
      case 'slug_format':
        return 'Usa solo minúsculas, números y guiones.';
      case 'select_option':
        return 'Elige una de las opciones disponibles.';
      case 'type_date':
        return 'Introduce una fecha válida.';
      case 'type_json':
        return 'Introduce un JSON válido.';
      default:
        return 'Revisa este campo: el valor no es válido.';
    }
  },
  errAuth: 'No has iniciado sesión o tu sesión ha caducado. Vuelve a iniciar sesión.',
  errNetwork: 'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.',
  errAborted: 'La solicitud se canceló.',
  errInvalidResponse: 'El servidor envió una respuesta inesperada. Inténtalo de nuevo.',
  errForbidden: 'No tienes permiso para hacer esto.',
  errNotFound: 'Este documento ya no existe.',
  errTooLarge: 'El archivo es demasiado grande para subirlo.',
  errRateLimited: 'Demasiadas solicitudes. Espera un momento e inténtalo de nuevo.',
  errServer: 'Algo salió mal en el servidor. Inténtalo de nuevo.',
  errGeneric: 'Algo salió mal. Inténtalo de nuevo.',
  selectedSuffix: (label) => `${label} seleccionado`,
  removeOption: (option, field) => `Quitar ${option}${field ? ` de ${field}` : ''}`,
  searchNamedPicker: (collection) => `Buscar ${collection}`,
  searchPlaceholderFor: (collection) => `Buscar ${collection}…`,
  searchResultsFor: (label) => `Resultados de búsqueda de ${label}`,
  searching: 'Buscando…',
  noMatches: 'Sin resultados.',
  resultCount: (count) => `${count} ${count === 1 ? 'resultado' : 'resultados'}.`,
  chooseAnother: 'Elegir otro',
  fileBadge: 'archivo',
  hideLibrary: 'Ocultar biblioteca',
  chooseExisting: 'Elegir existente',
  mediaLibrary: 'Biblioteca de medios',
  libraryEmpty: 'La biblioteca está vacía.',
  uploading: 'Subiendo…',
  loadingLibrary: 'Cargando biblioteca…',
  selectItem: (label) => `Seleccionar ${label}`,
  richTextDefault: 'Texto enriquecido',
  richParagraph: 'Párrafo',
  richHeading: 'Encabezado',
  richQuote: 'Cita',
  richBlockName: (label, position, total) => `${label}, bloque ${position} de ${total}`,
  richTypeOf: (name) => `Tipo de ${name}`,
  richTextOf: (name) => `Texto de ${name}`,
  richNoContent: 'Aún no hay contenido.',
  richJsonNote:
    'Este documento usa nodos que el editor de bloques no puede representar, así que se muestra como JSON.',
  usersTitle: 'Usuarios',
  usersSubtitle: 'Gestiona a los miembros del equipo y sus roles.',
  newUser: 'Nuevo usuario',
  editUserTitle: 'Editar usuario',
  newUserTitle: 'Nuevo usuario',
  nameLabel: 'Nombre',
  emailLabel: 'Correo electrónico',
  roleLabel: 'Rol',
  passwordLabel: 'Contraseña',
  passwordKeepLabel: 'Nueva contraseña (déjala vacía para conservar la actual)',
  roleAdmin: 'Administrador',
  roleEditor: 'Editor',
  roleViewer: 'Lector',
  soleAdminRoleHint:
    'Es el único administrador: su rol no se puede cambiar hasta que exista otro administrador.',
  soleAdminHint:
    'El único administrador no se puede eliminar ni degradar hasta que exista otro administrador.',
  sessionExpiredTitle: 'Sesión caducada',
  sessionExpiredUsers: 'Tu sesión ha caducado. Vuelve a iniciar sesión para gestionar usuarios.',
  accessDeniedTitle: 'Acceso denegado',
  accessDeniedUsers: 'No tienes permiso para gestionar usuarios.',
  couldntLoadUsers: 'No se pudieron cargar los usuarios',
  unknownUser: 'Desconocido',
  youBadge: '(tú)',
  usersTable: 'Usuarios',
  deleteUserTitle: '¿Eliminar este usuario?',
  deleteUserMessage: (email) => `¿Eliminar al usuario ${email}? Esta acción no se puede deshacer.`,
  emailPasswordRequired: 'El correo electrónico y la contraseña son obligatorios.'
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
