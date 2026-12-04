// Provisions the FIRST administrator of a PRODUCTION database through ForgeCMS's own auth adapter.
//
//   set -a; . /etc/forge-editorial/app.env; set +a
//   node --experimental-strip-types scripts/provision-admin.ts --confirm https://editorial.example
//
// Safety properties (tested in tests/provision-admin.test.ts and qualification/provision.ts):
//  - credentials are NEVER command arguments: an interactive terminal prompts (the password is not echoed); a
//    non-interactive run reads exactly three lines (email, display name, password) from stdin (`--stdin`);
//  - `--confirm <origin>` must equal EDITORIAL_PUBLIC_ORIGIN: the operator names the deployment they mean;
//  - refuses to run when ANY user already exists (no repeated bootstrap, no second admin through this tool);
//  - uses the same password work factor as the running Node profile and never creates synthetic/test users;
//  - prints no email, password, hash or secret.
import { createInterface } from 'node:readline';
import { PASSWORD_HASHING_PRESETS, UsersCollectionAuthAdapter } from '@forge-cms/auth';
import { LibSqlDatabaseAdapter } from '@forge-cms/db';
import { ForgeCmsRuntime } from '@forge-cms/runtime';
import { InMemoryStorageAdapter } from '@forge-cms/storage';

import { collections } from '../src/app/cms/collections.ts';

export class ProvisionError extends Error {}

export interface ProvisionInput {
  readonly databaseUrl: string;
  readonly authSecret: string;
  readonly publicOrigin: string;
  readonly confirm: string;
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

/** The whole procedure, separated from I/O so it is testable against any libSQL database. */
export async function provisionFirstAdmin(input: ProvisionInput): Promise<void> {
  if (new TextEncoder().encode(input.authSecret).byteLength < 32) {
    throw new ProvisionError('AUTH_SECRET is missing or shorter than 32 bytes.');
  }
  let origin: string;
  try {
    origin = new URL(input.publicOrigin).origin;
  } catch {
    throw new ProvisionError('EDITORIAL_PUBLIC_ORIGIN is missing or malformed.');
  }
  let confirmed = '';
  try {
    confirmed = new URL(input.confirm).origin;
  } catch {
    // fall through to the refusal below
  }
  if (confirmed !== origin) {
    throw new ProvisionError(
      '--confirm must name this deployment: pass the exact EDITORIAL_PUBLIC_ORIGIN.'
    );
  }
  if (!input.databaseUrl)
    throw new ProvisionError('DATABASE_URL is required (a durable libSQL database).');

  const database = new LibSqlDatabaseAdapter(input.databaseUrl);
  const auth = new UsersCollectionAuthAdapter({
    devMode: false,
    passwordHashing: PASSWORD_HASHING_PRESETS.node
  }).init({ AUTH_SECRET: input.authSecret, userDatabase: database });
  const runtime = new ForgeCmsRuntime({
    collections,
    adapters: { database, auth, storage: new InMemoryStorageAdapter() },
    env: { AUTH_SECRET: input.authSecret, DATABASE_URL: input.databaseUrl }
  });
  runtime.init();
  await runtime.syncSchema();
  if ((await runtime.count({ collection: 'users' })) > 0) {
    throw new ProvisionError(
      'Refusing to provision: this database already has users (bootstrap runs once).'
    );
  }
  const created = await auth.createUser({
    email: input.email,
    password: input.password,
    name: input.name,
    role: 'admin'
  });
  if (!created.ok)
    throw new ProvisionError(`Could not create the administrator (${created.reason}).`);
  if (created.user.role !== 'admin')
    throw new ProvisionError('The first account was not provisioned as admin.');
}

async function readCredentials(
  useStdin: boolean
): Promise<{ email: string; name: string; password: string }> {
  if (useStdin) {
    const lines: string[] = [];
    for await (const line of createInterface({ input: process.stdin })) lines.push(line);
    if (lines.length !== 3)
      throw new ProvisionError(
        '--stdin expects exactly three lines: email, display name, password.'
      );
    return { email: lines[0]!.trim(), name: lines[1]!.trim(), password: lines[2]! };
  }
  if (!process.stdin.isTTY)
    throw new ProvisionError('No terminal: use --stdin (three lines: email, name, password).');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (question: string) =>
    new Promise<string>((resolve) => rl.question(question, resolve));
  const email = (await ask('Administrator email: ')).trim();
  const name = (await ask('Display name: ')).trim();
  rl.close();
  const password = await new Promise<string>((resolve) => {
    process.stdout.write('Password (not echoed): ');
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = '';
    process.stdin.on('data', function onData(chunk: Buffer) {
      for (const char of chunk.toString('utf8')) {
        if (char === '\r' || char === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') process.exit(130);
        if (char === '\u007f') value = value.slice(0, -1);
        else value += char;
      }
    });
  });
  return { email, name, password };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const args = process.argv.slice(2);
    const at = args.indexOf('--confirm');
    const credentialLike = args.some((arg) => /^--?(password|email|name)\b/.test(arg));
    if (credentialLike) throw new ProvisionError('Credentials are never accepted as arguments.');
    const credentials = await readCredentials(args.includes('--stdin'));
    await provisionFirstAdmin({
      databaseUrl: process.env['DATABASE_URL'] ?? '',
      authSecret: process.env['AUTH_SECRET'] ?? '',
      publicOrigin: process.env['EDITORIAL_PUBLIC_ORIGIN'] ?? '',
      confirm: at >= 0 ? (args[at + 1] ?? '') : '',
      ...credentials
    });
    console.log(
      'Provisioned 1 administrator. Sign in at /studio and rotate the password if it was shared.'
    );
  } catch (error) {
    console.error(
      error instanceof ProvisionError
        ? `provision-admin: ${error.message}`
        : 'provision-admin: failed.'
    );
    process.exitCode = 1;
  }
}
