import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  afterNextRender,
  inject,
  input,
  signal
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Location } from '@angular/common';
import { RouterLink } from '@angular/router';

import { editorialApi } from './editorial-api';
import type { EditablePost } from './editorial-api';

/**
 * The content editor (typed reactive form) for a new or existing post. A failed save keeps every typed value;
 * server field errors are shown next to their field and the first one receives focus. Leaving with unsaved
 * changes asks first (`hasUnsavedChanges`, used by the route guard and `beforeunload`).
 */
@Component({
  selector: 'post-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main id="editor">
      <h1>{{ currentId() ? 'Edit post' : 'New draft' }}</h1>
      @if (loadError()) {
        <p role="alert" data-editor-error>
          {{ loadError() }} <a routerLink="/workspace">Back to the workspace</a>
        </p>
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()" novalidate>
          @if (formError()) {
            <p role="alert" data-form-error tabindex="-1" #summary>{{ formError() }}</p>
          }
          @if (stale()) {
            <div role="alert" data-conflict>
              <p>
                This post changed after you opened it, so your save was not applied. Your text is
                still here: copy what you need before loading the latest version.
              </p>
              <button type="button" data-reload-latest (click)="reloadLatest()">
                Discard my text and load the latest version
              </button>
            </div>
          }
          <label for="title">Title</label>
          <input
            id="title"
            formControlName="title"
            required
            [attr.aria-invalid]="invalid('title')"
            aria-describedby="title-error"
          />
          <p id="title-error" data-error="title">{{ errors()['title'] }}</p>

          <label for="slug">Slug (optional; generated from the title)</label>
          <input
            id="slug"
            formControlName="slug"
            [attr.aria-invalid]="invalid('slug')"
            aria-describedby="slug-error"
          />
          <p id="slug-error" data-error="slug">{{ errors()['slug'] }}</p>

          <label for="summary">Summary</label>
          <textarea id="summary" formControlName="summary" rows="2"></textarea>

          <label for="text">Content (blank line between paragraphs)</label>
          <textarea id="text" formControlName="text" rows="10"></textarea>

          <button type="submit" data-save [disabled]="pending()">
            {{ pending() ? 'Saving…' : 'Save' }}
          </button>
          <a routerLink="/workspace">Back to the workspace</a>
        </form>
        <output data-save-result aria-live="polite">{{ message() }}</output>
      }
    </main>
  `
})
export class PostEditor {
  readonly postId = input<string | null>(null);

  private readonly location = inject(Location);
  /** The id once the post exists (an input for edit routes; set after the first successful create). */
  private readonly currentId = signal<string | null>(null);
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    slug: new FormControl('', { nonNullable: true }),
    summary: new FormControl('', { nonNullable: true }),
    text: new FormControl('', { nonNullable: true })
  });
  protected readonly pending = signal(false);
  protected readonly message = signal('');
  protected readonly loadError = signal('');
  protected readonly formError = signal('');
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly stale = signal(false);
  /** The `updatedAt` the current form content is based on. */
  private revision = '';

  constructor() {
    afterNextRender(() => void this.load());
  }

  private async load(): Promise<void> {
    const id = this.postId();
    if (!id) return;
    this.currentId.set(id);
    const result = await editorialApi.read(id);
    if (!result.ok) {
      this.loadError.set(
        result.status === 401 ? 'Sign in to edit.' : 'This post cannot be edited.'
      );
      return;
    }
    this.fill(result.data);
  }

  /** Replaces the form only once the latest version has arrived: a failed read keeps the typed text. */
  protected async reloadLatest(): Promise<void> {
    const result = await editorialApi.read(this.currentId() ?? '');
    if (!result.ok) {
      this.formError.set('The latest version could not be loaded. Your text is kept; try again.');
      return;
    }
    this.stale.set(false);
    this.formError.set('');
    this.fill(result.data);
  }

  private fill(post: EditablePost): void {
    this.revision = post.updatedAt;
    this.form.reset({ title: post.title, slug: post.slug, summary: post.summary, text: post.text });
  }

  protected invalid(field: string): 'true' | null {
    return this.errors()[field] ? 'true' : null;
  }

  /** True while there are edits the server has not accepted. */
  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.pending();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnOnLeave(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected async save(): Promise<void> {
    if (this.pending()) return; // one submit = one request
    this.errors.set({});
    this.formError.set('');
    this.stale.set(false);
    if (this.form.controls.title.value.trim() === '') {
      this.errors.set({ title: 'Title is required.' });
      document.getElementById('title')?.focus();
      return;
    }
    this.pending.set(true);
    this.message.set('');
    const fields = this.form.getRawValue();
    const id = this.currentId();
    const result = id
      ? await editorialApi.update(id, fields, this.revision)
      : await editorialApi.create(fields);
    this.pending.set(false);
    if (result.ok) {
      this.form.markAsPristine();
      this.message.set('Saved.');
      this.fill(result.data);
      if (!id) {
        // Same component, new URL: a reload or a shared link now opens this post, and the next save is an update.
        this.currentId.set(result.data.id);
        this.location.replaceState(`/workspace/${encodeURIComponent(result.data.id)}`);
      }
      return;
    }
    // Typed values stay in the form: nothing is reset on failure.
    if (result.code === 'CONCURRENT_MODIFICATION') {
      this.stale.set(true);
      return;
    }
    if (Object.keys(result.errors).length > 0) {
      this.errors.set(result.errors);
      const first = Object.keys(result.errors)[0];
      if (first === 'form') this.formError.set(result.errors['form'] ?? '');
      else document.getElementById(first ?? 'title')?.focus();
    } else {
      this.formError.set(
        result.status === 0
          ? 'The editorial service is unreachable. Your text is kept; try again.'
          : `Could not save (${result.status}). Your text is kept.`
      );
    }
  }
}
