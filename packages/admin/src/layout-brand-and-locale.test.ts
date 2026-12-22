// @vitest-environment jsdom
/** Spec 113: sidebar brand identity and the Spanish shell, through the real layout. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideForgeCms } from '@forge-cms/angular';
import { ForgeAdminLayoutComponent } from './layout.component.js';
import type { ForgeAdminConfig } from './config.js';
import { brandInitial, safeBrandImage } from './admin-i18n.js';
import * as h from './reliability.test-helpers.js';

@Component({ standalone: true, template: '<h1>Page</h1>' })
class Page {}

let transport: h.ControlledTransport;
beforeAll(() => {
  h.stubLayout();
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  })) as unknown as typeof window.matchMedia;
});
beforeEach(() => {
  h.initTestEnvironment();
  transport = new h.ControlledTransport();
});
afterEach(() => TestBed.resetTestingModule());

async function shell(config?: ForgeAdminConfig): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter(
        [
          {
            path: 'admin',
            component: ForgeAdminLayoutComponent,
            data: { config },
            children: [{ path: '**', component: Page }]
          }
        ],
        withComponentInputBinding()
      ),
      provideForgeCms({ transport: transport.transport })
    ]
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/admin/collections');
  await h.settle();
  const root = harness.routeNativeElement as HTMLElement;
  document.body.appendChild(root);
  return root;
}

describe('brand helpers (spec 113)', () => {
  it('prefers the configured initial, then the title, then F', () => {
    expect(brandInitial('Paloma Molero', undefined)).toBe('P');
    expect(brandInitial('Paloma', 'x')).toBe('X');
    expect(brandInitial('  ¡Hola', undefined)).toBe('H');
    expect(brandInitial('', undefined)).toBe('F');
    expect(brandInitial(undefined, '🙂')).toBe('F');
  });

  it('accepts only safe image URLs', () => {
    expect(safeBrandImage('/logo.svg')).toBe('/logo.svg');
    expect(safeBrandImage('https://cdn.test/a.png')).toBe('https://cdn.test/a.png');
    expect(safeBrandImage('data:image/png;base64,AAAA')).not.toBeNull();
    for (const bad of [
      'javascript:alert(1)',
      '//evil.test/a.png',
      'data:text/html,<script>',
      'file:///x',
      ' ',
      undefined
    ]) {
      expect(safeBrandImage(bad)).toBeNull();
    }
  });
});

describe('admin shell identity and language (spec 113)', () => {
  it('keeps the existing F and English chrome with no configuration', async () => {
    const root = await shell();
    expect(root.querySelector('[data-forge-brand]')?.textContent?.trim()).toBe('F');
    expect(
      Array.from(root.querySelectorAll('nav')).map((n) => n.getAttribute('aria-label'))
    ).toEqual(['Admin', 'Breadcrumb']);
  });

  it('derives the mark from the title and renders a configured image without HTML', async () => {
    const root = await shell({ title: 'Paloma Molero' });
    expect(root.querySelector('[data-forge-brand]')?.textContent?.trim()).toBe('P');
    TestBed.resetTestingModule();
    const withImage = await shell({ title: 'Paloma', brand: { imageUrl: '/logo.svg' } });
    const img = withImage.querySelector<HTMLImageElement>('[data-forge-brand] img');
    expect(img?.getAttribute('src')).toBe('/logo.svg');
    expect(img?.getAttribute('alt')).toBe('');
    TestBed.resetTestingModule();
    const unsafe = await shell({ title: 'Paloma', brand: { imageUrl: 'javascript:alert(1)' } });
    expect(unsafe.querySelector('[data-forge-brand] img')).toBeNull();
    expect(unsafe.querySelector('[data-forge-brand]')?.textContent?.trim()).toBe('P');
  });

  it('renders navigation, breadcrumbs and landmarks in Spanish, leaving the host title alone', async () => {
    const root = await shell({ title: 'Mi sitio', locale: 'es' });
    const navs = Array.from(root.querySelectorAll('nav')).map((n) => n.getAttribute('aria-label'));
    expect(navs).toEqual(['Administración', 'Ruta de navegación']);
    expect(root.textContent).toContain('Colecciones');
    expect(root.textContent).toContain('Contenido'); // admin-only entries stay hidden from a viewer
    expect(root.textContent).toContain('Saltar al contenido principal');
    expect(root.textContent).toContain('Mi sitio');
  });

  it('applies partial overrides over the language', async () => {
    const root = await shell({ locale: 'es', messages: { logIn: 'Entrar' } });
    expect(root.textContent).toContain('Entrar');
    expect(root.textContent).toContain('Salir');
  });
});

describe('navigation follows what the user may open (spec 120)', () => {
  it.each([
    ['admin', ['/admin/collections', '/admin/analytics', '/admin/users']],
    ['editor', ['/admin/collections']],
    ['viewer', ['/admin/collections']]
  ])('shows %s only the destinations their role can use', async (role, expected) => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          {
            path: 'admin',
            component: ForgeAdminLayoutComponent,
            children: [
              { path: 'analytics', component: Page },
              { path: '**', component: Page }
            ]
          }
        ]),
        provideForgeCms({ transport: transport.transport })
      ]
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/admin/collections');
    await h.answer(transport, '/auth/me', { data: { id: 'u', email: 'u@test.dev', role } });
    const nav = (harness.routeNativeElement as HTMLElement).querySelector('volt-sidebar nav');
    const links = Array.from(nav?.querySelectorAll('a[href]') ?? []).map((a) =>
      a.getAttribute('href')
    );
    expect(links).toEqual(expected);
  });
});
