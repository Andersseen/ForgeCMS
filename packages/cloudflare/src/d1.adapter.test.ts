import { describe, expect, it, beforeEach } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import {
  runDatabaseAdapterConstraintContractTests,
  runDatabaseAdapterQueryContractTests
} from '@forge-cms/testing/contracts';
import { ApiKeyAuthAdapter } from '@forge-cms/auth';
import { AtomicWriteConditionError, UniqueConstraintError } from '@forge-cms/db';
import { D1DatabaseAdapter } from './d1.adapter.js';
import type { D1Database, D1PreparedStatement, D1Result } from './bindings.js';

interface MockIndex {
  name: string;
  table: string;
  columns: string[];
  unique: boolean;
}

/** Spec 070 schema planning traffic, which the SQL-capturing mocks below leave out of what they record. */
function isSchemaRead(sql: string): boolean {
  return (
    sql.startsWith('PRAGMA') ||
    /FROM (pragma_|json_each\(\?\) AS t, pragma_|"sqlite_master")/.test(sql)
  );
}
function isSchemaWrite(sql: string): boolean {
  return /^(CREATE|ALTER)\b/i.test(sql) || sql.startsWith('INSERT INTO "_forge_schema"');
}

type ParsedWhereNode =
  | { type: 'and'; children: ParsedWhereNode[] }
  | { type: 'or'; children: ParsedWhereNode[] }
  | { type: 'cmp'; key: string; op: '=' | '!=' | '>' | '>=' | '<' | '<='; value: unknown }
  | { type: 'in'; key: string; values: unknown[] }
  | { type: 'instr'; key: string; value: string }
  | { type: 'null'; key: string; negated: boolean }
  | { type: 'jsonEachContains'; key: string; value: unknown }
  | { type: 'const'; value: boolean };

/** SQLite's `lower()` without ICU: ASCII letters only. */
const lowerAscii = (text: string): string => text.replace(/[A-Z]/g, (c) => c.toLowerCase());

/**
 * A small recursive-descent parser for the parenthesized `and`/`or` WHERE clauses
 * `D1DatabaseAdapter`'s `buildWhereExpression` generates (spec 050) — e.g.
 * `("status" = ?) AND (("category" = ?) OR ("featured" = ?))`. Not a general SQL parser: it only
 * understands the exact shapes that adapter produces — flat `AND`-joined leaves, and `(...)`-wrapped
 * `AND`/`OR` groups — including leaves that carry their own internal parens (`IN (?, ?)`,
 * `EXISTS (SELECT 1 FROM json_each(...) WHERE value = ?)`).
 */
class WhereClauseParser {
  private i = 0;
  private bindingIdx: number;

  constructor(
    private readonly text: string,
    private readonly bindings: unknown[],
    startBindingIdx: number
  ) {
    this.bindingIdx = startBindingIdx;
  }

  parse(): { node: ParsedWhereNode; nextBindingIdx: number } {
    const node = this.parseOr();
    return { node, nextBindingIdx: this.bindingIdx };
  }

  private skipWs(): void {
    while (this.i < this.text.length && /\s/.test(this.text[this.i]!)) this.i++;
  }

  private matchKeyword(word: 'AND' | 'OR'): boolean {
    this.skipWs();
    const slice = this.text.slice(this.i, this.i + word.length);
    if (slice.toUpperCase() !== word) return false;
    const after = this.text[this.i + word.length];
    if (after !== undefined && !/\s/.test(after)) return false;
    this.i += word.length;
    return true;
  }

  private peeksKeywordAt(pos: number): boolean {
    for (const word of ['AND', 'OR'] as const) {
      const slice = this.text.slice(pos, pos + word.length);
      if (slice.toUpperCase() === word) {
        const after = this.text[pos + word.length];
        if (after === undefined || /\s/.test(after)) return true;
      }
    }
    return false;
  }

  private parseOr(): ParsedWhereNode {
    const children = [this.parseAnd()];
    for (;;) {
      const save = this.i;
      if (this.matchKeyword('OR')) {
        children.push(this.parseAnd());
      } else {
        this.i = save;
        break;
      }
    }
    return children.length === 1 ? children[0]! : { type: 'or', children };
  }

  private parseAnd(): ParsedWhereNode {
    const children = [this.parsePrimary()];
    for (;;) {
      const save = this.i;
      if (this.matchKeyword('AND')) {
        children.push(this.parsePrimary());
      } else {
        this.i = save;
        break;
      }
    }
    return children.length === 1 ? children[0]! : { type: 'and', children };
  }

  private parsePrimary(): ParsedWhereNode {
    this.skipWs();
    if (this.text[this.i] === '(') {
      this.i++;
      const node = this.parseOr();
      this.skipWs();
      if (this.text[this.i] === ')') this.i++;
      return node;
    }
    return this.parseLeaf();
  }

  private parseLeaf(): ParsedWhereNode {
    this.skipWs();
    const start = this.i;
    let depth = 0;
    while (this.i < this.text.length) {
      const ch = this.text[this.i]!;
      if (ch === '(') {
        depth++;
        this.i++;
        continue;
      }
      if (ch === ')') {
        if (depth === 0) break;
        depth--;
        this.i++;
        continue;
      }
      if (depth === 0 && /\s/.test(ch)) {
        let j = this.i;
        while (j < this.text.length && /\s/.test(this.text[j]!)) j++;
        if (this.peeksKeywordAt(j)) break;
      }
      this.i++;
    }
    return this.toLeafNode(this.text.slice(start, this.i).trim());
  }

  private nextValue(): unknown {
    return this.bindings[this.bindingIdx++];
  }

  private toLeafNode(text: string): ParsedWhereNode {
    const existsMatch = text.match(
      /^EXISTS\s*\(SELECT 1 FROM json_each\("([^"]+)"\)\s*WHERE\s+value\s*=\s*\?\)$/i
    );
    if (existsMatch) {
      return { type: 'jsonEachContains', key: existsMatch[1]!, value: this.nextValue() };
    }

    // A long list: one JSON-array parameter that json_each expands (spec 090, K3).
    const jsonInMatch = text.match(/^"([^"]+)"\s+IN\s*\(SELECT value FROM json_each\(\?\)\)$/i);
    if (jsonInMatch) {
      return { type: 'in', key: jsonInMatch[1]!, values: JSON.parse(this.nextValue() as string) };
    }

    const inMatch = text.match(/^"([^"]+)"\s+IN\s*\(([^)]*)\)$/i);
    if (inMatch) {
      const placeholderCount = (inMatch[2]!.match(/\?/g) ?? []).length;
      const values = Array.from({ length: placeholderCount }, () => this.nextValue());
      return { type: 'in', key: inMatch[1]!, values };
    }

    const instrMatch = text.match(/^instr\(lower\("([^"]+)"\), \?\) > 0$/);
    if (instrMatch) {
      return { type: 'instr', key: instrMatch[1]!, value: this.nextValue() as string };
    }

    const nullMatch = text.match(/^"([^"]+)" IS (NOT )?NULL$/);
    if (nullMatch) {
      return { type: 'null', key: nullMatch[1]!, negated: nullMatch[2] !== undefined };
    }

    const cmpMatch = text.match(/^"?([A-Za-z_][A-Za-z0-9_]*)"?\s*(!=|>=|<=|>|<|=)\s*\?$/);
    if (cmpMatch) {
      return {
        type: 'cmp',
        key: cmpMatch[1]!,
        op: cmpMatch[2] as '=' | '!=' | '>' | '>=' | '<' | '<=',
        value: this.nextValue()
      };
    }

    // The constant D1DatabaseAdapter emits for an empty `or: []` group — always false (spec 050).
    if (text === '0') return { type: 'const', value: false };
    if (text === '1') return { type: 'const', value: true };

    throw new Error(`MockD1Database: could not parse WHERE fragment: ${text}`);
  }
}

function evalWhereNode(row: Record<string, unknown>, node: ParsedWhereNode | undefined): boolean {
  if (!node) return true;
  switch (node.type) {
    case 'and':
      return node.children.every((child) => evalWhereNode(row, child));
    case 'or':
      return node.children.some((child) => evalWhereNode(row, child));
    case 'const':
      return node.value;
    case 'in':
      return node.values.includes(row[node.key]);
    case 'instr': {
      const rowValue = row[node.key];
      return typeof rowValue === 'string' && lowerAscii(rowValue).includes(node.value);
    }
    case 'null':
      return ((row[node.key] ?? null) === null) !== node.negated;
    case 'jsonEachContains': {
      const raw = row[node.key];
      if (typeof raw !== 'string') return false;
      try {
        const parsed = JSON.parse(raw) as unknown[];
        return Array.isArray(parsed) && parsed.some((v) => v === node.value);
      } catch {
        return false;
      }
    }
    case 'cmp': {
      const rowValue = row[node.key];
      // SQL: a comparison with NULL is never true.
      if (rowValue === null || rowValue === undefined || node.value === null) return false;
      switch (node.op) {
        case '=':
          return rowValue === node.value;
        case '!=':
          return rowValue !== node.value;
        case '>':
          return (rowValue as number) > (node.value as number);
        case '>=':
          return (rowValue as number) >= (node.value as number);
        case '<':
          return (rowValue as number) < (node.value as number);
        case '<=':
          return (rowValue as number) <= (node.value as number);
      }
    }
  }
}

/** Simple in-memory mock of D1Database for unit testing */
class MockD1Database implements D1Database {
  private tables = new Map<string, Map<string, Record<string, unknown>>>();
  /** Tracks column names → declared types per table, populated from CREATE TABLE / ALTER TABLE, so
   *  `pragma_table_info` (read by schema planning, spec 070) reflects reality. */
  private schemas = new Map<string, Map<string, string>>();
  /** Tracks indexes created via `CREATE [UNIQUE] INDEX`, so insert/update can enforce uniqueness the
   *  same way real SQLite/D1 would — this is what makes the adapter's constraint-error translation
   *  code path exercisable in a unit test, rather than only hand-constructed. */
  private indexes: MockIndex[] = [];

  prepare(query: string): MockD1PreparedStatement {
    return new MockD1PreparedStatement(query, this.tables, this.schemas, this.indexes);
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    const createMatch = query.match(/CREATE TABLE IF NOT EXISTS\s+"([^"]+)"\s*\(([^)]*)\)/i);
    if (createMatch) {
      const [, table, columnsPart] = createMatch;
      const columns = new Map<string, string>();
      for (const part of (columnsPart ?? '').split(',')) {
        const m = part.trim().match(/^"([^"]+)"\s+(\w+)/);
        if (m) columns.set(m[1]!, m[2]!);
      }
      if (!this.schemas.has(table!)) this.schemas.set(table!, columns);
      return { count: 0, duration: 0 };
    }

    const alterMatch = query.match(/ALTER TABLE\s+"([^"]+)"\s+ADD COLUMN\s+"([^"]+)"\s+(\w+)/i);
    if (alterMatch) {
      const [, table, column, type] = alterMatch;
      const columns = this.schemas.get(table!) ?? new Map<string, string>();
      columns.set(column!, type!);
      this.schemas.set(table!, columns);
      return { count: 0, duration: 0 };
    }

    const indexMatch = query.match(
      /CREATE\s+(UNIQUE\s+)?INDEX IF NOT EXISTS\s+"([^"]+)"\s+ON\s+"([^"]+)"\s*\(([^)]*)\)/i
    );
    if (indexMatch) {
      const [, uniqueFlag, name, table, columnsPart] = indexMatch;
      const columns = columnsPart!
        .split(',')
        .map((c) => c.trim().match(/^"([^"]+)"/)?.[1])
        .filter((c): c is string => Boolean(c));
      if (!this.indexes.some((i) => i.name === name)) {
        this.indexes.push({ name: name!, table: table!, columns, unique: Boolean(uniqueFlag) });
      }
      return { count: 0, duration: 0 };
    }

    // Any other statement is a no-op in this mock.
    return { count: 0, duration: 0 };
  }

  /**
   * Schema statements (spec 070's planned DDL and `_forge_schema` baseline upserts, sent as one batch)
   * are applied like `exec()`; everything else runs as before.
   */
  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    const results: D1Result<T>[] = [];
    for (const statement of statements) {
      const { sql, values } = statement as MockD1PreparedStatement;
      if (/^(CREATE|ALTER)\b/i.test(sql)) {
        await this.exec(sql);
        results.push({ results: [], success: true });
      } else if (sql.startsWith('INSERT INTO "_forge_schema"')) {
        const rows = this.tables.get('_forge_schema') ?? new Map<string, Record<string, unknown>>();
        rows.set(String(values[0]), { id: values[0], snapshot: values[3] });
        this.tables.set('_forge_schema', rows);
        results.push({ results: [], success: true });
      } else {
        results.push(await statement.all<T>());
      }
    }
    return results;
  }
}

class MockD1PreparedStatement implements D1PreparedStatement {
  private query: string;
  private tables: Map<string, Map<string, Record<string, unknown>>>;
  private schemas: Map<string, Map<string, string>>;
  private indexes: MockIndex[];
  private bindings: unknown[] = [];

  constructor(
    query: string,
    tables: Map<string, Map<string, Record<string, unknown>>>,
    schemas: Map<string, Map<string, string>>,
    indexes: MockIndex[]
  ) {
    this.query = query;
    this.tables = tables;
    this.schemas = schemas;
    this.indexes = indexes;
  }

  /**
   * Mirrors SQLite: a row conflicts with a unique index only when every indexed column is non-null
   * and equal on both rows. Throws a message shaped like a real SQLite/D1 constraint error — including
   * the trailing `: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)` diagnostic suffix a real D1
   * binding appends after the column list (found only once tested against real D1, spec 051; omitted
   * here originally, which let a column-name-corruption bug in `parseSqliteUniqueConstraintMessage` go
   * unnoticed by every mock-based test) — so the adapter's `toUniqueConstraintError` parsing is
   * exercised against the real shape, not a simplified one.
   */
  private assertNoUniqueConflict(
    table: string,
    candidate: Record<string, unknown>,
    excludeId?: string
  ): void {
    const rows = this.getTableRows(table);
    for (const index of this.indexes) {
      if (index.table !== table || !index.unique) continue;
      if (index.columns.some((c) => candidate[c] === null || candidate[c] === undefined)) continue;

      for (const row of rows.values()) {
        if (excludeId !== undefined && row.id === excludeId) continue;
        if (index.columns.every((c) => row[c] === candidate[c])) {
          const columns = index.columns.map((c) => `${table}.${c}`).join(', ');
          throw new Error(
            `D1_ERROR: UNIQUE constraint failed: ${columns}: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)`
          );
        }
      }
    }
  }

  bind(...values: unknown[]): MockD1PreparedStatement {
    this.bindings = values;
    return this;
  }

  get sql(): string {
    return this.query;
  }

  get values(): unknown[] {
    return this.bindings;
  }

  async first<T = unknown>(): Promise<T | null> {
    if (this.query.match(/SELECT\s+COUNT\s*\(/i)) {
      const { table, whereNode } = this.parseSelect();
      const rows = this.getTableRows(table);
      const count = Array.from(rows.values()).filter((r) => evalWhereNode(r, whereNode)).length;
      return { count } as T;
    }

    const { table, whereNode } = this.parseSelect();
    const rows = this.getTableRows(table);
    for (const row of rows.values()) {
      if (evalWhereNode(row, whereNode)) {
        return row as T;
      }
    }
    return null;
  }

  async run<T = unknown>(): Promise<D1Result<T>> {
    if (this.query.includes('INSERT')) {
      return this.handleInsert();
    }
    if (this.query.includes('UPDATE')) {
      return this.handleUpdate();
    }
    if (this.query.includes('DELETE')) {
      return this.handleDelete();
    }
    return { results: [], success: true };
  }

  async all<T = unknown>(): Promise<D1Result<T>> {
    // Which table owns an index name (spec 070: index names are database-wide).
    if (this.query.includes('FROM "sqlite_master"')) {
      const index = this.indexes.find((i) => i.name === this.bindings[0]);
      return { results: (index ? [{ tbl_name: index.table }] : []) as T[], success: true };
    }

    // Schema planning's batched metadata reads: every table named in one JSON array (`json_each`).
    if (this.query.includes('FROM json_each(?) AS t, pragma_')) {
      const names = JSON.parse(String(this.bindings[0])) as string[];
      let results: Record<string, unknown>[];
      if (this.query.includes('pragma_index_info')) {
        results = this.indexes
          .filter((i) => names.includes(i.table))
          .sort((a, b) => (a.name < b.name ? -1 : 1))
          .flatMap((i) => i.columns.map((column) => ({ idx: i.name, name: column })));
      } else if (this.query.includes('pragma_index_list')) {
        results = this.indexes
          .filter((i) => names.includes(i.table))
          .map((i) => ({
            tbl: i.table,
            name: i.name,
            unique: i.unique ? 1 : 0,
            origin: 'c',
            partial: 0
          }));
      } else {
        results = [...names].sort().flatMap((tbl) =>
          Array.from(this.schemas.get(tbl) ?? new Map<string, string>()).map(([column, type]) => ({
            tbl,
            name: column,
            type,
            pk: column === 'id' ? 1 : 0
          }))
        );
      }
      return { results: results as T[], success: true };
    }

    // Schema planning's metadata reads (spec 070): table-valued PRAGMA functions with a bound name.
    const pragma = this.query.match(/FROM pragma_(table_info|index_list|index_info)\(\?\)/);
    if (pragma) {
      const name = String(this.bindings[0]);
      let results: Record<string, unknown>[] = [];
      if (pragma[1] === 'table_info') {
        results = Array.from(this.schemas.get(name) ?? new Map<string, string>()).map(
          ([column, type], cid) => ({ cid, name: column, type, pk: column === 'id' ? 1 : 0 })
        );
      } else if (pragma[1] === 'index_list') {
        results = this.indexes
          .filter((i) => i.table === name)
          .map((i) => ({ name: i.name, unique: i.unique ? 1 : 0, origin: 'c', partial: 0 }));
      } else {
        const index = this.indexes.find((i) => i.name === name);
        results = (index?.columns ?? []).map((column, seqno) => ({ seqno, name: column }));
      }
      return { results: results as T[], success: true };
    }

    const { table, whereNode, orderBy, limit, offset } = this.parseSelect();
    const rows = this.getTableRows(table);
    let results = Array.from(rows.values()).filter((r) => evalWhereNode(r, whereNode));

    if (orderBy && orderBy.length > 0) {
      results = [...results].sort((a, b) => {
        for (const { column, direction } of orderBy) {
          const dir = direction === 'DESC' ? -1 : 1;
          const aValue = a[column];
          const bValue = b[column];
          if (aValue === bValue) continue;
          if (aValue === undefined || aValue === null) return 1;
          if (bValue === undefined || bValue === null) return -1;
          return ((aValue as string | number) < (bValue as string | number) ? -1 : 1) * dir;
        }
        return 0;
      });
    }

    if (offset) results = results.slice(offset);
    if (limit !== undefined) results = results.slice(0, limit);

    return { results: results as T[], success: true };
  }

  async raw<T = unknown>(): Promise<T[]> {
    const result = await this.all<T>();
    return result.results;
  }

  private getTableRows(table: string): Map<string, Record<string, unknown>> {
    if (!this.tables.has(table)) {
      this.tables.set(table, new Map());
    }
    return this.tables.get(table)!;
  }

  private parseSelect(): {
    table: string;
    whereNode?: ParsedWhereNode;
    orderBy?: { column: string; direction: 'ASC' | 'DESC' }[];
    limit?: number;
    offset?: number;
  } {
    const tableMatch = this.query.match(/FROM\s+"([^"]+)"/i);
    const table: string = tableMatch?.[1] ?? '';

    let bindingIdx = 0;
    let whereNode: ParsedWhereNode | undefined;

    const whereMatch = this.query.match(/WHERE\s+(.+?)(?:\s+ORDER BY|\s+LIMIT|\s+OFFSET|$)/i);
    if (whereMatch) {
      const parser = new WhereClauseParser(whereMatch[1]!.trim(), this.bindings, bindingIdx);
      const parsed = parser.parse();
      whereNode = parsed.node;
      bindingIdx = parsed.nextBindingIdx;
    }

    const orderMatch = this.query.match(/ORDER BY\s+(.+?)(?:\s+LIMIT|\s+OFFSET|$)/i);
    const orderBy = orderMatch
      ? orderMatch[1]!.split(',').flatMap((part) => {
          const m = part.trim().match(/"([^"]+)"\s+(ASC|DESC)/i);
          return m ? [{ column: m[1]!, direction: m[2]!.toUpperCase() as 'ASC' | 'DESC' }] : [];
        })
      : undefined;

    let limit: number | undefined;
    let offset: number | undefined;
    if (/LIMIT\s+\?/i.test(this.query)) {
      limit = this.bindings[bindingIdx++] as number;
    }
    if (/OFFSET\s+\?/i.test(this.query)) {
      offset = this.bindings[bindingIdx++] as number;
    }

    return {
      table,
      ...(whereNode && { whereNode }),
      ...(orderBy && { orderBy }),
      ...(limit !== undefined && { limit }),
      ...(offset !== undefined && { offset })
    };
  }

  private handleInsert<T>(): D1Result<T> {
    const tableMatch = this.query.match(/INTO\s+"([^"]+)"/i);
    const table = tableMatch ? tableMatch[1]! : '';
    const rows = this.getTableRows(table);

    const colMatch = this.query.match(/\(([^)]+)\)/);
    const cols = colMatch ? colMatch[1]!.split(',').map((c) => c.trim().replace(/"/g, '')) : [];

    const record: Record<string, unknown> = {};
    cols.forEach((col, i) => {
      // Mimic D1's real SQLite storage: booleans are stored as 0/1 integers.
      const value = this.bindings[i];
      record[col] = typeof value === 'boolean' ? (value ? 1 : 0) : value;
    });

    // `id` is the PRIMARY KEY: real D1 rejects a second row with it (spec 066).
    if (rows.has(record.id as string)) {
      throw new Error(
        `D1_ERROR: UNIQUE constraint failed: ${table}.id: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_PRIMARYKEY)`
      );
    }
    this.assertNoUniqueConflict(table, record);
    rows.set(record.id as string, record);
    return { results: [record as T], success: true };
  }

  private handleUpdate<T>(): D1Result<T> {
    const tableMatch = this.query.match(/UPDATE\s+"([^"]+)"/i);
    const table = tableMatch ? tableMatch[1]! : '';
    const rows = this.getTableRows(table);

    const id = this.bindings[this.bindings.length - 1] as string;
    const existing = rows.get(id);
    if (!existing) return { results: [], success: false };

    const merged = { ...existing };
    const setMatch = this.query.match(/SET\s+(.+)\s+WHERE/i);
    if (setMatch) {
      const setCols = setMatch[1]!.split(',').map((c) => c.trim().match(/"([^"]+)"/)?.[1]);
      setCols.forEach((col, i) => {
        if (col) merged[col!] = this.bindings[i];
      });
    }

    this.assertNoUniqueConflict(table, merged, id);
    Object.assign(existing, merged);
    return { results: [existing as T], success: true };
  }

  private handleDelete<T>(): D1Result<T> {
    const tableMatch = this.query.match(/FROM\s+"([^"]+)"/i);
    const table: string = tableMatch?.[1] ?? '';
    const rows = this.getTableRows(table);
    const id = this.bindings[0] as string;
    rows.delete(id);
    return { results: [], success: true };
  }
}

runDatabaseAdapterConstraintContractTests(() => {
  const adapter = new D1DatabaseAdapter();
  adapter.init({ DB: new MockD1Database() });
  return adapter;
});

runDatabaseAdapterQueryContractTests(() => {
  const adapter = new D1DatabaseAdapter();
  adapter.init({ DB: new MockD1Database() });
  return adapter;
});

describe('D1DatabaseAdapter', () => {
  let adapter: D1DatabaseAdapter;
  let mockDb: MockD1Database;

  const posts = defineCollection({
    slug: 'posts',
    fields: {
      title: defineField.text({ required: true }),
      published: defineField.boolean(),
      views: defineField.number(),
      tags: defineField.relation({ collection: 'tags', many: true })
    }
  });

  beforeEach(() => {
    mockDb = new MockD1Database();
    adapter = new D1DatabaseAdapter();
    adapter.init({ DB: mockDb });
  });

  it('initialises with DB binding', () => {
    expect(adapter.name).toBe('d1');
  });

  it('throws if DB binding is missing', () => {
    const badAdapter = new D1DatabaseAdapter();
    expect(() => badAdapter.init({})).toThrow('D1DatabaseAdapter requires env.DB binding');
  });

  it('reads a custom binding name (spec 040)', async () => {
    const custom = new D1DatabaseAdapter({ binding: 'CONTENT_DB' });
    custom.init({ CONTENT_DB: mockDb });

    await expect(custom.syncSchema([posts])).resolves.toBeUndefined();
  });

  it('names the binding it looked for when it is missing', () => {
    const custom = new D1DatabaseAdapter({ binding: 'CONTENT_DB' });
    expect(() => custom.init({ DB: mockDb })).toThrow(
      'D1DatabaseAdapter requires env.CONTENT_DB binding'
    );
  });

  it('fails closed, naming init(), when used before the database is bound', async () => {
    const unbound = new D1DatabaseAdapter();
    await expect(unbound.findMany({ collection: 'posts' })).rejects.toThrow(
      'D1DatabaseAdapter not initialized. Call init() first.'
    );
    await expect(unbound.create('posts', { title: 'x' })).rejects.toThrow('not initialized');
  });

  it('syncs schema without errors', async () => {
    await expect(adapter.syncSchema([posts])).resolves.toBeUndefined();
  });

  describe('additive schema migrations', () => {
    it('adds a column for a field added to the collection definition after the table exists', async () => {
      const v1 = defineCollection({
        slug: 'articles',
        fields: { title: defineField.text({ required: true }) }
      });
      await adapter.syncSchema([v1]);
      const existing = await adapter.create('articles', { title: 'Before migration' });

      const v2 = defineCollection({
        slug: 'articles',
        fields: {
          title: defineField.text({ required: true }),
          views: defineField.number()
        }
      });
      await adapter.syncSchema([v2]);

      const found = await adapter.findById('articles', existing.id as string);
      expect(found?.title).toBe('Before migration');

      const created = await adapter.create('articles', { title: 'After migration', views: 5 });
      const foundNew = await adapter.findById('articles', created.id as string);
      expect(foundNew?.views).toBe(5);
    });

    it('is idempotent: re-syncing an unchanged collection does not error', async () => {
      await adapter.syncSchema([posts]);
      await expect(adapter.syncSchema([posts])).resolves.toBeUndefined();
    });
  });

  it('creates and finds a record', async () => {
    await adapter.syncSchema([posts]);

    const created = await adapter.create('posts', {
      title: 'Hello D1',
      published: true,
      views: 42,
      tags: ['tag1', 'tag2']
    });

    const createdId = created.id as string;
    expect(createdId).toBeTruthy();
    expect(created.title).toBe('Hello D1');

    const found = await adapter.findById('posts', createdId);
    expect(found).toBeTruthy();
    expect(found?.title).toBe('Hello D1');
  });

  it('hydrates boolean fields', async () => {
    await adapter.syncSchema([posts]);

    const created = await adapter.create('posts', { title: 'Bool Test', published: true });
    const found = await adapter.findById('posts', created.id as string);
    expect(found).toBeTruthy();
    expect(found!.published).toBe(true);
  });

  it('hydrates relation arrays', async () => {
    await adapter.syncSchema([posts]);

    const created = await adapter.create('posts', {
      title: 'Rel Test',
      tags: ['a', 'b', 'c']
    });
    const found = await adapter.findById('posts', created.id as string);
    expect(found).toBeTruthy();
    expect(Array.isArray(found!.tags)).toBe(true);
    expect(found!.tags).toEqual(['a', 'b', 'c']);
  });

  it('finds many with pagination', async () => {
    await adapter.syncSchema([posts]);

    await adapter.create('posts', { title: 'A' });
    await adapter.create('posts', { title: 'B' });
    await adapter.create('posts', { title: 'C' });

    const results = await adapter.findMany({ collection: 'posts', limit: 2 });
    expect(results).toHaveLength(2);
  });

  it('emits an unbounded LIMIT before OFFSET when only an offset is given (SQLite rejects a bare OFFSET)', async () => {
    const seen: string[] = [];
    const prepare = mockDb.prepare.bind(mockDb);
    mockDb.prepare = (sql: string) => {
      seen.push(sql);
      return prepare(sql);
    };
    await adapter.syncSchema([posts]);
    await adapter.findMany({ collection: 'posts', offset: 2 });
    await adapter.findMany({ collection: 'posts', offset: 2, limit: 5 });
    await adapter.findMany({ collection: 'posts', limit: 5 });
    const selects = seen.filter((sql) => sql.startsWith('SELECT * FROM "posts"'));
    expect(selects).toEqual([
      'SELECT * FROM "posts" LIMIT -1 OFFSET ?',
      'SELECT * FROM "posts" LIMIT ? OFFSET ?',
      'SELECT * FROM "posts" LIMIT ?'
    ]);
  });

  it('filters by boolean fields by coercing true/false to 1/0 bindings', async () => {
    await adapter.syncSchema([posts]);

    await adapter.create('posts', { title: 'Published', published: true });
    await adapter.create('posts', { title: 'Draft', published: false });

    const results = await adapter.findMany({
      collection: 'posts',
      where: { published: true }
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.title).toBe('Published');
  });

  it('updates a record', async () => {
    await adapter.syncSchema([posts]);

    const created = await adapter.create('posts', { title: 'Old', views: 10 });
    const createdId = created.id as string;
    const updated = await adapter.update('posts', createdId, { title: 'New', views: 20 });

    expect(updated.title).toBe('New');
    expect(updated.views).toBe(20);
  });

  it('deletes a record', async () => {
    await adapter.syncSchema([posts]);

    const created = await adapter.create('posts', { title: 'Delete Me' });
    const createdId = created.id as string;
    await adapter.delete('posts', createdId);

    const found = await adapter.findById('posts', createdId);
    expect(found).toBeNull();
  });

  it('counts records without fetching them all', async () => {
    await adapter.syncSchema([posts]);

    await adapter.create('posts', { title: 'One' });
    await adapter.create('posts', { title: 'Two' });
    await adapter.create('posts', { title: 'Three' });

    const count = await adapter.count('posts');
    expect(count).toBe(3);
  });

  describe('where operators and sorting', () => {
    beforeEach(async () => {
      await adapter.syncSchema([posts]);
      await adapter.create('posts', { id: 'p1', title: 'Alpha', views: 10 });
      await adapter.create('posts', { id: 'p2', title: 'Beta', views: 50 });
      await adapter.create('posts', { id: 'p3', title: 'Gamma', views: 100 });
    });

    it('filters with gt/gte/lt/lte/ne', async () => {
      expect(
        (await adapter.findMany({ collection: 'posts', where: { views: { gt: 10 } } })).map(
          (r) => r.id
        )
      ).toEqual(expect.arrayContaining(['p2', 'p3']));
      expect(
        (await adapter.findMany({ collection: 'posts', where: { views: { lt: 50 } } })).map(
          (r) => r.id
        )
      ).toEqual(['p1']);
      expect(
        (await adapter.findMany({ collection: 'posts', where: { views: { gte: 50 } } })).map(
          (r) => r.id
        )
      ).toEqual(expect.arrayContaining(['p2', 'p3']));
      expect(
        (await adapter.findMany({ collection: 'posts', where: { views: { lte: 50 } } })).map(
          (r) => r.id
        )
      ).toEqual(expect.arrayContaining(['p1', 'p2']));
      expect(
        (await adapter.findMany({ collection: 'posts', where: { title: { ne: 'Alpha' } } })).map(
          (r) => r.id
        )
      ).toEqual(expect.arrayContaining(['p2', 'p3']));
    });

    it('filters with in', async () => {
      const results = await adapter.findMany({
        collection: 'posts',
        where: { id: { in: ['p1', 'p3'] } }
      });
      expect(results.map((r) => r.id).sort()).toEqual(['p1', 'p3']);
    });

    it('filters with contains', async () => {
      const results = await adapter.findMany({
        collection: 'posts',
        where: { title: { contains: 'et' } }
      });
      expect(results.map((r) => r.id)).toEqual(['p2']);
    });

    it('ANDs multiple operators on the same field', async () => {
      const results = await adapter.findMany({
        collection: 'posts',
        where: { views: { gte: 50, lte: 50 } }
      });
      expect(results.map((r) => r.id)).toEqual(['p2']);
      expect(await adapter.count('posts', { views: { gte: 50, lte: 50 } })).toBe(1);
    });

    it('rejects unsafe collection strings that were not registered', async () => {
      await expect(adapter.findById('posts"; DROP TABLE posts; --', 'p1')).rejects.toThrow(
        'not registered'
      );
      await expect(adapter.delete('posts"; DROP TABLE posts; --', 'p1')).rejects.toThrow(
        'not registered'
      );
      await expect(adapter.count('posts"; DROP TABLE posts; --')).rejects.toThrow('not registered');
    });

    it('sorts ascending and descending', async () => {
      const asc = await adapter.findMany({ collection: 'posts', sort: 'views', order: 'asc' });
      expect(asc.map((r) => r.id)).toEqual(['p1', 'p2', 'p3']);

      const desc = await adapter.findMany({ collection: 'posts', sort: 'views', order: 'desc' });
      expect(desc.map((r) => r.id)).toEqual(['p3', 'p2', 'p1']);
    });

    it('rejects an unknown sort column', async () => {
      await expect(adapter.findMany({ collection: 'posts', sort: 'nonexistent' })).rejects.toThrow(
        "Unknown column 'nonexistent'"
      );
    });
  });
});

// Adapter parity (branch acceptance criterion #10): machine auth is backed by `DatabaseAdapter`, and
// must behave identically whether that's InMemory, libSQL, or D1 — JSON scope-array serialization,
// null handling on optional fields, and lifecycle writes (create/update) in particular. This reuses
// the same `MockD1Database` the adapter's own suite above uses rather than a new testing framework.
describe('ApiKeyAuthAdapter on D1DatabaseAdapter (adapter parity)', () => {
  it('creates, authenticates, and round-trips scopes/metadata through real D1 SQL', async () => {
    const db = new D1DatabaseAdapter().init({ DB: new MockD1Database() });
    const apiKeyAuth = new ApiKeyAuthAdapter().init({ apiKeyDatabase: db });
    await apiKeyAuth.syncSchema();

    const { apiKey, secret } = await apiKeyAuth.createApiKey({
      name: 'ci-bot',
      scopes: ['articles:read', 'articles:write'],
      metadata: { tenantId: 'acme' }
    });

    // JSON scopes array round-trips through a real TEXT column, not just an in-memory JS array.
    const fetched = await apiKeyAuth.getApiKey(apiKey.id);
    expect(fetched?.scopes).toEqual(['articles:read', 'articles:write']);
    expect(fetched?.metadata).toEqual({ tenantId: 'acme' });

    const request = new Request('https://forge.test', {
      headers: { authorization: `Bearer ${secret}` }
    });
    const user = await apiKeyAuth.requireAuth(request);
    expect(user.role).toBe('machine');
    expect(user.scopes).toEqual(['articles:read', 'articles:write']);
  });

  it('null-handles optional fields (no expiresAt/metadata) the same as InMemory/libSQL', async () => {
    const db = new D1DatabaseAdapter().init({ DB: new MockD1Database() });
    const apiKeyAuth = new ApiKeyAuthAdapter().init({ apiKeyDatabase: db });
    await apiKeyAuth.syncSchema();

    const { apiKey } = await apiKeyAuth.createApiKey({ name: 'no-extras' });
    const fetched = await apiKeyAuth.getApiKey(apiKey.id);

    expect(fetched?.expiresAt).toBeUndefined();
    expect(fetched?.metadata).toBeUndefined();
    expect(fetched?.revokedAt).toBeUndefined();
    expect(fetched?.scopes).toEqual([]);
  });

  it('an expired or revoked key fails authentication, same as every other adapter', async () => {
    const db = new D1DatabaseAdapter().init({ DB: new MockD1Database() });
    const apiKeyAuth = new ApiKeyAuthAdapter().init({ apiKeyDatabase: db });
    await apiKeyAuth.syncSchema();

    const { apiKey, secret } = await apiKeyAuth.createApiKey({ name: 'ci-bot' });
    await apiKeyAuth.revokeApiKey(apiKey.id);

    const request = new Request('https://forge.test', {
      headers: { authorization: `Bearer ${secret}` }
    });
    await expect(apiKeyAuth.requireAuth(request)).rejects.toThrow();
  });

  it('revoking a key is idempotent through D1 the same way it is through InMemory', async () => {
    const db = new D1DatabaseAdapter().init({ DB: new MockD1Database() });
    const apiKeyAuth = new ApiKeyAuthAdapter().init({ apiKeyDatabase: db });
    await apiKeyAuth.syncSchema();

    const { apiKey } = await apiKeyAuth.createApiKey({ name: 'ci-bot' });
    await apiKeyAuth.revokeApiKey(apiKey.id);
    const first = await apiKeyAuth.getApiKey(apiKey.id);
    await apiKeyAuth.revokeApiKey(apiKey.id);
    const second = await apiKeyAuth.getApiKey(apiKey.id);

    expect(second?.revokedAt).toBe(first?.revokedAt);
  });

  it('sharing the same D1DatabaseAdapter instance as the main runtime does not break consumer collections', async () => {
    // Regression for the syncSchema-clobbering bug this branch fixed (see in-memory/libsql/D1
    // syncSchema no longer clearing the adapter's collection registry).
    const posts = defineCollection({
      slug: 'posts',
      fields: { title: defineField.text({ required: true }) }
    });
    const mockDb = new MockD1Database();
    const sharedDb = new D1DatabaseAdapter().init({ DB: mockDb });

    await sharedDb.syncSchema([posts]);
    await sharedDb.create('posts', { title: 'Before auth sync' });

    const apiKeyAuth = new ApiKeyAuthAdapter().init({ apiKeyDatabase: sharedDb });
    await apiKeyAuth.syncSchema();

    await expect(sharedDb.create('posts', { title: 'After auth sync' })).resolves.toMatchObject({
      title: 'After auth sync'
    });
    await expect(sharedDb.findMany({ collection: 'posts' })).resolves.toHaveLength(2);
  });
});

/**
 * Spec 059. The `MockD1Database` above is a regex-based SQL interpreter; it cannot evaluate the
 * guard's cross-row `COUNT(*)` subquery, so it is NOT used to claim `updateIf`/`deleteIf` contract
 * compliance — the real-D1 (workerd) suites in `test/workers/` carry that. What a unit test *can* pin
 * down without a SQL engine is what the adapter sends: one statement, the predicate inside it, and
 * bindings in the exact order the `?` placeholders appear (a misaligned binding would silently compare
 * the wrong values on a real database).
 */
describe('D1DatabaseAdapter conditional writes — emitted SQL (spec 059)', () => {
  interface Sent {
    sql: string;
    bindings: unknown[];
  }

  function capturingD1(reply: () => Promise<{ results: unknown[]; success: boolean }>): {
    db: D1Database;
    sent: Sent[];
  } {
    const sent: Sent[] = [];
    const db: D1Database = {
      prepare(sql: string) {
        const entry: Sent = { sql, bindings: [] };
        const statement: D1PreparedStatement = {
          bind(...values: unknown[]) {
            entry.bindings = values;
            return statement;
          },
          first: () => Promise.resolve(null),
          run: () => Promise.resolve({ results: [], success: true }),
          all: <T>() => {
            // Schema planning's metadata reads (spec 070) are not the statements under test.
            if (isSchemaRead(sql)) {
              return Promise.resolve({ results: [], success: true }) as Promise<D1Result<T>>;
            }
            sent.push(entry);
            return reply() as Promise<D1Result<T>>;
          },
          raw: () => Promise.resolve([])
        };
        return statement;
      },
      exec: () => Promise.resolve({ count: 0, duration: 0 }),
      batch: () => Promise.resolve([])
    };
    return { db, sent };
  }

  const people = defineCollection({
    slug: 'cw_people',
    fields: { role: defineField.text(), team: defineField.text(), active: defineField.boolean() }
  });

  async function adapterOver(reply: () => Promise<{ results: unknown[]; success: boolean }>) {
    const { db, sent } = capturingD1(reply);
    const adapter = new D1DatabaseAdapter().init({ DB: db });
    await adapter.syncSchema([people]);
    return { adapter, sent };
  }

  it('updateIf sends ONE statement with the whole guard inside it, bindings in placeholder order', async () => {
    const { adapter, sent } = await adapterOver(() =>
      Promise.resolve({ results: [], success: true })
    );

    await adapter.updateIf(
      'cw_people',
      'u1',
      { role: 'editor' },
      {
        targetMatches: { team: 'red' },
        keepAtLeast: { where: { role: 'admin' }, others: 2 }
      }
    );

    expect(sent).toHaveLength(1);
    const [statement] = sent;
    expect(statement!.sql).toBe(
      'UPDATE "cw_people" SET "updated_at" = ?, "role" = ? WHERE "id" = ? AND ("team" = ?) AND ' +
        '(CASE WHEN ("role" = ?) THEN 1 ELSE 0 END = 0 OR ' +
        '(SELECT COUNT(*) FROM "cw_people" WHERE "id" != ? AND ("role" = ?)) >= ?) RETURNING *'
    );
    // SET values, id, targetMatches, member (CASE), id (subquery), member (subquery), others.
    expect(statement!.bindings.slice(1)).toEqual([
      'editor',
      'u1',
      'red',
      'admin',
      'u1',
      'admin',
      2
    ]);
    expect(typeof statement!.bindings[0]).toBe('string'); // updated_at
  });

  it('deleteIf sends ONE statement with the whole guard inside it', async () => {
    const { adapter, sent } = await adapterOver(() =>
      Promise.resolve({ results: [], success: true })
    );

    await adapter.deleteIf('cw_people', 'u1', {
      keepAtLeast: { where: { role: 'admin' }, others: 1 }
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]!.sql).toBe(
      'DELETE FROM "cw_people" WHERE "id" = ? AND ' +
        '(CASE WHEN ("role" = ?) THEN 1 ELSE 0 END = 0 OR ' +
        '(SELECT COUNT(*) FROM "cw_people" WHERE "id" != ? AND ("role" = ?)) >= ?) RETURNING "id"'
    );
    expect(sent[0]!.bindings).toEqual(['u1', 'admin', 'u1', 'admin', 1]);
  });

  it('an empty where means "every row" for the floor, and an empty condition adds nothing', async () => {
    const { adapter, sent } = await adapterOver(() =>
      Promise.resolve({ results: [], success: true })
    );

    await adapter.deleteIf('cw_people', 'u1', { keepAtLeast: { where: {}, others: 1 } });
    await adapter.deleteIf('cw_people', 'u1', {});

    expect(sent[0]!.sql).toContain(
      'CASE WHEN 1 THEN 1 ELSE 0 END = 0 OR (SELECT COUNT(*) FROM "cw_people" WHERE "id" != ?) >= ?'
    );
    expect(sent[0]!.bindings).toEqual(['u1', 'u1', 1]);
    expect(sent[1]!.sql).toBe('DELETE FROM "cw_people" WHERE "id" = ? RETURNING "id"');
  });

  it('maps RETURNING rows to applied/record (hydrated) and an empty result to applied: false', async () => {
    const row = { id: 'u1', role: 'editor', team: null, active: 1 };
    const applied = await adapterOver(() => Promise.resolve({ results: [row], success: true }));
    expect(await applied.adapter.updateIf('cw_people', 'u1', { role: 'editor' }, {})).toEqual({
      applied: true,
      record: { id: 'u1', role: 'editor', team: null, active: true }
    });
    expect(await applied.adapter.deleteIf('cw_people', 'u1', {})).toEqual({ applied: true });

    const refused = await adapterOver(() => Promise.resolve({ results: [], success: true }));
    expect(await refused.adapter.updateIf('cw_people', 'u1', { role: 'x' }, {})).toEqual({
      applied: false
    });
    expect(await refused.adapter.deleteIf('cw_people', 'u1', {})).toEqual({ applied: false });
  });

  it('a D1 failure propagates as a rejection, never as applied: false', async () => {
    const { adapter } = await adapterOver(() => Promise.reject(new Error('D1_ERROR: overloaded')));

    await expect(adapter.updateIf('cw_people', 'u1', { role: 'x' }, {})).rejects.toThrow(
      'D1_ERROR: overloaded'
    );
    await expect(adapter.deleteIf('cw_people', 'u1', {})).rejects.toThrow('D1_ERROR: overloaded');
  });

  it('rejects an invalid `others` before sending any statement', async () => {
    const { adapter, sent } = await adapterOver(() =>
      Promise.resolve({ results: [], success: true })
    );

    await expect(
      adapter.deleteIf('cw_people', 'u1', { keepAtLeast: { where: { role: 'admin' }, others: -1 } })
    ).rejects.toThrow(RangeError);
    expect(sent).toHaveLength(0);
  });
});

/**
 * Spec 060. As with the conditional writes above, the unit-test mock cannot run the guard SQL, so the
 * contract evidence for `atomicWrite` is the real-D1 (workerd) suite in `test/workers/d1-atomic-write.test.ts`.
 * What a unit test can pin down without a SQL engine is what the adapter *sends* — one `batch()`, the
 * statements in operation order with a guard only after must-apply operations, bindings in placeholder
 * order — and how a failed batch's error is classified.
 */
describe('D1DatabaseAdapter atomicWrite — emitted batch (spec 060)', () => {
  interface Sent {
    sql: string;
    bindings: unknown[];
  }

  function capturingBatchD1(outcome: () => Promise<{ results: unknown[]; success: boolean }[]>) {
    const batches: Sent[][] = [];
    const perStatement: string[] = [];
    const entries = new WeakMap<D1PreparedStatement, Sent>();
    const db: D1Database = {
      prepare(sql: string) {
        const entry: Sent = { sql, bindings: [] };
        const statement: D1PreparedStatement = {
          bind(...values: unknown[]) {
            entry.bindings = values;
            return statement;
          },
          first: () => {
            perStatement.push(sql);
            return Promise.resolve(null);
          },
          run: () => {
            perStatement.push(sql);
            return Promise.resolve({ results: [], success: true });
          },
          all: <T>() => {
            if (!isSchemaRead(sql)) perStatement.push(sql);
            return Promise.resolve({ results: [], success: true }) as Promise<D1Result<T>>;
          },
          raw: () => Promise.resolve([])
        };
        entries.set(statement, entry);
        return statement;
      },
      exec: () => Promise.resolve({ count: 0, duration: 0 }),
      batch: <T>(statements: D1PreparedStatement[]) => {
        const sent = statements.map((s) => entries.get(s)!);
        // `syncSchema`'s one DDL batch (spec 070) is not an atomicWrite under test.
        if (sent.every((s) => isSchemaWrite(s.sql))) return Promise.resolve([]);
        batches.push(sent);
        return outcome() as Promise<D1Result<T>[]>;
      }
    };
    return { db, batches, perStatement };
  }

  const slots = defineCollection({
    slug: 'ab_slots',
    fields: { key: defineField.text({ unique: true }), active: defineField.boolean() }
  });

  async function adapterOver(outcome: () => Promise<{ results: unknown[]; success: boolean }[]>) {
    const captured = capturingBatchD1(outcome);
    const adapter = new D1DatabaseAdapter().init({ DB: captured.db });
    await adapter.syncSchema([slots]);
    captured.perStatement.length = 0;
    return { adapter, ...captured };
  }

  it('sends ONE batch: statements in operation order, a guard only after must-apply operations', async () => {
    const { adapter, batches, perStatement } = await adapterOver(() =>
      Promise.resolve([
        { results: [{ id: 's1', key: 'k', active: 1 }], success: true },
        { results: [{ id: 's1', key: 'k', active: 0 }], success: true },
        { results: [{ 'abs(...)': 0 }], success: true },
        { results: [], success: true },
        { results: [], success: true },
        { results: [{ id: 's1' }], success: true },
        { results: [{ 'abs(...)': 0 }], success: true }
      ])
    );

    const results = await adapter.atomicWrite([
      { type: 'create', collection: 'ab_slots', data: { id: 's1', key: 'k', active: true } },
      { type: 'update', collection: 'ab_slots', id: 's1', data: { active: false } },
      { type: 'delete', collection: 'ab_slots', id: 'nobody' },
      { type: 'updateIf', collection: 'ab_slots', id: 's1', data: { key: 'z' }, condition: {} },
      {
        type: 'deleteIf',
        collection: 'ab_slots',
        id: 's1',
        condition: { targetMatches: { key: 'k' } },
        requireApplied: true
      }
    ]);

    expect(perStatement).toEqual([]); // nothing executed on its own
    expect(batches).toHaveLength(1);
    const [batch] = batches;
    expect(batch!.map((s) => s.sql.split(' ').slice(0, 3).join(' '))).toEqual([
      'INSERT INTO "ab_slots"',
      'UPDATE "ab_slots" SET',
      'SELECT abs(CASE WHEN', // guard after the plain update
      'DELETE FROM "ab_slots"',
      'UPDATE "ab_slots" SET', // updateIf, not required: no guard
      'DELETE FROM "ab_slots"',
      'SELECT abs(CASE WHEN' // guard after requireApplied deleteIf
    ]);
    expect(batch![0]!.sql).toMatch(/\) RETURNING \*$/);
    expect(batch![5]!.sql).toBe(
      'DELETE FROM "ab_slots" WHERE "id" = ? AND ("key" = ?) RETURNING "id"'
    );
    expect(batch![5]!.bindings).toEqual(['s1', 'k']);
    expect(batch![1]!.bindings.slice(1)).toEqual([0, 's1']); // SET active (boolean → 0), WHERE id

    // Results are read from the statement's own position, skipping the guards.
    expect(results.map((r) => r.type)).toEqual([
      'create',
      'update',
      'delete',
      'updateIf',
      'deleteIf'
    ]);
    expect(results[0]).toMatchObject({ record: { id: 's1', active: true } });
    expect(results[1]).toMatchObject({ record: { active: false } });
    expect(results[3]).toEqual({ type: 'updateIf', applied: false });
    expect(results[4]).toEqual({ type: 'deleteIf', applied: true });
  });

  it('never touches D1 for an empty or invalid batch', async () => {
    const { adapter, batches, perStatement } = await adapterOver(() => Promise.resolve([]));

    expect(await adapter.atomicWrite([])).toEqual([]);
    await expect(
      adapter.atomicWrite([{ type: 'create', collection: 'ab_slots', data: { nope: 1 } }])
    ).rejects.toThrow("Unknown column 'nope'");
    await expect(
      adapter.atomicWrite(
        Array.from({ length: 26 }, () => ({ type: 'delete', collection: 'ab_slots', id: 'x' }))
      )
    ).rejects.toBeInstanceOf(RangeError);

    expect(batches).toEqual([]);
    expect(perStatement).toEqual([]);
  });

  it('fails loudly, rather than reporting applied: false, when D1 returns too few results or a failed one', async () => {
    const op = { type: 'deleteIf', collection: 'ab_slots', id: 's1', condition: {} } as const;

    const short = await adapterOver(() => Promise.resolve([]));
    await expect(short.adapter.atomicWrite([op])).rejects.toThrow(
      /returned 0 results for 1 statements/
    );

    const failed = await adapterOver(() => Promise.resolve([{ results: [], success: false }]));
    await expect(failed.adapter.atomicWrite([op])).rejects.toThrow(/reported a failed statement/);
  });

  describe('classifies a failed batch', () => {
    const failing = (message: string) => () => Promise.reject(new Error(message));
    const write = (adapter: D1DatabaseAdapter) =>
      adapter.atomicWrite([
        { type: 'create', collection: 'ab_slots', data: { id: 'x', key: 'k' } },
        { type: 'update', collection: 'ab_slots', id: 'x', data: { key: 'k2' } }
      ]);

    it('a unique violation becomes UniqueConstraintError naming the table SQLite reports', async () => {
      const { adapter } = await adapterOver(
        failing('D1_ERROR: UNIQUE constraint failed: ab_slots.key: SQLITE_CONSTRAINT')
      );
      const error = await write(adapter).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UniqueConstraintError);
      expect(error).toMatchObject({ collection: 'ab_slots', fields: ['key'] });
    });

    it('the must-apply guard failing becomes AtomicWriteConditionError', async () => {
      const { adapter } = await adapterOver(failing('D1_ERROR: integer overflow: SQLITE_ERROR'));
      await expect(write(adapter)).rejects.toBeInstanceOf(AtomicWriteConditionError);
    });

    it('anything else is rethrown untouched, never reported as a result', async () => {
      const original = new Error('D1_ERROR: no such table: ab_slots: SQLITE_ERROR');
      const { adapter } = await adapterOver(() => Promise.reject(original));
      await expect(write(adapter)).rejects.toBe(original);
    });
  });
});
