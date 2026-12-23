import type { AnyField, FieldMap } from '@forge-cms/core';

/** A declared field by name. Own properties only: `constructor` is not a field of every collection. */
export function fieldOf(owner: { fields: Readonly<FieldMap> }, name: string): AnyField | undefined {
  return Object.hasOwn(owner.fields, name) ? owner.fields[name] : undefined;
}
