// Penulis ZIP kecil (deflate, tanpa dependensi) untuk membungkus ekstensi.
import { crc32, deflateRawSync } from 'node:zlib';

/** files: [{ name, data: Buffer }] */
export function zip(files) {
  const body = [], index = [];
  let at = 0;
  for (const { name, data } of files) {
    const path = Buffer.from(name), packed = deflateRawSync(data, { level: 9 });
    const common = Buffer.alloc(26); // versi, flag UTF-8, metode, jam, tanggal (1 Jan 2026), crc, ukuran, panjang nama
    common.writeUInt16LE(20, 0); common.writeUInt16LE(0x0800, 2); common.writeUInt16LE(8, 4); common.writeUInt16LE(0x5c21, 8);
    common.writeUInt32LE(crc32(data), 10); common.writeUInt32LE(packed.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(path.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, path, packed]);
    const tail = Buffer.alloc(14); // komentar, disk, atribut, posisi
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), common, tail, path]));
    body.push(local); at += local.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, dir, end]);
}
