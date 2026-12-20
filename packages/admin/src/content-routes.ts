import type { Routes } from '@angular/router';
import { ForgeCollectionsIndexComponent } from './collections-index.component.js';
import { ForgeCollectionWorkspaceComponent } from './collection-workspace.component.js';
import {
  ForgeDocumentEditorComponent,
  canDeactivateForgeDocumentEditor
} from './document-editor.component.js';
import { ForgeContentRefresh } from './content-refresh.js';
import { FORGE_ADMIN_LIST_CONFIG, type ForgeListConfigMap } from './list-columns.js';
import { FORGE_ADMIN_PREVIEW, type ForgeAdminPreviewConfig } from './document-preview.js';

export interface ForgeAdminContentRoutesOptions {
  /**
   * Per-collection list presentation (spec 117), keyed by slug: visible columns, order, labels and a
   * default sort. Opt-in — a collection without an entry keeps the default table.
   */
  lists?: ForgeListConfigMap;
  /**
   * Adds a **Preview** action to the document editor (spec 118): the editor's *unsaved* values are sent to the
   * existing preview endpoint and shown in a dialog — nothing is saved or published. `true` uses the built-in
   * structured view; an object may register host-specific renderers per collection. Off by default.
   */
  preview?: boolean | ForgeAdminPreviewConfig;
}

/**
 * The generic content-CRUD route subtree: a collections index, and per-collection workspace with a
 * create/edit overlay. Nest it under whatever a host already mounts its admin layout at:
 *
 * ```ts
 * {
 *   path: 'admin',
 *   component: ForgeAdminLayoutComponent,
 *   children: [...forgeAdminContentRoutes(), ...appSpecificRoutes]
 * }
 * ```
 *
 * No `basePath` option — Angular's own route nesting already supplies that. This does not include
 * the layout route, dashboard, media, users, settings, or API pages; those stay the host's own
 * (spec 052 non-goals).
 */
export function forgeAdminContentRoutes(options: ForgeAdminContentRoutesOptions = {}): Routes {
  return [
    { path: 'collections', component: ForgeCollectionsIndexComponent },
    {
      path: 'collections/:collection',
      component: ForgeCollectionWorkspaceComponent,
      providers: [
        ForgeContentRefresh,
        ...(options.preview !== undefined && options.preview !== false
          ? [
              {
                provide: FORGE_ADMIN_PREVIEW,
                useValue: options.preview === true ? {} : options.preview
              }
            ]
          : []),
        ...(options.lists !== undefined
          ? [{ provide: FORGE_ADMIN_LIST_CONFIG, useValue: options.lists }]
          : [])
      ],
      children: [
        {
          path: 'new',
          component: ForgeDocumentEditorComponent,
          canDeactivate: [canDeactivateForgeDocumentEditor]
        },
        {
          path: ':id',
          component: ForgeDocumentEditorComponent,
          canDeactivate: [canDeactivateForgeDocumentEditor]
        }
      ]
    }
  ];
}
