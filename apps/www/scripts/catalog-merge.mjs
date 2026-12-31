/**
 * The keys of `local` (what the code uses) with the text of `published` (what the translator last edited) wherever
 * it has one. `kept` are the keys taken from `local`; `ignored` the ones only `published` has.
 *
 * @param {Record<string, unknown>} local
 * @param {Record<string, unknown>} published
 * @returns {{ catalog: Record<string, unknown>, kept: string[], ignored: string[] }}
 */
export function mergeCatalog(local, published, path = '') {
  const catalog = {};
  const kept = [];
  const ignored = [];
  const isGroup = (value) => typeof value === 'object' && value !== null;
  for (const [key, own] of Object.entries(local)) {
    const other = isGroup(published) && Object.hasOwn(published, key) ? published[key] : undefined;
    if (isGroup(own)) {
      const nested = mergeCatalog(own, isGroup(other) ? other : {}, `${path}${key}.`);
      catalog[key] = nested.catalog;
      kept.push(...nested.kept);
      ignored.push(...nested.ignored);
    } else if (typeof other === 'string' && other.trim() !== '') {
      catalog[key] = other;
    } else {
      catalog[key] = own;
      kept.push(`${path}${key}`);
    }
  }
  for (const key of Object.keys(isGroup(published) ? published : {})) {
    if (!Object.hasOwn(local, key)) ignored.push(`${path}${key}`);
  }
  return { catalog, kept, ignored };
}
