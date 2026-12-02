import { UsersCollectionAuthAdapter } from '@forge-cms/auth';
import type { CollectionDefinition } from '@forge-cms/core';
import { InMemoryDatabaseAdapter } from '@forge-cms/db';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';

import { collections, posts, users } from '../src/app/cms/collections';
import { EditorialService } from '../src/app/cms/editorial.service';
import type { Editor } from '../src/app/cms/editorial.service';
import { CANARIES, EDITORS, POSTS } from '../scripts/fixture';

const SECRET = CANARIES.authSecret;

export async function world(definitions: readonly CollectionDefinition[]) {
  const database = new InMemoryDatabaseAdapter();
  const auth = new UsersCollectionAuthAdapter().init({
    AUTH_SECRET: SECRET,
    userDatabase: database
  });
  const runtime = new ForgeCmsRuntime({
    collections: [...definitions],
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env: { AUTH_SECRET: SECRET }
  });
  runtime.init();
  await runtime.syncSchema();
  const editors = {} as Record<keyof typeof EDITORS, Editor & { token: string }>;
  for (const [key, input] of Object.entries(EDITORS) as [
    keyof typeof EDITORS,
    (typeof EDITORS)[keyof typeof EDITORS]
  ][]) {
    const created = await auth.createUser(input);
    if (!created.ok) throw new Error(created.reason);
    const login = await auth.login(input.email, input.password);
    if (!login.ok) throw new Error(login.reason);
    editors[key] = {
      id: created.user.id,
      role: created.user.role ?? '',
      name: input.name,
      token: login.token
    };
  }
  const ids: Record<string, string> = {};
  for (const post of POSTS) {
    const doc = await runtime.create({
      collection: 'posts',
      data: {
        title: post.title,
        slug: post.slug,
        body: [{ type: 'paragraph', children: [{ type: 'text', text: post.text }] }],
        author: editors[post.author].id,
        _status: post.status
      }
    });
    ids[post.slug] = String((doc as { id: string }).id);
  }
  return { service: new EditorialService(runtime as never), editors, ids };
}
