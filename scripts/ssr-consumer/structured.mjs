// Structured content on the packed production build (spec 121): the tiny-project `articles` collection — localized
// rich text, a localized SEO group, blocks and an exact price — written through the real HTTP API by the signed-in
// admin page, and read again after a server restart from the durable database (libSQL file, or local workerd + D1).

import { deepStrictEqual } from 'node:assert/strict';

const text = (value) => [{ type: 'paragraph', children: [{ type: 'text', text: value }] }];

/** `ctx`: { profile, adminPage, restart(): Promise<void> }. `adminPage` is signed in on the production build. */
export async function structuredContentJourney({ profile, adminPage, restart }) {
  const call = (method, path, body) =>
    adminPage.evaluate(
      async ({ method, path, body }) => {
        const response = await fetch(`/api/content/articles${path}`, {
          method,
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          ...(body && { body: JSON.stringify(body) })
        });
        return {
          status: response.status,
          data: response.status === 204 ? null : (await response.json()).data
        };
      },
      { method, path, body }
    );
  const expect = async (status, method, path, body) => {
    const answer = await call(method, path, body);
    deepStrictEqual(answer.status, status, `${method} articles${path}`);
    return answer.data;
  };

  const layout = [
    { blockType: 'hero', title: 'Hi', align: 'left' },
    { blockType: 'gallery', images: [{ url: '/one.png', caption: 'One' }] },
    { blockType: 'quote', text: 'Ship it' }
  ];
  const { id } = await expect(201, 'POST', '?locale=en', {
    headline: 'Summer',
    body: text('Open'),
    seo: { title: 'Summer', noIndex: true },
    layout,
    price: '19.9'
  });
  await expect(200, 'PUT', `/${id}?locale=es`, {
    headline: 'Verano',
    body: text('Abierto'),
    seo: { title: 'Verano' }
  });
  await expect(400, 'PUT', `/${id}`, { price: 19.9 });
  await expect(400, 'GET', '?sort=price');

  await restart();
  const maps = await expect(200, 'GET', `/${id}`);
  deepStrictEqual(
    [maps.headline, maps.body, maps.seo.title, maps.seo.noIndex, maps.layout, maps.price],
    [
      { en: 'Summer', es: 'Verano' },
      { en: text('Open'), es: text('Abierto') },
      { en: 'Summer', es: 'Verano' },
      true,
      layout,
      '19.90'
    ]
  );
  deepStrictEqual((await expect(200, 'GET', `/${id}?locale=es`)).body, text('Abierto'));
  await expect(204, 'DELETE', `/${id}`);
  console.log(
    `  ✓ spec 121: both languages of rich text and SEO, blocks and an exact price survive a restart (${profile.label})`
  );
}
