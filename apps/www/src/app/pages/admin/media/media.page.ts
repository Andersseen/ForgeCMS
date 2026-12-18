import { ChangeDetectionStrategy, Component, signal, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { VoltCard } from '@voltui/components';
import { IconImage } from '../../../components/icons';
import { CmsApiService } from '@forge-cms/angular';
import {
  PageHeaderComponent,
  ErrorStateComponent,
  EmptyStateComponent,
  describeAdminError
} from '@forge-cms/admin';

@Component({
  selector: 'forge-cms-media',
  standalone: true,
  imports: [VoltCard, IconImage, PageHeaderComponent, ErrorStateComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <forge-page-header
        title="Media Library"
        subtitle="Files stored through the StorageAdapter."
      />

      @if (loading()) {
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          @for (_ of [1, 2, 3, 4, 5, 6, 7, 8]; track $index) {
            <volt-card class="overflow-hidden">
              <div class="aspect-square bg-muted animate-pulse"></div>
              <div class="p-3 space-y-2">
                <div class="h-4 bg-muted rounded w-3/4"></div>
                <div class="h-3 bg-muted rounded w-1/2"></div>
              </div>
            </volt-card>
          }
        </div>
      } @else if (error()) {
        <forge-error-state title="Unable to load media" [message]="error()" (retry)="loadMedia()" />
      } @else if (mediaItems().length === 0) {
        <forge-empty-state
          title="No media yet"
          message="Files uploaded to an upload-enabled collection appear here."
        >
          <icon-image icon class="h-6 w-6" />
        </forge-empty-state>
      } @else {
        <p class="text-sm text-muted-foreground" role="status">
          {{ mediaItems().length }} {{ mediaItems().length === 1 ? 'file' : 'files' }}
        </p>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          @for (item of mediaItems(); track item.id) {
            <volt-card class="overflow-hidden">
              <div
                class="aspect-square bg-muted flex items-center justify-center relative overflow-hidden"
              >
                @if (item.url) {
                  <img [src]="item.url" [alt]="item.filename" class="h-full w-full object-cover" />
                } @else {
                  <div class="flex flex-col items-center gap-2 text-muted-foreground">
                    <icon-image class="h-8 w-8" />
                    <span class="text-xs">{{ item.mimeType || 'file' }}</span>
                  </div>
                }
              </div>
              <div class="p-3">
                <div class="flex items-start justify-between">
                  <div class="min-w-0">
                    <p class="text-sm font-medium truncate">{{ item.filename }}</p>
                    <p class="text-xs text-muted-foreground">{{ item.size || 0 }} bytes</p>
                  </div>
                </div>
              </div>
            </volt-card>
          }
        </div>
      }
    </div>
  `
})
export class MediaPage implements OnInit {
  private api = inject(CmsApiService);

  mediaItems = signal<Record<string, unknown>[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  ngOnInit() {
    void this.loadMedia();
  }

  async loadMedia() {
    this.loading.set(true);
    this.error.set(null);
    try {
      const docs = await this.api.getDocuments('media');
      this.mediaItems.set(docs);
    } catch (e) {
      this.error.set(describeAdminError(e));
    } finally {
      this.loading.set(false);
    }
  }
}
