import { ChangeDetectionStrategy, Component } from '@angular/core';
import { collectionResource } from '@forge-cms/angular';

@Component({
  selector: 'tiny-home-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <header>
        <strong>Clinic</strong><span>Services</span><span>Team</span><span>Contact</span>
      </header>
      <h1>Services</h1>
      @if (services.value(); as page) {
        <ul>
          @for (service of page.docs; track service.id) {
            <li>
              <h2>{{ service['name'] }}</h2>
              <p>{{ service['summary'] }}</p>
              <p class="facts">
                <b>{{ service['price'] }} €</b>
                @if (service['duration']) {
                  <span class="duration">{{ service['duration'] }}</span>
                }
              </p>
            </li>
          }
        </ul>
      }
    </main>
  `,
  styles: `
    main {
      max-width: 760px;
      margin: 0 auto;
      padding: 28px 32px;
      font-family: 'DejaVu Sans', system-ui, sans-serif;
      color: #1f2a28;
    }
    header {
      display: flex;
      gap: 22px;
      align-items: center;
      font-size: 14px;
      color: #566;
      margin-bottom: 44px;
    }
    header strong {
      font-size: 19px;
      color: #0d5c54;
      margin-right: auto;
    }
    h1 {
      font-size: 38px;
      letter-spacing: -0.03em;
      margin: 0 0 22px;
    }
    ul {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    li {
      background: #fff;
      border: 1px solid #dfe7e4;
      border-radius: 14px;
      padding: 20px;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 8px;
    }
    p {
      font-size: 14px;
      line-height: 1.55;
      margin: 0;
      color: #566;
    }
    .facts {
      display: flex;
      gap: 10px;
      align-items: center;
      margin-top: 16px;
    }
    .facts b {
      color: #0d5c54;
      font-size: 16px;
    }
    .duration {
      background: #d9f2ea;
      color: #0b4a43;
      padding: 4px 12px;
      border-radius: 99px;
      font-weight: 600;
    }
  `
})
export class HomePage {
  protected readonly services = collectionResource(() => ({
    collection: 'services',
    sort: 'name',
    limit: 10
  }));
}
