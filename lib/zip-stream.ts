import { crc32 } from "zlib";

/**
 * Penulis ZIP (STORE, tanpa kompresi) per file — tiap file langsung jadi
 * potongan byte, jadi seluruh arsip tidak perlu ditahan di memori.
 * Batas format ZIP klasik: < 65.535 file dan < 4 GB.
 */
type Entry = { name: Buffer; crc: number; size: number; offset: number; time: number; date: number };

function dosDateTime(d: Date) {
  const time =
    (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date =
    ((Math.max(1980, d.getFullYear()) - 1980) << 9) |
    ((d.getMonth() + 1) << 5) |
    d.getDate();
  return { time, date };
}

export class ZipStreamWriter {
  private entries: Entry[] = [];
  private offset = 0;

  /** Potongan byte (header + isi) untuk satu file. */
  file(name: string, data: Buffer, modified = new Date()): Buffer[] {
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data) >>> 0;
    const { time, date } = dosDateTime(modified);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // versi minimum
    header.writeUInt16LE(0x0800, 6); // nama UTF-8
    header.writeUInt16LE(0, 8); // STORE
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);

    this.entries.push({ name: nameBuf, crc, size: data.length, offset: this.offset, time, date });
    this.offset += header.length + nameBuf.length + data.length;
    return [header, nameBuf, data];
  }

  /** Central directory + penutup arsip. */
  finish(): Buffer {
    const parts: Buffer[] = [];
    let size = 0;
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(20, 4);
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(0x0800, 8);
      h.writeUInt16LE(0, 10);
      h.writeUInt16LE(e.time, 12);
      h.writeUInt16LE(e.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.size, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.name.length, 28);
      h.writeUInt32LE(e.offset, 42);
      parts.push(h, e.name);
      size += h.length + e.name.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(size, 12);
    end.writeUInt32LE(this.offset, 16);
    parts.push(end);
    return Buffer.concat(parts);
  }
}
