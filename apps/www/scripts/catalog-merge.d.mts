export function mergeCatalog(
  local: Record<string, unknown>,
  published: Record<string, unknown>
): { catalog: Record<string, unknown>; kept: string[]; ignored: string[] };
