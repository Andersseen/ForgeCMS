import { InjectionToken, type Type } from '@angular/core';

/**
 * Opt-in editor preview (spec 118), enabled with `forgeAdminContentRoutes({ preview: … })`.
 *
 * The preview is a rendering of **ForgeCMS data** as the server would return it for the signed-in
 * caller after the unsaved changes — not a pixel-perfect rendering of any website, and never a public
 * URL. Nothing is stored; unsaved drafts are not exposed anywhere but this dialog.
 */
export interface ForgeAdminPreviewConfig {
  /**
   * Host-specific rendering per collection slug. Each value is a standalone Angular component declaring two
   * signal inputs, `document` (the server's preview document, `Record<string, unknown>`) and `collection`
   * (the `CollectionMeta`). It is rendered through Angular's normal component pipeline: templates are
   * compiled and sanitised by Angular, never evaluated from stored strings. Without an entry the built-in
   * structured view is used.
   */
  renderers?: Readonly<Record<string, Type<unknown>>>;
}

export const FORGE_ADMIN_PREVIEW = new InjectionToken<ForgeAdminPreviewConfig>(
  'FORGE_ADMIN_PREVIEW'
);
