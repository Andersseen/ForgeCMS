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
  /** A server error on a field the schema's `visibleWhen` currently hides (spec 118). */
  hiddenFieldError: (label: string, message: string) => string;
  /** Relation chips (spec 118): the visible text, and the accessible name that opens the target in a new tab. */
  openShort: string;
  openRelation: (label: string, field: string) => string;
  unavailableDocument: string;
  /** Editor preview (spec 118). */
  previewButton: string;
  previewTitle: string;
  previewRefresh: string;
  previewClose: string;
  previewNotice: string;
  previewLoading: string;
  previewReady: string;
  previewFailed: string;
  previewErrorKept: string;
  previewEmptyValue: string;
  previewNothing: string;
  previewNo: string;
  previewBlockLabel: (index: number, label: string) => string;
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
  // Editorial workspace (spec 117)
  filtersButton: string;
  viewDismissShort: string;
  filtersHeading: string;
  filtersCount: (count: number) => string;
  filterField: string;
  filterOperator: string;
  filterValue: string;
  filterAdd: string;
  filterClearAll: string;
  filterNone: string;
  filterInvalid: string;
  filterLimit: (max: number) => string;
  filterRemove: (description: string) => string;
  filterDescribe: (field: string, operator: string, value: string) => string;
  filterOperatorLabel: (operator: string, kind: string) => string;
  filterBoolTrue: string;
  filterBoolFalse: string;
  filterNoMatches: string;
  filterNoMatchesHint: string;
  filterSearchOnly: string;
  columnsButton: string;
  columnsHeading: string;
  columnsReset: string;
  columnsHint: string;
  viewsButton: string;
  viewsHeading: string;
  viewsNone: string;
  viewsSaveCurrent: string;
  viewName: string;
  viewSave: string;
  viewUpdate: string;
  viewRename: string;
  viewDelete: string;
  viewApply: (name: string) => string;
  viewDefaults: string;
  viewLocalNotice: string;
  viewNameRequired: string;
  viewLimit: (max: number) => string;
  viewSavedAnnounce: (name: string) => string;
  viewDeletedAnnounce: (name: string) => string;
  viewActiveNamed: (name: string) => string;
  bulkSelectRow: (label: string) => string;
  bulkSelectAll: string;
  bulkSelected: (count: number) => string;
  bulkClear: string;
  bulkPublish: string;
  bulkUnpublish: string;
  bulkConfirmTitle: (action: 'publish' | 'unpublish') => string;
  bulkConfirmMessage: (action: 'publish' | 'unpublish', count: number, skipped: number) => string;
  bulkConfirmNotAtomic: string;
  bulkRunning: (done: number, total: number) => string;
  bulkCancel: string;
  bulkResult: (
    ok: number,
    conflicts: number,
    forbidden: number,
    failed: number,
    cancelled: number
  ) => string;
  bulkRetry: string;
  bulkItemConflict: string;
  bulkItemForbidden: string;
  bulkDismiss: string;
  bulkTooMany: (max: number) => string;
  bulkNothingToDo: string;
  historyButton: string;
  historyTitle: string;
  historyLoading: string;
  historyEmpty: string;
  historyUnavailable: string;
  historyVersion: (number: number) => string;
  historyCurrent: string;
  historyAutosave: string;
  historyBy: (actor: string) => string;
  historyCompareWithCurrent: (number: number) => string;
  historyCompareFrom: string;
  historyCompareTo: string;
  historyCurrentOption: string;
  historyClose: string;
  historyUnsavedNotice: string;
  historyRichtextNote: string;
  diffAdded: string;
  diffRemoved: string;
  diffChanged: string;
  diffUnchanged: (count: number) => string;
  diffNoChanges: string;
  diffNoValue: string;
  diffOrphan: string;
  diffSummary: (changes: number) => string;
  restoreButton: string;
  restoreTitle: (number: number) => string;
  restoreMessage: (number: number) => string;
  restoreConfirm: string;
  restoreSuccess: (number: number) => string;
  restoreConflict: string;
  restoreFailed: string;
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
  /** Name of a localized field's language buttons. */
  fieldLanguage: (label: string) => string;
  /** The empty option of a select field. */
  selectOption: string;
  /** Under a decimal input: how to write the amount. `currency` is a code such as `EUR`. */
  decimalHint: (scale: number, currency?: string) => string;
  errAuth: string;
  errNetwork: string;
  errAborted: string;
  errInvalidResponse: string;
  errForbidden: string;
  /** Spec 128: a write the auth adapter owns, tried through the generic editor. */
  errAuthManaged: string;
  authManagedNotice: string;
  authManagedLink: string;
  uploadFileLabel: string;
  uploadFileRequired: string;
  uploadFileHint: string;
  altAsk: (name: string) => string;
  altSave: string;
  altLater: string;
  altSaved: string;
  altRequired: string;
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
  // Media library, API keys and settings (spec 116)
  navMedia: string;
  navApiKeys: string;
  navSettings: string;
  mediaPageTitle: string;
  mediaPageSubtitle: string;
  mediaUnavailableTitle: string;
  mediaUnavailableBody: string;
  mediaCollectionLabel: string;
  mediaSearchLabel: string;
  mediaSearchPlaceholder: string;
  mediaTypeLabel: string;
  mediaTypeAll: string;
  mediaTypeImages: string;
  mediaViewLabel: string;
  mediaPagination: string;
  mediaViewGrid: string;
  mediaViewList: string;
  mediaUploadFile: string;
  mediaUploadingFile: (name: string) => string;
  mediaUploaded: (name: string) => string;
  mediaUploadFailed: (name: string, reason: string) => string;
  mediaCount: (total: number) => string;
  mediaEmpty: string;
  mediaEmptySearch: string;
  mediaCouldntLoad: string;
  mediaOpenFile: (name: string) => string;
  mediaDetailsTitle: string;
  mediaFilename: string;
  mediaFileType: string;
  mediaFileSize: string;
  mediaFileAdded: string;
  mediaUnknown: string;
  mediaPreviewOf: (name: string) => string;
  mediaNoPreview: string;
  mediaOpenFileLink: string;
  mediaClose: string;
  mediaDelete: string;
  mediaDeleteTitle: string;
  mediaDeleteMessage: (name: string) => string;
  mediaDeleted: (name: string) => string;
  apiKeysTitle: string;
  apiKeysSubtitle: string;
  apiKeysUnavailableTitle: string;
  apiKeysUnavailableBody: string;
  apiKeysAdminOnly: string;
  apiKeysCouldntLoad: string;
  apiKeysEmpty: string;
  apiKeysTable: string;
  apiKeyCreate: string;
  apiKeyCreateTitle: string;
  apiKeyCreating: string;
  apiKeyName: string;
  apiKeyNameHint: string;
  apiKeyScopes: string;
  apiKeyScopesNone: string;
  apiKeyScopesNote: string;
  apiKeyExpires: string;
  apiKeyExpiryPast: string;
  apiKeyNameRequired: string;
  apiKeySecretTitle: string;
  apiKeySecretWarning: string;
  apiKeySecretLabel: string;
  apiKeyCopy: string;
  apiKeyCopied: string;
  apiKeyCopyFailed: string;
  apiKeyDone: string;
  apiKeyPrefix: string;
  apiKeyCreated: string;
  apiKeyLastUsed: string;
  apiKeyNeverUsed: string;
  apiKeyNoScopes: string;
  apiKeyNoExpiry: string;
  apiKeyStatus: string;
  apiKeyActive: string;
  apiKeyExpired: string;
  apiKeyRevokedState: string;
  apiKeyRevoke: (name: string) => string;
  apiKeyRevokeTitle: string;
  apiKeyRevokeMessage: (name: string) => string;
  apiKeyRevokeConfirm: string;
  apiKeyRevokedAnnounce: (name: string) => string;
  apiKeyDelete: (name: string) => string;
  apiKeyDeleteTitle: string;
  apiKeyDeleteMessage: (name: string) => string;
  settingsTitle: string;
  settingsSubtitle: string;
  settingsUnavailableTitle: string;
  settingsUnavailableBody: string;
  settingsCouldntLoad: string;
  settingsSave: string;
  settingsSaved: string;
  settingsSaveFailed: string;
  settingsNotConfigured: string;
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
  /** Rich-text editor (spec 119). */
  richToolbar: (label: string) => string;
  richBlockType: string;
  richHeadingLevel: (level: number) => string;
  richMixed: string;
  richBold: string;
  richItalic: string;
  richUnderline: string;
  richCode: string;
  richLink: string;
  richBulletList: string;
  richNumberList: string;
  richIndent: string;
  richOutdent: string;
  richClear: string;
  richUndo: string;
  richRedo: string;
  richInsertImage: string;
  richEditImage: string;
  richMoveUp: string;
  richMoveDown: string;
  richRemoveBlock: string;
  richKeyboardHint: string;
  richLoading: string;
  richLoadFailed: string;
  richEditJson: string;
  richUseEditor: string;
  richJsonNotDocument: string;
  richLinkInsert: string;
  richLinkEdit: string;
  richLinkUrl: string;
  richLinkText: string;
  richLinkHint: string;
  richLinkNewTab: string;
  richLinkErrors: {
    empty: string;
    unsafe_scheme: string;
    invalid: string;
    relative_not_allowed: string;
  };
  richApply: string;
  richCancel: string;
  richRemoveLink: string;
  richImageInsertTitle: string;
  richImageEditTitle: string;
  richAlt: string;
  richAltHint: string;
  richDecorative: string;
  richUploadImage: string;
  richChooseImage: string;
  richHideImages: string;
  richSelectedImage: (label: string) => string;
  richNoImageSelected: string;
  richInsert: string;
  richSave: string;
  richNoImages: string;
  richImagesLoading: string;
  richUploading: string;
  richImageLabel: string;
  richImageDescription: (alt: string) => string;
  richImageDecorative: string;
  richImageNoDescription: string;
  richImageUnavailable: string;
  richImageLoading: string;
  richPreserved: (type: string) => string;
  richPreservedHint: string;
  richPreservedSelected: (type: string) => string;
  richImageSelected: (label: string) => string;
  richAltRequired: string;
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
  hiddenFieldError: (label, message) =>
    `“${label}” is hidden by another field's value but still has a problem that blocks saving: ${message} Change the controlling field to show it.`,
  openShort: 'Open',
  openRelation: (label, field) => `Open ${label} (${field}) in a new tab`,
  unavailableDocument: 'Unavailable document',
  previewButton: 'Preview',
  previewTitle: 'Preview',
  previewRefresh: 'Refresh preview',
  previewClose: 'Back to editing',
  previewNotice:
    'This is how ForgeCMS would return this content with your unsaved changes, for your account. It is not saved or published, and it is not how your website will look.',
  previewLoading: 'Loading preview…',
  previewReady: 'Preview updated.',
  previewFailed: 'The preview could not be loaded.',
  previewErrorKept:
    'Your changes in the editor are untouched. You can refresh the preview or go back to editing.',
  previewEmptyValue: 'Empty',
  previewNothing: 'Nothing to show.',
  previewNo: 'No',
  previewBlockLabel: (index, label) => `${label} ${index}`,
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
  filtersButton: 'Filters',
  viewDismissShort: 'Close',
  filtersHeading: 'Filter documents',
  filtersCount: (count) => `Filters (${count})`,
  filterField: 'Field',
  filterOperator: 'Condition',
  filterValue: 'Value',
  filterAdd: 'Add filter',
  filterClearAll: 'Clear filters',
  filterNone: 'No filters applied.',
  filterInvalid: 'Enter a valid value for this field.',
  filterLimit: (max) => `At most ${max} filters can be applied.`,
  filterRemove: (description) => `Remove filter: ${description}`,
  filterDescribe: (field, operator, value) => `${field} ${operator} ${value}`,
  filterOperatorLabel: (operator, kind) => {
    const date = kind === 'date';
    switch (operator) {
      case 'contains':
        return 'contains';
      case 'eq':
        return 'is';
      case 'gt':
        return date ? 'is after' : 'is greater than';
      case 'gte':
        return date ? 'is on or after' : 'is at least';
      case 'lt':
        return date ? 'is before' : 'is less than';
      case 'lte':
        return date ? 'is on or before' : 'is at most';
      default:
        return operator;
    }
  },
  filterBoolTrue: 'Yes',
  filterBoolFalse: 'No',
  filterNoMatches: 'No documents match these filters.',
  filterNoMatchesHint: 'Change or clear the filters to see more documents.',
  filterSearchOnly: 'Search',
  columnsButton: 'Columns',
  columnsHeading: 'Visible columns',
  columnsReset: 'Restore default columns',
  columnsHint: 'Saved in this browser only.',
  viewsButton: 'Views',
  viewsHeading: 'Saved views',
  viewsNone: 'No saved views yet.',
  viewsSaveCurrent: 'Save current view',
  viewName: 'View name',
  viewSave: 'Save view',
  viewUpdate: 'Update with current',
  viewRename: 'Rename',
  viewDelete: 'Delete',
  viewApply: (name) => `Apply view ${name}`,
  viewDefaults: 'Restore default view',
  viewLocalNotice: 'Views are saved in this browser only. They are not shared or synced.',
  viewNameRequired: 'Enter a name for the view.',
  viewLimit: (max) => `You can keep at most ${max} views.`,
  viewSavedAnnounce: (name) => `View ${name} saved.`,
  viewDeletedAnnounce: (name) => `View ${name} deleted.`,
  viewActiveNamed: (name) => `View: ${name}`,
  bulkSelectRow: (label) => `Select ${label}`,
  bulkSelectAll: 'Select all rows on this page',
  bulkSelected: (count) => (count === 1 ? '1 document selected' : `${count} documents selected`),
  bulkClear: 'Clear selection',
  bulkPublish: 'Publish selected',
  bulkUnpublish: 'Unpublish selected',
  bulkConfirmTitle: (action) =>
    action === 'publish' ? 'Publish selected documents?' : 'Unpublish selected documents?',
  bulkConfirmMessage: (action, count, skipped) =>
    `${action === 'publish' ? 'Publish' : 'Unpublish'} ${count} ${count === 1 ? 'document' : 'documents'}?` +
    (skipped > 0
      ? ` ${skipped} already ${action === 'publish' ? 'published' : 'draft'} will be left as they are.`
      : ''),
  bulkConfirmNotAtomic:
    'Each document is changed on its own. If some fail, the others stay changed — you will see exactly which.',
  bulkRunning: (done, total) => `Working… ${done} of ${total} done`,
  bulkCancel: 'Stop',
  bulkResult: (ok, conflicts, forbidden, failed, cancelled) => {
    const parts = [`${ok} changed`];
    if (conflicts > 0)
      parts.push(`${conflicts} left unchanged because they were edited after the list loaded`);
    if (forbidden > 0) parts.push(`${forbidden} not allowed`);
    if (failed > 0) parts.push(`${failed} failed`);
    if (cancelled > 0) parts.push(`${cancelled} not attempted`);
    return parts.join(', ') + '.';
  },
  bulkRetry: 'Retry failed',
  bulkItemConflict: 'edited after the list loaded; left unchanged',
  bulkItemForbidden: 'you are not allowed to change this document',
  bulkDismiss: 'Dismiss',
  bulkTooMany: (max) => `You can act on at most ${max} documents at a time.`,
  bulkNothingToDo: 'Nothing to change: the selected documents already have that status.',
  historyButton: 'History',
  historyTitle: 'Version history',
  historyLoading: 'Loading history…',
  historyEmpty: 'No earlier versions yet.',
  historyUnavailable: 'Version history is not available for this document.',
  historyVersion: (number) => `Version ${number}`,
  historyCurrent: 'Latest',
  historyAutosave: 'Autosave',
  historyBy: (actor) => `by ${actor}`,
  historyCompareWithCurrent: (number) => `Compare version ${number} with the current document`,
  historyCompareFrom: 'Older version',
  historyCompareTo: 'Compare with',
  historyCurrentOption: 'Current document',
  historyClose: 'Close history',
  historyUnsavedNotice:
    'You have unsaved changes in the form. Restoring does not use them and keeps them until you discard them.',
  historyRichtextNote: 'Rich text is compared as plain text.',
  diffAdded: 'Added',
  diffRemoved: 'Removed',
  diffChanged: 'Changed',
  diffUnchanged: (count) => (count === 1 ? '1 unchanged field' : `${count} unchanged fields`),
  diffNoChanges: 'These two versions are identical.',
  diffNoValue: 'empty',
  diffOrphan: 'no longer in the schema',
  diffSummary: (changes) => (changes === 1 ? '1 difference' : `${changes} differences`),
  restoreButton: 'Restore this version',
  restoreTitle: (number) => `Restore version ${number}?`,
  restoreMessage: (number) =>
    `The document will be changed to match version ${number}, and a new version will be recorded. Anything in the open form that is not saved stays unsaved until you discard it.`,
  restoreConfirm: 'Restore',
  restoreSuccess: (number) => `Version ${number} restored.`,
  restoreConflict:
    'The document changed since it was loaded, so nothing was restored. Reload it and try again.',
  restoreFailed: 'The version could not be restored.',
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
  fieldLanguage: (label) => `${label} language`,
  selectOption: 'Select…',
  decimalHint: (scale, currency) =>
    `${currency ? `Amount in ${currency}. ` : ''}${
      scale === 0 ? 'Whole number.' : `Use a point, with up to ${scale} decimals.`
    }`,
  errAuth: "You're not signed in, or your session expired. Please sign in again.",
  errNetwork: "Couldn't reach the server. Check your connection and try again.",
  errAborted: 'The request was cancelled.',
  errInvalidResponse: 'The server sent an unexpected response. Please try again.',
  errForbidden: "You don't have permission to do this.",
  errAuthManaged: 'User accounts are created, edited and deleted on the Users page, not here.',
  authManagedNotice:
    'This is a read-only list. User accounts are created, edited and deleted on the Users page.',
  authManagedLink: 'Go to Users',
  uploadFileLabel: 'File',
  uploadFileRequired: 'Choose a file to upload.',
  uploadFileHint:
    'If it is an image, describe it in the alternative text below: people who cannot see it hear that.',
  altAsk: (name) => `Describe ${name} for people who cannot see it.`,
  altSave: 'Save description',
  altLater: 'Later',
  altSaved: 'Description saved.',
  altRequired: 'Write a description.',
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
  navMedia: 'Media',
  navApiKeys: 'API keys',
  navSettings: 'Settings',
  mediaPageTitle: 'Media',
  mediaPageSubtitle: 'Files stored in your upload collections.',
  mediaUnavailableTitle: 'Media library unavailable',
  mediaUnavailableBody: 'This site has no upload collection, so there are no files to manage.',
  mediaCollectionLabel: 'Collection',
  mediaSearchLabel: 'Search files by name',
  mediaSearchPlaceholder: 'Search by file name…',
  mediaTypeLabel: 'File type',
  mediaTypeAll: 'All types',
  mediaTypeImages: 'Images',
  mediaViewLabel: 'View',
  mediaPagination: 'Media pages',
  mediaViewGrid: 'Grid',
  mediaViewList: 'List',
  mediaUploadFile: 'Upload file',
  mediaUploadingFile: (name) => `Uploading ${name}…`,
  mediaUploaded: (name) => `${name} uploaded.`,
  mediaUploadFailed: (name, reason) => `Couldn't upload ${name}. ${reason}`,
  mediaCount: (total) => `${total} ${total === 1 ? 'file' : 'files'}`,
  mediaEmpty: 'No files yet.',
  mediaEmptySearch: 'No files match your search.',
  mediaCouldntLoad: "Couldn't load the files.",
  mediaOpenFile: (name) => `Details for ${name}`,
  mediaDetailsTitle: 'File details',
  mediaFilename: 'File name',
  mediaFileType: 'Type',
  mediaFileSize: 'Size',
  mediaFileAdded: 'Added',
  mediaUnknown: 'Unknown',
  mediaPreviewOf: (name) => `Preview of ${name}`,
  mediaNoPreview: 'No preview is available for this file type.',
  mediaOpenFileLink: 'Open file',
  mediaClose: 'Close',
  mediaDelete: 'Delete file',
  mediaDeleteTitle: 'Delete this file?',
  mediaDeleteMessage: (name) =>
    `“${name}” will be permanently deleted. If other content still uses it, the deletion may be refused.`,
  mediaDeleted: (name) => `${name} deleted.`,
  apiKeysTitle: 'API keys',
  apiKeysSubtitle: 'Credentials for machines and integrations.',
  apiKeysUnavailableTitle: 'API keys unavailable',
  apiKeysUnavailableBody: 'API-key management is not enabled on this server.',
  apiKeysAdminOnly: 'Only administrators can manage API keys.',
  apiKeysCouldntLoad: "Couldn't load the API keys.",
  apiKeysEmpty: 'No API keys yet.',
  apiKeysTable: 'API keys',
  apiKeyCreate: 'Create key',
  apiKeyCreateTitle: 'Create API key',
  apiKeyCreating: 'Creating…',
  apiKeyName: 'Name',
  apiKeyNameHint: 'A label that tells you what the key is for.',
  apiKeyScopes: 'Scopes',
  apiKeyScopesNone: 'This site defines no scopes, so the key will have none.',
  apiKeyScopesNote: 'A scope only limits access where your site’s access rules check for it.',
  apiKeyExpires: 'Expires (optional)',
  apiKeyExpiryPast: 'Choose a date in the future.',
  apiKeyNameRequired: 'Enter a name.',
  apiKeySecretTitle: 'Copy your new key',
  apiKeySecretWarning:
    'This is the only time the key is shown. It cannot be recovered once you leave this screen — store it somewhere safe.',
  apiKeySecretLabel: 'New API key',
  apiKeyCopy: 'Copy key',
  apiKeyCopied: 'Key copied to the clipboard.',
  apiKeyCopyFailed: 'Couldn’t copy automatically. Select the key and copy it yourself.',
  apiKeyDone: 'I have stored the key',
  apiKeyPrefix: 'Identifier',
  apiKeyCreated: 'Created',
  apiKeyLastUsed: 'Last used',
  apiKeyNeverUsed: 'Not used yet',
  apiKeyNoScopes: 'No scopes',
  apiKeyNoExpiry: 'No expiry',
  apiKeyStatus: 'Status',
  apiKeyActive: 'Active',
  apiKeyExpired: 'Expired',
  apiKeyRevokedState: 'Revoked',
  apiKeyRevoke: (name) => `Revoke ${name}`,
  apiKeyRevokeTitle: 'Revoke this key?',
  apiKeyRevokeMessage: (name) =>
    `Anything using “${name}” will stop working immediately. This cannot be undone.`,
  apiKeyRevokeConfirm: 'Revoke key',
  apiKeyRevokedAnnounce: (name) => `${name} revoked.`,
  apiKeyDelete: (name) => `Delete ${name}`,
  apiKeyDeleteTitle: 'Delete this key record?',
  apiKeyDeleteMessage: (name) => `The record for “${name}” will be removed permanently.`,
  settingsTitle: 'Settings',
  settingsSubtitle: 'Site-wide values your pages read.',
  settingsUnavailableTitle: 'Settings unavailable',
  settingsUnavailableBody: 'No settings group is configured for this admin.',
  settingsCouldntLoad: "Couldn't load the settings.",
  settingsSave: 'Save settings',
  settingsSaved: 'Settings saved.',
  settingsSaveFailed: "Couldn't save the settings. Your changes are still here.",
  settingsNotConfigured: 'Nothing has been saved yet. Saving creates the settings.',
  richTextDefault: 'Rich text',
  richParagraph: 'Paragraph',
  richHeading: 'Heading',
  richQuote: 'Quote',
  richBlockName: (label, position, total) => `${label} block ${position} of ${total}`,
  richTypeOf: (name) => `${name} type`,
  richTextOf: (name) => `${name} text`,
  richNoContent: 'No content yet.',
  richJsonNote:
    'This value is not a rich-text document the editor can open, so it is shown as JSON.',
  richToolbar: (label) => `${label} formatting`,
  richBlockType: 'Text style',
  richHeadingLevel: (level) => `Heading ${level}`,
  richMixed: 'Mixed',
  richBold: 'Bold',
  richItalic: 'Italic',
  richUnderline: 'Underline',
  richCode: 'Inline code',
  richLink: 'Link',
  richBulletList: 'Bulleted list',
  richNumberList: 'Numbered list',
  richIndent: 'Indent list item',
  richOutdent: 'Outdent list item',
  richClear: 'Clear formatting',
  richUndo: 'Undo',
  richRedo: 'Redo',
  richInsertImage: 'Insert image',
  richEditImage: 'Edit image',
  richMoveUp: 'Move block up',
  richMoveDown: 'Move block down',
  richRemoveBlock: 'Remove selected block',
  richKeyboardHint:
    'Shortcuts: Ctrl+B bold, Ctrl+I italic, Ctrl+U underline, Ctrl+K link, Ctrl+Z undo (Cmd on Mac). Shift+Enter adds a line break. Inside a list, Tab and Shift+Tab change the indent. Alt+F10 moves to the toolbar.',
  richLoading: 'Loading editor…',
  richLoadFailed: 'The editor could not be loaded. You can still edit this content as JSON.',
  richEditJson: 'Edit as JSON',
  richUseEditor: 'Use the rich text editor',
  richJsonNotDocument: 'This JSON is not a rich-text document, so it can only be edited as JSON.',
  richLinkInsert: 'Insert link',
  richLinkEdit: 'Edit link',
  richLinkUrl: 'Link address',
  richLinkText: 'Link text',
  richLinkHint: 'Use https://, mailto:, tel: or a path such as /about.',
  richLinkNewTab: 'Open in a new tab',
  richLinkErrors: {
    empty: 'Enter a link address.',
    unsafe_scheme: 'This kind of link is not allowed. Use https://, mailto: or tel:.',
    invalid: 'This link address is not valid.',
    relative_not_allowed: 'Use a full address starting with https://.'
  },
  richApply: 'Apply',
  richCancel: 'Cancel',
  richRemoveLink: 'Remove link',
  richImageInsertTitle: 'Insert image',
  richImageEditTitle: 'Edit image',
  richAlt: 'Alternative text',
  richAltHint:
    'Describe what the image shows for people who cannot see it. Leave it empty only for a decorative image.',
  richDecorative: 'Decorative image (no description needed)',
  richUploadImage: 'Upload an image',
  richChooseImage: 'Choose an existing image',
  richHideImages: 'Hide existing images',
  richSelectedImage: (label) => `Selected image: ${label}`,
  richNoImageSelected: 'No image selected yet.',
  richInsert: 'Insert',
  richSave: 'Save',
  richNoImages: 'No images in the library yet.',
  richImagesLoading: 'Loading images…',
  richUploading: 'Uploading…',
  richImageLabel: 'Image',
  richImageDescription: (alt) => `Description: ${alt}`,
  richImageDecorative: 'Decorative',
  richImageNoDescription: 'No description yet',
  richImageUnavailable: 'Image unavailable (deleted or not accessible)',
  richImageLoading: 'Loading image…',
  richPreserved: (type) => `Preserved content: ${type}`,
  richPreservedHint:
    'This block was not created by this editor and is kept exactly as stored. Move or remove it here, or change it with Edit as JSON.',
  richPreservedSelected: (type) => `Preserved block "${type}" selected.`,
  richImageSelected: (label) => `Image ${label} selected.`,
  richAltRequired: 'Describe the image or mark it as decorative.',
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
  hiddenFieldError: (label, message) =>
    `«${label}» está oculto por el valor de otro campo, pero tiene un problema que impide guardar: ${message} Cambia el campo que lo controla para mostrarlo.`,
  openShort: 'Abrir',
  openRelation: (label, field) => `Abrir ${label} (${field}) en una pestaña nueva`,
  unavailableDocument: 'Documento no disponible',
  previewButton: 'Vista previa',
  previewTitle: 'Vista previa',
  previewRefresh: 'Actualizar vista previa',
  previewClose: 'Volver a editar',
  previewNotice:
    'Así devolvería ForgeCMS este contenido con tus cambios sin guardar, para tu cuenta. No se guarda ni se publica, y no es el aspecto de tu sitio web.',
  previewLoading: 'Cargando vista previa…',
  previewReady: 'Vista previa actualizada.',
  previewFailed: 'No se pudo cargar la vista previa.',
  previewErrorKept:
    'Tus cambios en el editor no se han tocado. Puedes actualizar la vista previa o volver a editar.',
  previewEmptyValue: 'Vacío',
  previewNothing: 'No hay nada que mostrar.',
  previewNo: 'No',
  previewBlockLabel: (index, label) => `${label} ${index}`,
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
  filtersButton: 'Filtros',
  viewDismissShort: 'Cerrar',
  filtersHeading: 'Filtrar documentos',
  filtersCount: (count) => `Filtros (${count})`,
  filterField: 'Campo',
  filterOperator: 'Condición',
  filterValue: 'Valor',
  filterAdd: 'Añadir filtro',
  filterClearAll: 'Quitar filtros',
  filterNone: 'Sin filtros aplicados.',
  filterInvalid: 'Introduce un valor válido para este campo.',
  filterLimit: (max) => `Se pueden aplicar como máximo ${max} filtros.`,
  filterRemove: (description) => `Quitar filtro: ${description}`,
  filterDescribe: (field, operator, value) => `${field} ${operator} ${value}`,
  filterOperatorLabel: (operator, kind) => {
    const date = kind === 'date';
    switch (operator) {
      case 'contains':
        return 'contiene';
      case 'eq':
        return 'es';
      case 'gt':
        return date ? 'es posterior a' : 'es mayor que';
      case 'gte':
        return date ? 'es el mismo día o posterior a' : 'es al menos';
      case 'lt':
        return date ? 'es anterior a' : 'es menor que';
      case 'lte':
        return date ? 'es el mismo día o anterior a' : 'es como máximo';
      default:
        return operator;
    }
  },
  filterBoolTrue: 'Sí',
  filterBoolFalse: 'No',
  filterNoMatches: 'Ningún documento coincide con estos filtros.',
  filterNoMatchesHint: 'Cambia o quita los filtros para ver más documentos.',
  filterSearchOnly: 'Búsqueda',
  columnsButton: 'Columnas',
  columnsHeading: 'Columnas visibles',
  columnsReset: 'Restaurar columnas predeterminadas',
  columnsHint: 'Se guarda solo en este navegador.',
  viewsButton: 'Vistas',
  viewsHeading: 'Vistas guardadas',
  viewsNone: 'Aún no hay vistas guardadas.',
  viewsSaveCurrent: 'Guardar vista actual',
  viewName: 'Nombre de la vista',
  viewSave: 'Guardar vista',
  viewUpdate: 'Actualizar con la actual',
  viewRename: 'Renombrar',
  viewDelete: 'Eliminar',
  viewApply: (name) => `Aplicar la vista ${name}`,
  viewDefaults: 'Restaurar vista predeterminada',
  viewLocalNotice:
    'Las vistas se guardan solo en este navegador. No se comparten ni se sincronizan.',
  viewNameRequired: 'Escribe un nombre para la vista.',
  viewLimit: (max) => `Puedes guardar como máximo ${max} vistas.`,
  viewSavedAnnounce: (name) => `Vista ${name} guardada.`,
  viewDeletedAnnounce: (name) => `Vista ${name} eliminada.`,
  viewActiveNamed: (name) => `Vista: ${name}`,
  bulkSelectRow: (label) => `Seleccionar ${label}`,
  bulkSelectAll: 'Seleccionar todas las filas de esta página',
  bulkSelected: (count) =>
    count === 1 ? '1 documento seleccionado' : `${count} documentos seleccionados`,
  bulkClear: 'Borrar selección',
  bulkPublish: 'Publicar selección',
  bulkUnpublish: 'Despublicar selección',
  bulkConfirmTitle: (action) =>
    action === 'publish'
      ? '¿Publicar los documentos seleccionados?'
      : '¿Despublicar los documentos seleccionados?',
  bulkConfirmMessage: (action, count, skipped) =>
    `¿${action === 'publish' ? 'Publicar' : 'Despublicar'} ${count} ${count === 1 ? 'documento' : 'documentos'}?` +
    (skipped > 0
      ? ` ${skipped} que ya ${skipped === 1 ? 'está' : 'están'} en ${action === 'publish' ? 'publicado' : 'borrador'} se dejará${skipped === 1 ? '' : 'n'} como ${skipped === 1 ? 'está' : 'están'}.`
      : ''),
  bulkConfirmNotAtomic:
    'Cada documento se cambia por separado. Si alguno falla, los demás quedan cambiados: verás exactamente cuáles.',
  bulkRunning: (done, total) => `Trabajando… ${done} de ${total}`,
  bulkCancel: 'Detener',
  bulkResult: (ok, conflicts, forbidden, failed, cancelled) => {
    const parts = [`${ok} cambiados`];
    if (conflicts > 0)
      parts.push(`${conflicts} sin cambios porque se editaron después de cargar la lista`);
    if (forbidden > 0) parts.push(`${forbidden} sin permiso`);
    if (failed > 0) parts.push(`${failed} con error`);
    if (cancelled > 0) parts.push(`${cancelled} sin intentar`);
    return parts.join(', ') + '.';
  },
  bulkRetry: 'Reintentar los fallidos',
  bulkItemConflict: 'se editó después de cargar la lista; sin cambios',
  bulkItemForbidden: 'no tienes permiso para cambiar este documento',
  bulkDismiss: 'Cerrar',
  bulkTooMany: (max) => `Solo puedes actuar sobre ${max} documentos a la vez.`,
  bulkNothingToDo: 'Nada que cambiar: los documentos seleccionados ya tienen ese estado.',
  historyButton: 'Historial',
  historyTitle: 'Historial de versiones',
  historyLoading: 'Cargando historial…',
  historyEmpty: 'Aún no hay versiones anteriores.',
  historyUnavailable: 'El historial de versiones no está disponible para este documento.',
  historyVersion: (number) => `Versión ${number}`,
  historyCurrent: 'Última',
  historyAutosave: 'Autoguardado',
  historyBy: (actor) => `por ${actor}`,
  historyCompareWithCurrent: (number) => `Comparar la versión ${number} con el documento actual`,
  historyCompareFrom: 'Versión anterior',
  historyCompareTo: 'Comparar con',
  historyCurrentOption: 'Documento actual',
  historyClose: 'Cerrar historial',
  historyUnsavedNotice:
    'Hay cambios sin guardar en el formulario. Restaurar no los usa y los conserva hasta que los descartes.',
  historyRichtextNote: 'El texto enriquecido se compara como texto plano.',
  diffAdded: 'Añadido',
  diffRemoved: 'Eliminado',
  diffChanged: 'Modificado',
  diffUnchanged: (count) => (count === 1 ? '1 campo sin cambios' : `${count} campos sin cambios`),
  diffNoChanges: 'Estas dos versiones son idénticas.',
  diffNoValue: 'vacío',
  diffOrphan: 'ya no está en el esquema',
  diffSummary: (changes) => (changes === 1 ? '1 diferencia' : `${changes} diferencias`),
  restoreButton: 'Restaurar esta versión',
  restoreTitle: (number) => `¿Restaurar la versión ${number}?`,
  restoreMessage: (number) =>
    `El documento pasará a coincidir con la versión ${number} y se registrará una versión nueva. Lo que esté sin guardar en el formulario abierto seguirá sin guardar hasta que lo descartes.`,
  restoreConfirm: 'Restaurar',
  restoreSuccess: (number) => `Versión ${number} restaurada.`,
  restoreConflict:
    'El documento cambió desde que se cargó, así que no se restauró nada. Recárgalo e inténtalo de nuevo.',
  restoreFailed: 'No se pudo restaurar la versión.',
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
    const n = /-?\d+(?:\.\d+)?/.exec(rest)?.[0] ?? '';
    const locale = /^Field "[^"]*" locale "([^"]*)"/.exec(message)?.[1];
    if (locale !== undefined) return `Revisa la traducción "${locale}": el valor no es válido.`;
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
      case 'type_decimal':
        return `Introduce un importe con punto decimal, sin espacios ni comas, como ${n}.`;
      case 'decimal_scale':
        return `Escribe como máximo ${n} decimales.`;
      case 'decimal_precision':
        return `Escribe como máximo ${n} cifras antes del punto.`;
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
  fieldLanguage: (label) => `Idioma de ${label}`,
  selectOption: 'Selecciona…',
  decimalHint: (scale, currency) =>
    `${currency ? `Importe en ${currency}. ` : ''}${
      scale === 0 ? 'Número entero.' : `Usa punto decimal, con ${scale} decimales como máximo.`
    }`,
  errAuth: 'No has iniciado sesión o tu sesión ha caducado. Vuelve a iniciar sesión.',
  errNetwork: 'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.',
  errAborted: 'La solicitud se canceló.',
  errInvalidResponse: 'El servidor envió una respuesta inesperada. Inténtalo de nuevo.',
  errForbidden: 'No tienes permiso para hacer esto.',
  errAuthManaged: 'Las cuentas se crean, editan y eliminan en la página Usuarios, no aquí.',
  authManagedNotice:
    'Esta lista es de solo lectura. Las cuentas se crean, editan y eliminan en la página Usuarios.',
  authManagedLink: 'Ir a Usuarios',
  uploadFileLabel: 'Archivo',
  uploadFileRequired: 'Elige un archivo para subir.',
  uploadFileHint:
    'Si es una imagen, descríbela en el texto alternativo de abajo: es lo que oye quien no puede verla.',
  altAsk: (name) => `Describe ${name} para quien no puede verla.`,
  altSave: 'Guardar descripción',
  altLater: 'Más tarde',
  altSaved: 'Descripción guardada.',
  altRequired: 'Escribe una descripción.',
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
  navMedia: 'Medios',
  navApiKeys: 'Claves de API',
  navSettings: 'Ajustes',
  mediaPageTitle: 'Medios',
  mediaPageSubtitle: 'Archivos guardados en tus colecciones de subida.',
  mediaUnavailableTitle: 'Biblioteca de medios no disponible',
  mediaUnavailableBody:
    'Este sitio no tiene ninguna colección de subida, así que no hay archivos que gestionar.',
  mediaCollectionLabel: 'Colección',
  mediaSearchLabel: 'Buscar archivos por nombre',
  mediaSearchPlaceholder: 'Buscar por nombre de archivo…',
  mediaTypeLabel: 'Tipo de archivo',
  mediaTypeAll: 'Todos los tipos',
  mediaTypeImages: 'Imágenes',
  mediaViewLabel: 'Vista',
  mediaPagination: 'Páginas de medios',
  mediaViewGrid: 'Cuadrícula',
  mediaViewList: 'Lista',
  mediaUploadFile: 'Subir archivo',
  mediaUploadingFile: (name) => `Subiendo ${name}…`,
  mediaUploaded: (name) => `${name} se ha subido.`,
  mediaUploadFailed: (name, reason) => `No se pudo subir ${name}. ${reason}`,
  mediaCount: (total) => `${total} ${total === 1 ? 'archivo' : 'archivos'}`,
  mediaEmpty: 'Aún no hay archivos.',
  mediaEmptySearch: 'Ningún archivo coincide con la búsqueda.',
  mediaCouldntLoad: 'No se pudieron cargar los archivos.',
  mediaOpenFile: (name) => `Detalles de ${name}`,
  mediaDetailsTitle: 'Detalles del archivo',
  mediaFilename: 'Nombre del archivo',
  mediaFileType: 'Tipo',
  mediaFileSize: 'Tamaño',
  mediaFileAdded: 'Añadido',
  mediaUnknown: 'Desconocido',
  mediaPreviewOf: (name) => `Vista previa de ${name}`,
  mediaNoPreview: 'No hay vista previa para este tipo de archivo.',
  mediaOpenFileLink: 'Abrir archivo',
  mediaClose: 'Cerrar',
  mediaDelete: 'Eliminar archivo',
  mediaDeleteTitle: '¿Eliminar este archivo?',
  mediaDeleteMessage: (name) =>
    `«${name}» se eliminará de forma permanente. Si otro contenido aún lo usa, puede que se rechace.`,
  mediaDeleted: (name) => `${name} eliminado.`,
  apiKeysTitle: 'Claves de API',
  apiKeysSubtitle: 'Credenciales para máquinas e integraciones.',
  apiKeysUnavailableTitle: 'Claves de API no disponibles',
  apiKeysUnavailableBody: 'La gestión de claves de API no está activada en este servidor.',
  apiKeysAdminOnly: 'Solo los administradores pueden gestionar las claves de API.',
  apiKeysCouldntLoad: 'No se pudieron cargar las claves de API.',
  apiKeysEmpty: 'Aún no hay claves de API.',
  apiKeysTable: 'Claves de API',
  apiKeyCreate: 'Crear clave',
  apiKeyCreateTitle: 'Crear clave de API',
  apiKeyCreating: 'Creando…',
  apiKeyName: 'Nombre',
  apiKeyNameHint: 'Una etiqueta que indique para qué sirve la clave.',
  apiKeyScopes: 'Ámbitos',
  apiKeyScopesNone: 'Este sitio no define ámbitos, así que la clave no tendrá ninguno.',
  apiKeyScopesNote:
    'Un ámbito solo limita el acceso donde las reglas de acceso de tu sitio lo comprueban.',
  apiKeyExpires: 'Caduca (opcional)',
  apiKeyExpiryPast: 'Elige una fecha futura.',
  apiKeyNameRequired: 'Introduce un nombre.',
  apiKeySecretTitle: 'Copia tu nueva clave',
  apiKeySecretWarning:
    'Esta es la única vez que se muestra la clave. No se puede recuperar al salir de esta pantalla: guárdala en un lugar seguro.',
  apiKeySecretLabel: 'Nueva clave de API',
  apiKeyCopy: 'Copiar clave',
  apiKeyCopied: 'Clave copiada al portapapeles.',
  apiKeyCopyFailed: 'No se pudo copiar automáticamente. Selecciona la clave y cópiala tú.',
  apiKeyDone: 'He guardado la clave',
  apiKeyPrefix: 'Identificador',
  apiKeyCreated: 'Creada',
  apiKeyLastUsed: 'Último uso',
  apiKeyNeverUsed: 'Sin usar',
  apiKeyNoScopes: 'Sin ámbitos',
  apiKeyNoExpiry: 'Sin caducidad',
  apiKeyStatus: 'Estado',
  apiKeyActive: 'Activa',
  apiKeyExpired: 'Caducada',
  apiKeyRevokedState: 'Revocada',
  apiKeyRevoke: (name) => `Revocar ${name}`,
  apiKeyRevokeTitle: '¿Revocar esta clave?',
  apiKeyRevokeMessage: (name) =>
    `Todo lo que use «${name}» dejará de funcionar de inmediato. No se puede deshacer.`,
  apiKeyRevokeConfirm: 'Revocar clave',
  apiKeyRevokedAnnounce: (name) => `${name} revocada.`,
  apiKeyDelete: (name) => `Eliminar ${name}`,
  apiKeyDeleteTitle: '¿Eliminar el registro de esta clave?',
  apiKeyDeleteMessage: (name) => `El registro de «${name}» se eliminará de forma permanente.`,
  settingsTitle: 'Ajustes',
  settingsSubtitle: 'Valores del sitio que leen tus páginas.',
  settingsUnavailableTitle: 'Ajustes no disponibles',
  settingsUnavailableBody: 'No hay ningún grupo de ajustes configurado en este panel.',
  settingsCouldntLoad: 'No se pudieron cargar los ajustes.',
  settingsSave: 'Guardar ajustes',
  settingsSaved: 'Ajustes guardados.',
  settingsSaveFailed: 'No se pudieron guardar los ajustes. Tus cambios siguen aquí.',
  settingsNotConfigured: 'Aún no se ha guardado nada. Al guardar se crean los ajustes.',
  richTextDefault: 'Texto enriquecido',
  richParagraph: 'Párrafo',
  richHeading: 'Encabezado',
  richQuote: 'Cita',
  richBlockName: (label, position, total) => `${label}, bloque ${position} de ${total}`,
  richTypeOf: (name) => `Tipo de ${name}`,
  richTextOf: (name) => `Texto de ${name}`,
  richNoContent: 'Aún no hay contenido.',
  richJsonNote:
    'Este valor no es un documento de texto enriquecido que el editor pueda abrir, así que se muestra como JSON.',
  richToolbar: (label) => `Formato de ${label}`,
  richBlockType: 'Estilo de texto',
  richHeadingLevel: (level) => `Encabezado ${level}`,
  richMixed: 'Mixto',
  richBold: 'Negrita',
  richItalic: 'Cursiva',
  richUnderline: 'Subrayado',
  richCode: 'Código en línea',
  richLink: 'Enlace',
  richBulletList: 'Lista con viñetas',
  richNumberList: 'Lista numerada',
  richIndent: 'Aumentar sangría del elemento',
  richOutdent: 'Reducir sangría del elemento',
  richClear: 'Quitar formato',
  richUndo: 'Deshacer',
  richRedo: 'Rehacer',
  richInsertImage: 'Insertar imagen',
  richEditImage: 'Editar imagen',
  richMoveUp: 'Subir bloque',
  richMoveDown: 'Bajar bloque',
  richRemoveBlock: 'Eliminar el bloque seleccionado',
  richKeyboardHint:
    'Atajos: Ctrl+B negrita, Ctrl+I cursiva, Ctrl+U subrayado, Ctrl+K enlace, Ctrl+Z deshacer (Cmd en Mac). Mayús+Intro añade un salto de línea. Dentro de una lista, Tab y Mayús+Tab cambian la sangría. Alt+F10 lleva a la barra de herramientas.',
  richLoading: 'Cargando el editor…',
  richLoadFailed: 'No se pudo cargar el editor. Puedes seguir editando este contenido como JSON.',
  richEditJson: 'Editar como JSON',
  richUseEditor: 'Usar el editor de texto enriquecido',
  richJsonNotDocument:
    'Este JSON no es un documento de texto enriquecido, así que solo se puede editar como JSON.',
  richLinkInsert: 'Insertar enlace',
  richLinkEdit: 'Editar enlace',
  richLinkUrl: 'Dirección del enlace',
  richLinkText: 'Texto del enlace',
  richLinkHint: 'Usa https://, mailto:, tel: o una ruta como /contacto.',
  richLinkNewTab: 'Abrir en una pestaña nueva',
  richLinkErrors: {
    empty: 'Escribe la dirección del enlace.',
    unsafe_scheme: 'Este tipo de enlace no está permitido. Usa https://, mailto: o tel:.',
    invalid: 'La dirección del enlace no es válida.',
    relative_not_allowed: 'Usa una dirección completa que empiece por https://.'
  },
  richApply: 'Aplicar',
  richCancel: 'Cancelar',
  richRemoveLink: 'Quitar enlace',
  richImageInsertTitle: 'Insertar imagen',
  richImageEditTitle: 'Editar imagen',
  richAlt: 'Texto alternativo',
  richAltHint:
    'Describe lo que muestra la imagen para quien no puede verla. Déjalo vacío solo si la imagen es decorativa.',
  richDecorative: 'Imagen decorativa (no necesita descripción)',
  richUploadImage: 'Subir una imagen',
  richChooseImage: 'Elegir una imagen existente',
  richHideImages: 'Ocultar imágenes existentes',
  richSelectedImage: (label) => `Imagen seleccionada: ${label}`,
  richNoImageSelected: 'Todavía no has elegido una imagen.',
  richInsert: 'Insertar',
  richSave: 'Guardar',
  richNoImages: 'Todavía no hay imágenes en la biblioteca.',
  richImagesLoading: 'Cargando imágenes…',
  richUploading: 'Subiendo…',
  richImageLabel: 'Imagen',
  richImageDescription: (alt) => `Descripción: ${alt}`,
  richImageDecorative: 'Decorativa',
  richImageNoDescription: 'Sin descripción todavía',
  richImageUnavailable: 'Imagen no disponible (eliminada o sin acceso)',
  richImageLoading: 'Cargando imagen…',
  richPreserved: (type) => `Contenido conservado: ${type}`,
  richPreservedHint:
    'Este bloque no se creó con este editor y se conserva tal como está guardado. Muévelo o elimínalo aquí, o cámbialo con Editar como JSON.',
  richPreservedSelected: (type) => `Bloque conservado "${type}" seleccionado.`,
  richImageSelected: (label) => `Imagen ${label} seleccionada.`,
  richAltRequired: 'Describe la imagen o márcala como decorativa.',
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
