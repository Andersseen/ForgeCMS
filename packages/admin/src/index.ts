export {
  DEFAULT_ADMIN_NAV,
  type ForgeAdminConfig,
  type ForgeAdminEditorOptions,
  type ForgeAdminEditorWidth,
  type ForgeAdminNavGroup,
  type ForgeAdminNavIcon,
  type ForgeAdminNavItem
} from './config.js';
export { ForgeAdminLayoutComponent } from './layout.component.js';
export {
  ForgeCollectionListComponent,
  type SortRequest,
  type StatusChangeRequest
} from './collection-list.component.js';
export { ForgeCollectionFormComponent } from './collection-form.component.js';
export { ForgeFieldControlComponent } from './field-control.component.js';
export { ForgeCollectionsIndexComponent } from './collections-index.component.js';
export { ForgeCollectionWorkspaceComponent } from './collection-workspace.component.js';
export {
  ForgeDocumentEditorComponent,
  canDeactivateForgeDocumentEditor
} from './document-editor.component.js';
export { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
export { forgeAdminContentRoutes, type ForgeAdminContentRoutesOptions } from './content-routes.js';
// Editorial workspace (spec 117)
export {
  FORGE_ADMIN_LIST_CONFIG,
  type ForgeListColumn,
  type ForgeListConfig,
  type ForgeListConfigMap
} from './list-columns.js';
export { ForgeDocumentHistoryComponent } from './document-history.component.js';
export { diffVersions, type DiffKind, type DiffRow } from './version-diff.js';
export {
  buildListQuery,
  findSearchableField,
  pageAfterDelete,
  visibleCollections,
  type WorkspaceQueryState
} from './content-query.js';
export { describeAdminError, describeSessionError } from './admin-error.js';
export { ForgeRelationPickerComponent } from './relation-picker.component.js';
export { ForgeUploadPickerComponent } from './upload-picker.component.js';
export { ForgeRichTextEditorComponent } from './richtext-editor.component.js';
export { toCellView, type CellView } from './cell-value.js';
export { normaliseReferences } from './references.js';
export {
  documentLabel,
  documentImageUrl,
  richTextToPlainText,
  shortId,
  truncate
} from './document-label.js';
export { PageHeaderComponent } from './page-header.component.js';
export { LoadingStateComponent } from './loading-state.component.js';
export { ErrorStateComponent } from './error-state.component.js';
export { EmptyStateComponent } from './empty-state.component.js';

// Auth experience (spec 054)
export { ForgeSignInComponent } from './signin.component.js';
export type { AdminAuthLocale } from './auth-messages.js';
// Unified admin messages (spec 113)
export {
  ForgeAdminI18n,
  ADMIN_MESSAGES,
  FORGE_ADMIN_I18N_OPTIONS,
  provideForgeAdminI18n,
  resolveAdminMessages,
  type AdminLocale,
  type AdminMessages,
  type ForgeAdminI18nOptions
} from './admin-i18n.js';
export { ForgeSignUpComponent } from './signup.component.js';
export { ForgeUsersWorkspaceComponent } from './users-workspace.component.js';
export { forgeAdminAuthRoutes, type ForgeAdminAuthRoutesOptions } from './auth-routes.js';

// Forge Analytics (spec 057) — experimental, opt-in
export { ForgeAnalyticsDashboardComponent } from './analytics-dashboard.component.js';
export { forgeAdminAnalyticsRoutes } from './analytics-routes.js';

// Media, API keys and settings (spec 116) — optional, lazy, host-mounted
export { forgeAdminMediaRoutes, type ForgeMediaRouteOptions } from './media-routes.js';
export { forgeAdminApiKeyRoutes, type ForgeApiKeyRouteOptions } from './api-keys-routes.js';
export { forgeAdminSettingsRoutes, type ForgeSettingsRouteOptions } from './settings-routes.js';
export { forgeAdminPlatformNav, type ForgeAdminPlatformNavOptions } from './platform-nav.js';
export { ForgeMediaLibraryComponent, formatFileSize } from './media-library.component.js';
export { ForgeApiKeysComponent, apiKeyState, type ApiKeyState } from './api-keys.component.js';
export { ForgeSettingsComponent, canDeactivateForgeSettings } from './settings.component.js';

// Reusable dashboard and capability-aware navigation (spec 115)
export { ForgeAdminDashboardComponent } from './dashboard.component.js';
export { forgeAdminDashboardRoutes } from './dashboard-routes.js';
export { loadDashboardSummary } from './dashboard-summary.js';
export type { DashboardSummary, CollectionSummary } from './dashboard-summary.js';
export { mountedAdminDestinations, type MountedAdminDestinations } from './mounted-routes.js';

export { FORGE_ADMIN_PREVIEW, type ForgeAdminPreviewConfig } from './document-preview.js';
