/**
 * Whether a file's leading bytes agree with its declared media type, for the formats with an unambiguous
 * signature. A type without one is accepted as declared. Reads at most 16 bytes.
 */
export async function contentMatchesType(file: Blob): Promise<boolean> {
  const check = SIGNATURES[file.type];
  if (!check) return true;
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return check(head);
}

const bytesAt = (head: Uint8Array, offset: number, expected: number[]) =>
  expected.every((byte, index) => head[offset + index] === byte);

const ascii = (head: Uint8Array, offset: number, expected: string) =>
  bytesAt(
    head,
    offset,
    [...expected].map((char) => char.charCodeAt(0))
  );

const jpeg = (head: Uint8Array) => bytesAt(head, 0, [0xff, 0xd8, 0xff]);

const SIGNATURES: Record<string, (head: Uint8Array) => boolean> = {
  'image/png': (head) => bytesAt(head, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': jpeg,
  'image/jpg': jpeg,
  'image/gif': (head) => ascii(head, 0, 'GIF87a') || ascii(head, 0, 'GIF89a'),
  'image/webp': (head) => ascii(head, 0, 'RIFF') && ascii(head, 8, 'WEBP'),
  'image/avif': (head) => ascii(head, 4, 'ftypavif') || ascii(head, 4, 'ftypavis'),
  'application/pdf': (head) => ascii(head, 0, '%PDF-')
};
