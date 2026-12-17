// @vitest-environment jsdom
/** Spec 113: the list, form, pickers and the editor width follow the admin configuration. */
import { afterEach, describe, expect, it } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideForgeCms } from '@forge-cms/angular';
import { provideForgeAdminI18n } from './admin-i18n.js';
import { describeAdminError } from './admin-error.js';
import { ForgeCollectionFormComponent } from './collection-form.component.js';
import { ForgeCollectionListComponent } from './collection-list.component.js';
import * as h from './reliability.test-helpers.js';

function configure(locale?: 'es'): void {
  h.initTestEnvironment();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      provideForgeCms({ transport: new h.ControlledTransport().transport }),
      ...(locale ? [provideForgeAdminI18n({ locale })] : [])
    ]
  });
}
afterEach(() => TestBed.resetTestingModule());

describe('collection list in Spanish', () => {
  it('translates columns, status, actions and pagination, not host labels', async () => {
    configure('es');
    const fixture = TestBed.createComponent(ForgeCollectionListComponent);
    fixture.componentRef.setInput('collection', { ...h.PAGES, drafts: true });
    fixture.componentRef.setInput('documents', [{ id: 'abcdef12-0000', _status: 'draft' }]);
    fixture.componentRef.setInput('meta', {
      page: 1,
      totalPages: 3,
      totalDocs: 25,
      hasPrevPage: false,
      hasNextPage: true
    });
    await h.settle();
    const text = h.text(fixture);
    for (const word of ['Estado', 'Acciones', 'Borrador', 'Publicar', 'Siguiente', 'Anterior']) {
      expect(text).toContain(word);
    }
    expect(text).toContain('Página 1 de 3 · 25 documentos');
    expect(text).not.toMatch(/\b(Status|Actions|Draft|Publish|Next|Previous)\b/);
  });

  it('stays English by default', async () => {
    configure();
    const fixture = TestBed.createComponent(ForgeCollectionListComponent);
    fixture.componentRef.setInput('collection', h.PAGES);
    fixture.componentRef.setInput('documents', []);
    await h.settle();
    expect(h.text(fixture)).toContain('Create the first document');
  });
});

describe('collection form', () => {
  it('translates title and actions in Spanish', async () => {
    configure('es');
    const fixture = TestBed.createComponent(ForgeCollectionFormComponent);
    fixture.componentRef.setInput('fields', []);
    fixture.componentRef.setInput('submitLabel', 'Crear');
    fixture.componentRef.setInput('heading', 'Nuevo documento');
    await h.settle();
    expect(h.text(fixture)).toContain('Nuevo documento');
    expect(h.text(fixture)).toContain('Cancelar');
  });

  it('keeps the narrow dialog by default and widens only on request', async () => {
    configure();
    const fixture = TestBed.createComponent(ForgeCollectionFormComponent);
    fixture.componentRef.setInput('fields', []);
    await h.settle();
    const card = (): HTMLElement =>
      fixture.nativeElement.querySelector('[data-forge-editor-width]') as HTMLElement;
    expect(card().className).toContain('max-w-lg');
    expect(card().className).not.toContain('max-w-5xl');
    fixture.componentRef.setInput('width', 'wide');
    await h.settle();
    expect(card().className).toContain('max-w-5xl');
    expect(card().className).not.toContain('max-w-lg');
    expect(card().dataset['forgeEditorWidth']).toBe('wide');
  });
});

describe('describeAdminError', () => {
  it('defaults to English and accepts a catalogue', async () => {
    expect(describeAdminError(new Error('x'))).toBe('Something went wrong. Please try again.');
    const { ADMIN_MESSAGES } = await import('./admin-i18n.js');
    expect(describeAdminError(new Error('x'), ADMIN_MESSAGES.es)).toBe(
      'Algo salió mal. Inténtalo de nuevo.'
    );
  });
});
