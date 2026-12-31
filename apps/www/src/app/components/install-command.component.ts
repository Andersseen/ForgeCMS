import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { injectT } from '@etyma/angular';
import { VoltNativeButton } from '@voltui/components';
import { LmnCheckIcon } from 'lumen-icons/check';
import { LmnClipboardIcon } from 'lumen-icons/clipboard';
import { i18n } from '../i18n/i18n';
import { installCommand } from '../landing-data';

@Component({
  selector: 'forge-cms-install-command',
  standalone: true,
  imports: [VoltNativeButton, LmnCheckIcon, LmnClipboardIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forge-install">
      <div class="forge-install-command" role="group" [attr.aria-label]="t('hero.installCommand')">
        <span aria-hidden="true" class="forge-command-prompt">$</span>
        <code>{{ command }}</code>
      </div>
      <button
        voltButton
        variant="ghost"
        size="icon"
        type="button"
        [attr.aria-label]="t('hero.copyInstall')"
        (click)="copy()"
      >
        @if (copyStatus() === 'copied') {
          <lmn-check [size]="20" />
        } @else {
          <lmn-clipboard [size]="20" />
        }
      </button>
      <p class="forge-copy-status" role="status">
        @switch (copyStatus()) {
          @case ('copied') {
            {{ t('common.copied') }}
          }
          @case ('failed') {
            {{ t('hero.copyFallback') }}
          }
        }
      </p>
    </div>
  `
})
export class InstallCommandComponent {
  protected readonly command = installCommand;
  protected readonly copyStatus = signal<'' | 'copied' | 'failed'>('');
  protected readonly t = injectT(i18n);

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.command);
      this.copyStatus.set('copied');
    } catch {
      this.copyStatus.set('failed');
    }
  }
}
