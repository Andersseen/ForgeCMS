import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  StrataDocumentLink,
  StrataDocumentNavigator
} from '@strata-sc/server-components/navigation';

import { editorialApi } from '../workspace/editorial-api';
import type { WorkspacePost } from '../workspace/editorial-api';

/**
 * The protected editorial workspace: a CONVENTIONAL Angular route (an interactive list, no Server Component).
 * What it shows is decided by ForgeCMS's read rule on the server; button visibility is only a hint, every
 * action is re-authorized by the Local API.
 */
@Component({
  selector: 'app-workspace-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StrataDocumentLink],
  template: `
    <main id="workspace">
      <header class="bar">
        <h1>Editorial workspace</h1>
        <nav aria-label="Workspace">
          <a routerLink="/workspace/new" data-new-post>New draft</a>
          <a [strataDocumentLink]="'/'">Public site</a>
          <button type="button" data-sign-out (click)="signOut()">Sign out</button>
        </nav>
      </header>
      <form role="search" (submit)="$event.preventDefault(); load(q.value, status.value)">
        <label>Search <input #q name="q" type="search" data-search /></label>
        <label
          >Status
          <select #status name="status" data-filter (change)="load(q.value, status.value)">
            <option value="">All</option>
            <option value="draft">Drafts</option>
            <option value="published">Published</option>
          </select>
        </label>
        <button type="submit">Search</button>
      </form>
      <output data-workspace-message aria-live="polite">{{ message() }}</output>
      @switch (state()) {
        @case ('loading') {
          <p data-workspace-loading>Loading…</p>
        }
        @case ('signed-out') {
          <p data-signed-out>
            You are not signed in.
            <a routerLink="/login" [queryParams]="{ returnTo: '/workspace' }">Sign in</a>
          </p>
        }
        @case ('error') {
          <p data-workspace-error role="alert">
            The workspace is unavailable. Nothing was changed.
          </p>
        }
        @default {
          <ul data-workspace-list>
            @for (post of posts(); track post.id) {
              <li [attr.data-post]="post.slug">
                <strong>{{ post.title }}</strong>
                <span class="state" [attr.data-state]="post.status">{{
                  post.status === 'published' ? 'Published' : 'Draft'
                }}</span>
                <span> by {{ post.byline }}</span>
                @if (post.canChangeStatus) {
                  <a [routerLink]="['/workspace', post.id]" data-edit>Edit</a>
                }
                <a [strataDocumentLink]="['/posts', post.slug]" data-preview>{{
                  post.status === 'published' ? 'View' : 'Preview'
                }}</a>
                @if (post.canDelete) {
                  @if (confirming() === post.id) {
                    <button type="button" data-delete-confirm (click)="remove(post)">
                      Confirm delete "{{ post.title }}"
                    </button>
                    <button type="button" (click)="confirming.set(null)">Cancel</button>
                  } @else {
                    <button type="button" data-delete (click)="confirming.set(post.id)">
                      Delete
                    </button>
                  }
                }
              </li>
            } @empty {
              <li data-empty>No posts match. <a routerLink="/workspace/new">Start a draft</a>.</li>
            }
          </ul>
        }
      }
    </main>
  `
})
export default class WorkspacePage {
  private readonly navigator = inject(StrataDocumentNavigator);
  protected readonly posts = signal<readonly WorkspacePost[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'signed-out' | 'error'>('loading');
  protected readonly message = signal('');
  protected readonly confirming = signal<string | null>(null);

  constructor() {
    afterNextRender(() => void this.load('', ''));
  }

  protected async load(q: string, status: string): Promise<void> {
    const result = await editorialApi.workspace(q, status);
    if (result.ok) {
      this.posts.set(result.data);
      this.state.set('ready');
    } else this.state.set(result.status === 401 ? 'signed-out' : 'error');
  }

  protected async remove(post: WorkspacePost): Promise<void> {
    this.confirming.set(null);
    const result = await editorialApi.remove(post.id);
    if (result.ok) {
      this.posts.update((list) => list.filter((p) => p.id !== post.id));
      this.message.set(`Deleted "${post.title}".`);
    } else this.message.set(`Could not delete (${result.status}). Nothing was changed.`);
  }

  protected async signOut(): Promise<void> {
    await editorialApi.signOut();
    this.navigator.navigate('/');
  }
}
