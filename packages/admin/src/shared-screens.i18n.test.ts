// @vitest-environment jsdom
/** Spec 113: the content home, error state and confirm dialog follow the admin language. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideForgeCms } from '@forge-cms/angular';
import { provideForgeAdminI18n } from './admin-i18n.js';
import { ForgeCollectionsIndexComponent } from './collections-index.component.js';
import { ForgeConfirmDialogComponent } from './confirm-dialog.component.js';
import { ErrorStateComponent } from './error-state.component.js';
import * as h from './reliability.test-helpers.js';

let transport: h.ControlledTransport;
function configure(locale: 'en' | 'es'): void {
  h.initTestEnvironment();
  transport = new h.ControlledTransport();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      provideForgeCms({ transport: transport.transport }),
      provideForgeAdminI18n({ locale })
    ]
  });
}
beforeEach(() => undefined);
afterEach(() => TestBed.resetTestingModule());

describe('shared admin screens in Spanish', () => {
  it('translates the content home, its counts and the failure state', async () => {
    configure('es');
    const fixture = TestBed.createComponent(ForgeCollectionsIndexComponent);
    await h.settle();
    transport.last('/collections').resolve({ data: [h.PAGES] });
    await h.settle();
    transport.last('/pages?').resolve(h.listPage('pages', [], { totalDocs: 4 }));
    await h.settle();
    expect(h.text(fixture)).toContain('Contenido');
    expect(h.text(fixture)).toContain('4 documentos');
    expect(h.text(fixture)).not.toContain('Collections available');
  });

  it('translates Retry and the confirm dialog defaults; explicit labels still win', async () => {
    configure('es');
    const err = TestBed.createComponent(ErrorStateComponent);
    err.componentRef.setInput('title', 'x');
    await h.settle();
    expect(h.text(err)).toContain('Reintentar');

    const dlg = TestBed.createComponent(ForgeConfirmDialogComponent);
    dlg.componentRef.setInput('open', true);
    dlg.componentRef.setInput('title', 't');
    await h.settle();
    expect(h.text(dlg)).toContain('Esta acción no se puede deshacer.');
    expect(h.text(dlg)).toContain('Eliminar');
    expect(h.text(dlg)).toContain('Cancelar');
    dlg.componentRef.setInput('confirmLabel', 'Archivar');
    await h.settle();
    expect(h.text(dlg)).toContain('Archivar');
  });

  it('keeps English output unchanged by default', async () => {
    configure('en');
    const dlg = TestBed.createComponent(ForgeConfirmDialogComponent);
    dlg.componentRef.setInput('open', true);
    dlg.componentRef.setInput('title', 't');
    await h.settle();
    expect(h.text(dlg)).toContain('This action cannot be undone.');
    expect(h.text(dlg)).toContain('Cancel');
  });
});
