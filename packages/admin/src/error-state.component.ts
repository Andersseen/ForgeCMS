import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { VoltButton, VoltCard } from '@voltui/components';
import { LmnAlertCircleIcon } from 'lumen-icons';
import { ForgeAdminI18n } from './admin-i18n.js';

@Component({
  selector: 'forge-error-state',
  host: { class: 'forge-admin' },
  standalone: true,
  imports: [VoltCard, VoltButton, LmnAlertCircleIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <volt-card class="p-8">
      <div class="text-center space-y-3">
        <div
          class="h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto"
        >
          <lmn-alert-circle [size]="24" />
        </div>
        <h3 class="text-sm font-medium">{{ title() }}</h3>
        @if (message()) {
          <p class="text-xs text-muted-foreground max-w-sm mx-auto">{{ message() }}</p>
        }
        @if (showRetry()) {
          <volt-button size="sm" (click)="retry.emit()">{{ m().retry }}</volt-button>
        }
      </div>
    </volt-card>
  `
})
export class ErrorStateComponent {
  protected readonly m = inject(ForgeAdminI18n).m;
  title = input.required<string>();
  message = input<string | null>();
  showRetry = input(true);
  retry = output<void>();
}
