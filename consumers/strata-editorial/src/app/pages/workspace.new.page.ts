import { ChangeDetectionStrategy, Component, viewChild } from '@angular/core';
import { defineRouteMeta } from '@analogjs/router';

import { PostEditor } from '../workspace/post-editor';
import { unsavedChangesGuard } from '../workspace/unsaved-changes.guard';

export const routeMeta = defineRouteMeta({ canDeactivate: [unsavedChangesGuard] });

@Component({
  selector: 'app-new-post-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PostEditor],
  template: `<post-editor />`
})
export default class NewPostPage {
  readonly editor = viewChild(PostEditor);
}
