import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { defineRouteMeta } from '@analogjs/router';
import { ActivatedRoute } from '@angular/router';

import { PostEditor } from '../workspace/post-editor';
import { unsavedChangesGuard } from '../workspace/unsaved-changes.guard';

export const routeMeta = defineRouteMeta({ canDeactivate: [unsavedChangesGuard] });

@Component({
  selector: 'app-edit-post-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PostEditor],
  template: `<post-editor [postId]="id" />`
})
export default class EditPostPage {
  readonly editor = viewChild(PostEditor);
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
}
