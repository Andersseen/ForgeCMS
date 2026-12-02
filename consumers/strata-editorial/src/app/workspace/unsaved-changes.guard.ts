import type { CanDeactivateFn } from '@angular/router';

import type { PostEditor } from './post-editor';

/** Leaving the editor with edits the server has not accepted asks first. Routed components expose `editor`. */
export const unsavedChangesGuard: CanDeactivateFn<{ editor?: () => PostEditor | undefined }> = (
  page
) => {
  const editor = page.editor?.();
  return !editor?.hasUnsavedChanges() || confirm('Discard unsaved changes?');
};
