import { ChangeDetectionStrategy, Component } from '@angular/core';
import { injectT } from '@etyma/angular';
import { i18n } from '../i18n/i18n';

/** Spec 130: when to choose ForgeCMS, and when not. The facts come from each project's documentation. */
@Component({
  selector: 'forge-cms-fit-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="fit" class="forge-home-section" aria-labelledby="fit-title">
      <div class="forge-home-inner">
        <p class="forge-section-mark">{{ t('fit.mark') }}</p>
        <h2 id="fit-title" class="forge-section-title mt-5">{{ t('fit.title') }}</h2>
        <p class="forge-home-lede">{{ t('fit.lede') }}</p>

        <ul class="forge-choose">
          @for (option of options; track option.name) {
            <li [class.is-forge]="option.name === 'ForgeCMS'">
              <strong>{{ t(option.title) }}</strong> {{ t(option.body) }}
            </li>
          }
        </ul>

        <!-- The roles are explicit because the phone layout turns the rows into grids. -->
        <table class="forge-fit-table" role="table" [attr.aria-label]="t('fit.table')">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                <span class="sr-only">{{ t('fit.question') }}</span>
              </th>
              @for (option of options; track option.name) {
                <th scope="col" role="columnheader">{{ option.name }}</th>
              }
            </tr>
          </thead>
          <tbody role="rowgroup">
            @for (row of rows; track row.label) {
              <tr role="row">
                <th scope="row" role="rowheader">{{ t(row.label) }}</th>
                @for (cell of row.cells; track $index) {
                  <td role="cell">{{ t(cell) }}</td>
                }
              </tr>
            }
          </tbody>
        </table>

        <p class="forge-fit-not">{{ t('fit.not') }}</p>
        <p class="forge-home-note">
          {{ t('fit.checked') }}
          @for (source of sources; track source.url) {
            <a [href]="source.url" target="_blank" rel="noreferrer">{{ source.name }}</a
            >{{ $last ? '.' : ', ' }}
          }
        </p>
      </div>
    </section>
  `
})
export class FitSectionComponent {
  protected readonly t = injectT(i18n);
  protected readonly options = [
    { name: 'ForgeCMS', title: 'fit.choose.forge.title', body: 'fit.choose.forge.body' },
    { name: 'Payload', title: 'fit.choose.payload.title', body: 'fit.choose.payload.body' },
    { name: 'Strapi', title: 'fit.choose.strapi.title', body: 'fit.choose.strapi.body' }
  ] as const;
  protected readonly rows = (['admin', 'model', 'database', 'community'] as const).map(
    (id) =>
      ({
        label: `fit.${id}.label`,
        cells: [`fit.${id}.forge`, `fit.${id}.payload`, `fit.${id}.strapi`]
      }) as const
  );
  protected readonly sources = [
    { name: 'Payload', url: 'https://payloadcms.com/docs/getting-started/installation' },
    { name: 'Strapi', url: 'https://docs.strapi.io/cms/installation/cli' }
  ] as const;
}
