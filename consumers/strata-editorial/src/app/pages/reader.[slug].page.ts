import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { StrataDocumentLink } from '@strata-sc/server-components/navigation';

import { ReadingSizeIsland } from '../posts/reading-size.island';
import { ReviewStatusIsland } from '../posts/review-status.island';

interface ReaderPost {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly paragraphs: readonly string[];
  readonly status: 'draft' | 'published';
  readonly byline: string;
  readonly canChangeStatus: boolean;
}

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'found'; readonly post: ReaderPost }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'error' };

/**
 * The CONVENTIONAL twin of `/posts/:slug`: the same article, the same two interactive components and the same
 * markup, built the way this application builds its other conventional pages (browser-owned; the post is read
 * from the Strata controller after hydration). It exists so `pnpm qualify:performance` compares two
 * implementations of ONE journey instead of two different pages. Access is decided by the same ForgeCMS rules
 * as the Server Component route (`EditorialService.readBySlug`), and it serves PUBLISHED posts only: a draft is
 * rendered by the Server Component route alone, so nothing about drafts ships in this page's browser code.
 */
@Component({
  selector: 'app-reader-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadingSizeIsland, ReviewStatusIsland, StrataDocumentLink],
  template: `
    <nav class="crumbs"><a [strataDocumentLink]="'/'" data-home-link>← Editorial desk</a></nav>
    @switch (state().kind) {
      @case ('found') {
        @if (found(); as view) {
          <article id="post" [attr.data-post-status]="view.post.status">
            <header>
              <h1>{{ view.post.title }}</h1>
              <p class="byline" data-byline>By {{ view.post.byline }}</p>
              @if (view.post.summary) {
                <p class="summary">{{ view.post.summary }}</p>
              }
            </header>
            @for (paragraph of view.post.paragraphs; track $index) {
              <p>{{ paragraph }}</p>
            }
            <aside class="tools">
              <reading-size-island [articleTitle]="view.post.title" />
              @if (view.post.canChangeStatus) {
                <review-status-island [postId]="view.post.id" [initialStatus]="view.post.status" />
              }
            </aside>
          </article>
        }
      }
      @case ('not-found') {
        <main id="post-not-found">
          <h1>Post not found</h1>
          <p>This post does not exist or is not available to you.</p>
        </main>
      }
      @case ('error') {
        <main id="post-unavailable"><p>This post is unavailable right now.</p></main>
      }
      @default {
        <p data-reader-loading>Loading…</p>
      }
    }
  `
})
export default class ReaderPage {
  private readonly slug = inject(ActivatedRoute).snapshot.paramMap.get('slug') ?? '';
  protected readonly state = signal<State>({ kind: 'loading' });
  protected found(): Extract<State, { kind: 'found' }> | null {
    const state = this.state();
    return state.kind === 'found' ? state : null;
  }

  constructor() {
    afterNextRender(() => void this.load());
  }

  private async load(): Promise<void> {
    try {
      const response = await fetch(`/api/editorial/reader/${encodeURIComponent(this.slug)}`, {
        credentials: 'same-origin'
      });
      if (response.status === 404) return this.state.set({ kind: 'not-found' });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { data?: ReaderPost };
      this.state.set(body.data ? { kind: 'found', post: body.data } : { kind: 'not-found' });
    } catch {
      this.state.set({ kind: 'error' });
    }
  }
}
