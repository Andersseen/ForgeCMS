import { ChangeDetectionStrategy, Component } from '@angular/core';
import { VoltCard } from '@voltui/components';
import { IconCode } from '../../../components/icons';
import { PageHeaderComponent } from '@forge-cms/admin';

/**
 * What this deployment's HTTP API really exposes. Only mounted routes are listed (the REST content
 * API, in `src/server/routes/api/v1`); there is no GraphQL endpoint, no webhook delivery and no
 * API-key issuance yet, so none is advertised and no control here is inert (spec 115).
 */
@Component({
  selector: 'forge-cms-api',
  standalone: true,
  imports: [VoltCard, IconCode, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <forge-page-header
        title="API"
        subtitle="The HTTP endpoints this deployment serves for headless content access."
      />

      <volt-card class="p-5">
        <div class="flex items-center gap-3 mb-4">
          <div
            class="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center"
          >
            <icon-code class="h-5 w-5" />
          </div>
          <h2 class="font-semibold">REST endpoints</h2>
        </div>
        <ul class="space-y-3">
          @for (endpoint of endpoints; track endpoint.path) {
            <li class="p-3 rounded-lg bg-muted/50">
              <p class="text-sm font-medium">{{ endpoint.name }}</p>
              <p class="text-xs text-muted-foreground font-mono">{{ endpoint.path }}</p>
            </li>
          }
        </ul>
      </volt-card>

      <p class="text-sm text-muted-foreground">
        API-key management, GraphQL and webhooks are not available in this deployment. Requests are
        authorized by the signed-in session and each collection's access rules.
      </p>
    </div>
  `
})
export class ApiPage {
  protected readonly endpoints = [
    { name: 'Collections', path: '/api/v1/collections' },
    { name: 'List documents', path: '/api/v1/{collection}' },
    { name: 'Create a document', path: 'POST /api/v1/{collection}' }
  ];
}
