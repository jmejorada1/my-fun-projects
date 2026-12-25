import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

/**
 * A real PNG, so the browser can show it: a window-like picture with a title
 * bar and lines of "text" in `accent`. Each seed gives different bytes.
 */
export function screenshotPng(seed = 1, width = 480, height = 270): Buffer {
  const accent = [40 + ((seed * 53) % 160), 90 + ((seed * 31) % 120), 160 + ((seed * 17) % 90)];
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      row.set(pixel(x, y, width, accent), 1 + x * 3);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr(width, height)),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pixel(x: number, y: number, width: number, accent: number[]): number[] {
  if (y < 28) {
    return accent;
  }
  const line = Math.floor((y - 48) / 22);
  const inText = y >= 48 && (y - 48) % 22 < 9 && x > 24 && x < width - 24 - ((line * 67) % 160);
  return inText ? [70, 70, 78] : [246, 245, 241];
}

function ihdr(width: number, height: number): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  return data;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** What `shasum -a 256` prints for these bytes. */
export function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
