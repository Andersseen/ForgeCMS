import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ViewContainerRef,
  computed,
  effect,
  forwardRef,
  inject,
  input
} from '@angular/core';
import type { Type } from '@angular/core';
import {
  toRichTextRenderModel,
  type RichTextHrefPolicy,
  type RichTextImageReference,
  type RichTextMark,
  type RichTextNodeLike,
  type RichTextRenderBlock,
  type RichTextRenderInline,
  type RichTextRenderList
} from './richtext.js';

/** What a host returns for an image reference: a URL it may show, or `null`/`undefined` when unavailable. */
export interface ForgeRichTextImage {
  src: string;
  width?: number;
  height?: number;
}

/** Resolves `{ collection, id }` to something displayable. Called once per image per render. */
export type ForgeRichTextImageResolver = (
  reference: RichTextImageReference
) => ForgeRichTextImage | null | undefined;

/**
 * A host component for nodes outside the profile (custom blocks, preserved content). It is given the stored
 * node through an input named `node`, and `inline` (`true` inside a paragraph). Rendered through Angular's
 * normal component pipeline; never a string of HTML.
 */
export type ForgeRichTextNodeRenderer = Type<unknown>;

const lines = (text: string): string[] => text.split('\n');

/** Creates the host component for an unknown node with `ViewContainerRef` (no `@angular/common` needed). */
@Directive({ selector: '[forgeRichTextOutlet]', standalone: true })
export class ForgeRichTextOutletDirective {
  readonly forgeRichTextOutlet = input.required<ForgeRichTextNodeRenderer>();
  readonly forgeRichTextOutletNode = input.required<RichTextNodeLike>();
  readonly forgeRichTextOutletInline = input(false);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      this.container.clear();
      const ref = this.container.createComponent(this.forgeRichTextOutlet());
      ref.setInput('node', this.forgeRichTextOutletNode());
      ref.setInput('inline', this.forgeRichTextOutletInline());
    });
  }
}

/** The remaining marks of a run, nested: `<strong><em>text</em></strong>`. Text is bound, never parsed. */
@Component({
  selector: '[forgeRichTextMarks]',
  standalone: true,
  // Recursive: each mark element hosts the same component for the remaining marks.
  imports: [forwardRef(() => ForgeRichTextMarksComponent)],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let rest = marks().slice(1);
    @switch (marks()[0]) {
      @case ('bold') {
        <strong forgeRichTextMarks [marks]="rest" [text]="text()"></strong>
      }
      @case ('italic') {
        <em forgeRichTextMarks [marks]="rest" [text]="text()"></em>
      }
      @case ('underline') {
        <u forgeRichTextMarks [marks]="rest" [text]="text()"></u>
      }
      @case ('code') {
        <code forgeRichTextMarks [marks]="rest" [text]="text()"></code>
      }
      @default {
        @for (line of lines(text()); track $index) {
          @if (!$first) {
            <br />
          }
          <!-- Kept inside its own container: on a line of its own the text would gain a space on each side. -->
          <ng-container>{{ line }}</ng-container>
        }
      }
    }
  `
})
export class ForgeRichTextMarksComponent {
  readonly marks = input<readonly RichTextMark[]>([]);
  readonly text = input('');
  protected readonly lines = lines;
}

/** Inline content of a block: text runs, links and unknown inline nodes. */
@Component({
  selector: '[forgeRichTextInlines]',
  standalone: true,
  imports: [ForgeRichTextMarksComponent, ForgeRichTextOutletDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (node of nodes(); track $index) {
      @switch (node.kind) {
        @case ('text') {
          <span forgeRichTextMarks [marks]="$any(node).marks" [text]="$any(node).text"></span>
        }
        @case ('link') {
          @if ($any(node).href; as href) {
            <a
              [attr.href]="href"
              [attr.target]="$any(node).newTab ? '_blank' : null"
              [attr.rel]="$any(node).newTab ? 'noopener noreferrer' : null"
            >
              @for (run of $any(node).children; track $index) {
                <span forgeRichTextMarks [marks]="run.marks" [text]="run.text"></span>
              }
            </a>
          } @else {
            <span data-forge-unsafe-link>
              @for (run of $any(node).children; track $index) {
                <span forgeRichTextMarks [marks]="run.marks" [text]="run.text"></span>
              }
            </span>
          }
        }
        @default {
          @if (renderer(); as type) {
            <ng-container
              [forgeRichTextOutlet]="type"
              [forgeRichTextOutletNode]="$any(node).node"
              [forgeRichTextOutletInline]="true"
            />
          } @else {
            <span data-forge-unknown [attr.data-type]="$any(node).type">{{ $any(node).text }}</span>
          }
        }
      }
    }
  `
})
export class ForgeRichTextInlinesComponent {
  readonly nodes = input<readonly RichTextRenderInline[]>([]);
  readonly renderer = input<ForgeRichTextNodeRenderer | null>(null);
}

/** A list and, recursively, its nested lists. Applied to the `<ul>`/`<ol>` element itself. */
@Component({
  selector: 'ul[forgeRichTextList], ol[forgeRichTextList]',
  standalone: true,
  // Recursive: nested lists host the same component.
  imports: [ForgeRichTextInlinesComponent, forwardRef(() => ForgeRichTextListComponent)],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (item of list().items; track $index) {
      <li>
        <span forgeRichTextInlines [nodes]="item.children" [renderer]="renderer()"></span>
        @for (nested of item.lists; track $index) {
          @if (nested.ordered) {
            <ol forgeRichTextList [list]="nested" [renderer]="renderer()"></ol>
          } @else {
            <ul forgeRichTextList [list]="nested" [renderer]="renderer()"></ul>
          }
        }
      </li>
    }
  `
})
export class ForgeRichTextListComponent {
  readonly list = input.required<RichTextRenderList>();
  readonly renderer = input<ForgeRichTextNodeRenderer | null>(null);
}

/**
 * Renders a stored rich-text value safely (spec 119), without the admin.
 *
 * - Built from `toRichTextRenderModel`: profile nodes plus historical shapes; anything else is an `unknown`
 *   node shown as plain text, or through `nodeRenderer` when the host provides one.
 * - Text is always bound as text (Angular escapes it); there is no `innerHTML` anywhere.
 * - Link `href`s pass `checkRichTextHref` (and Angular's own URL sanitizer); refused links render as text.
 *   `newTab` links get `target="_blank" rel="noopener noreferrer"`.
 * - Images are references; `resolveImage` decides the URL. Without one, or when it returns nothing, an
 *   "unavailable" placeholder carrying the alt text is shown. Decorative images get `alt=""`.
 * - No browser globals: safe under SSR and in any Angular server runtime.
 */
@Component({
  selector: 'forge-rich-text',
  standalone: true,
  imports: [
    ForgeRichTextInlinesComponent,
    ForgeRichTextListComponent,
    ForgeRichTextOutletDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-forge-rich-text': '' },
  template: `
    @for (block of blocks(); track $index) {
      @switch (block.kind) {
        @case ('paragraph') {
          <p>
            <span
              forgeRichTextInlines
              [nodes]="$any(block).children"
              [renderer]="nodeRenderer()"
            ></span>
          </p>
        }
        @case ('quote') {
          <blockquote>
            <span
              forgeRichTextInlines
              [nodes]="$any(block).children"
              [renderer]="nodeRenderer()"
            ></span>
          </blockquote>
        }
        @case ('heading') {
          @switch ($any(block).level) {
            @case (1) {
              <h1>
                <span
                  forgeRichTextInlines
                  [nodes]="$any(block).children"
                  [renderer]="nodeRenderer()"
                ></span>
              </h1>
            }
            @case (3) {
              <h3>
                <span
                  forgeRichTextInlines
                  [nodes]="$any(block).children"
                  [renderer]="nodeRenderer()"
                ></span>
              </h3>
            }
            @case (4) {
              <h4>
                <span
                  forgeRichTextInlines
                  [nodes]="$any(block).children"
                  [renderer]="nodeRenderer()"
                ></span>
              </h4>
            }
            @case (5) {
              <h5>
                <span
                  forgeRichTextInlines
                  [nodes]="$any(block).children"
                  [renderer]="nodeRenderer()"
                ></span>
              </h5>
            }
            @case (6) {
              <h6>
                <span
                  forgeRichTextInlines
                  [nodes]="$any(block).children"
                  [renderer]="nodeRenderer()"
                ></span>
              </h6>
            }
            @default {
              <h2>
                <span
                  forgeRichTextInlines
                  [nodes]="$any(block).children"
                  [renderer]="nodeRenderer()"
                ></span>
              </h2>
            }
          }
        }
        @case ('list') {
          @if ($any(block).ordered) {
            <ol forgeRichTextList [list]="$any(block)" [renderer]="nodeRenderer()"></ol>
          } @else {
            <ul forgeRichTextList [list]="$any(block)" [renderer]="nodeRenderer()"></ul>
          }
        }
        @case ('image') {
          @let image = resolve($any(block));
          <figure data-forge-image [attr.data-id]="$any(block).id">
            @if (image) {
              <img
                [src]="image.src"
                [attr.alt]="$any(block).decorative ? '' : $any(block).alt"
                [attr.width]="image.width ?? null"
                [attr.height]="image.height ?? null"
                loading="lazy"
                decoding="async"
              />
            } @else {
              <span
                data-forge-image-unavailable
                role="img"
                [attr.aria-label]="unavailableText($any(block))"
              >
                {{ unavailableText($any(block)) }}
              </span>
            }
          </figure>
        }
        @default {
          @if (nodeRenderer(); as type) {
            <ng-container
              [forgeRichTextOutlet]="type"
              [forgeRichTextOutletNode]="$any(block).node"
            />
          } @else {
            <div data-forge-unknown [attr.data-type]="$any(block).type">{{ $any(block).text }}</div>
          }
        }
      }
    }
  `
})
export class ForgeRichTextComponent {
  /** The stored value. Anything that is not a structurally valid document renders nothing. */
  readonly content = input<unknown>(undefined);
  readonly resolveImage = input<ForgeRichTextImageResolver | null>(null);
  /** Stricter link policy (e.g. `{ allowRelative: false }`). Executable schemes are always refused. */
  readonly hrefPolicy = input<RichTextHrefPolicy | undefined>(undefined);
  readonly nodeRenderer = input<ForgeRichTextNodeRenderer | null>(null);
  /** Text of the placeholder for an image the resolver cannot show. */
  readonly unavailableLabel = input('Image unavailable');

  protected readonly blocks = computed<RichTextRenderBlock[]>(() => {
    const policy = this.hrefPolicy();
    return toRichTextRenderModel(
      this.content(),
      policy === undefined ? {} : { hrefPolicy: policy }
    );
  });

  protected resolve(
    block: Extract<RichTextRenderBlock, { kind: 'image' }>
  ): ForgeRichTextImage | null {
    const resolver = this.resolveImage();
    if (resolver === null) return null;
    const image = resolver({ collection: block.collection, id: block.id });
    return image !== null &&
      image !== undefined &&
      typeof image.src === 'string' &&
      image.src !== ''
      ? image
      : null;
  }

  protected unavailableText(block: Extract<RichTextRenderBlock, { kind: 'image' }>): string {
    return block.alt === null
      ? this.unavailableLabel()
      : `${this.unavailableLabel()}: ${block.alt}`;
  }
}
