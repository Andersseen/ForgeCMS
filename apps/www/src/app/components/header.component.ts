import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import type { ElementRef } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { VoltNativeButton } from '@voltui/components';
import { LmnArrowTopRightOnSquareIcon } from 'lumen-icons/arrow-top-right-on-square';
import { LmnBars3Icon } from 'lumen-icons/bars-3';
import { injectT } from '@etyma/angular';
import { SiteThemeService } from '../site-theme.service';
import { i18n } from '../i18n/i18n';
import { SiteLocaleService } from '../i18n/site-locale.service';
import { LanguageSwitcherComponent } from './language-switcher.component';
import { LmnSunIcon } from 'lumen-icons/sun';
import { LmnMoonIcon } from 'lumen-icons/moon';
import { LmnXMarkIcon } from 'lumen-icons/x-mark';

@Component({
  selector: 'forge-cms-header',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    VoltNativeButton,
    LmnArrowTopRightOnSquareIcon,
    LmnBars3Icon,
    LmnXMarkIcon,
    LmnSunIcon,
    LmnMoonIcon,
    LanguageSwitcherComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header
      class="forge-header sticky top-0 z-40 border-b border-border/70 bg-background/88"
      (keydown.escape)="dismiss()"
    >
      <div class="mx-auto flex min-h-18 w-full max-w-7xl items-center justify-between px-5 md:px-8">
        <a
          class="group flex items-center gap-3 text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
          [routerLink]="site.path('/')"
          (click)="close()"
        >
          <img
            class="size-9 rounded-[0.65rem] transition-transform group-hover:-rotate-2"
            src="/logo.svg"
            [attr.alt]="t('common.logoAlt')"
            width="36"
            height="36"
          />
          <span class="text-[0.95rem] tracking-[-0.02em]">ForgeCMS</span>
        </a>

        <nav
          class="hidden items-center gap-1 text-sm font-medium md:flex"
          [attr.aria-label]="t('navigation.primary')"
        >
          <a
            class="forge-nav-link"
            [routerLink]="site.path('/')"
            fragment="product"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="landingMatch"
            ariaCurrentWhenActive="page"
            >{{ t('navigation.product')
            }}<span class="forge-nav-indicator" aria-hidden="true"></span
          ></a>
          <a
            class="forge-nav-link"
            [routerLink]="site.path('/demo')"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            >{{ t('navigation.demo') }}<span class="forge-nav-indicator" aria-hidden="true"></span
          ></a>
          <a
            class="forge-nav-link"
            [routerLink]="site.path('/docs')"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            >{{ t('navigation.docs') }}<span class="forge-nav-indicator" aria-hidden="true"></span
          ></a>
        </nav>

        <div class="hidden items-center gap-3 md:flex">
          <a
            voltButton
            variant="outline"
            size="sm"
            href="https://github.com/Andersseen/ForgeCMS"
            rel="noreferrer"
            target="_blank"
          >
            GitHub
            <lmn-arrow-top-right-on-square [size]="16" [ariaLabel]="t('common.opensInNewTab')" />
          </a>
          <a voltButton size="sm" [routerLink]="site.docsPath('small-project-guide')">{{
            t('navigation.getStarted')
          }}</a>
        </div>

        <forge-cms-language-switcher />

        <button
          voltButton
          variant="ghost"
          size="icon"
          type="button"
          class="forge-theme-toggle"
          [attr.aria-label]="
            theme.isDark() ? t('navigation.switchToLight') : t('navigation.switchToDark')
          "
          (click)="theme.toggle()"
        >
          @if (theme.isDark()) {
            <lmn-sun [size]="20" />
          } @else {
            <lmn-moon [size]="20" />
          }
        </button>

        <button
          #menuTrigger
          voltButton
          variant="ghost"
          size="icon"
          type="button"
          class="md:hidden"
          [attr.aria-expanded]="open()"
          aria-controls="site-mobile-nav"
          [attr.aria-label]="t('navigation.toggle')"
          (click)="toggle()"
        >
          @if (open()) {
            <lmn-x-mark [size]="20" />
          } @else {
            <lmn-bars-3 [size]="20" />
          }
        </button>
      </div>

      @if (open()) {
        <nav
          id="site-mobile-nav"
          class="border-t border-border bg-background px-5 py-4 md:hidden"
          [attr.aria-label]="t('navigation.mobile')"
        >
          <div class="mx-auto flex max-w-7xl flex-col gap-1">
            <a
              class="forge-mobile-link"
              [routerLink]="site.path('/')"
              fragment="product"
              routerLinkActive="is-active"
              [routerLinkActiveOptions]="landingMatch"
              ariaCurrentWhenActive="page"
              (click)="close()"
              >{{ t('navigation.product') }}</a
            >
            <a
              class="forge-mobile-link"
              [routerLink]="site.path('/demo')"
              routerLinkActive="is-active"
              ariaCurrentWhenActive="page"
              (click)="close()"
              >{{ t('navigation.demo') }}</a
            >
            <a
              class="forge-mobile-link"
              [routerLink]="site.path('/docs')"
              routerLinkActive="is-active"
              ariaCurrentWhenActive="page"
              (click)="close()"
              >{{ t('navigation.docs') }}</a
            >
            <a
              class="forge-mobile-link flex items-center justify-between"
              href="https://github.com/Andersseen/ForgeCMS"
              rel="noreferrer"
              target="_blank"
              (click)="close()"
            >
              GitHub
              <lmn-arrow-top-right-on-square [size]="16" />
            </a>
          </div>
        </nav>
      }
    </header>
  `
})
export class HeaderComponent {
  protected readonly theme = inject(SiteThemeService);
  protected readonly site = inject(SiteLocaleService);
  protected readonly t = injectT(i18n);
  protected readonly open = signal(false);
  /** Product is the landing page: active on `/` whatever the fragment, never on nested routes. */
  protected readonly landingMatch = {
    paths: 'exact',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored'
  } as const;
  private readonly menuTrigger = viewChild<ElementRef<HTMLButtonElement>>('menuTrigger');

  protected dismiss(): void {
    if (!this.open()) return;
    this.close();
    this.menuTrigger()?.nativeElement.focus();
  }

  protected toggle(): void {
    this.open.update((value) => !value);
  }

  protected close(): void {
    this.open.set(false);
  }
}
