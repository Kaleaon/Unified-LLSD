import { LLSD, LLSDType } from "./llsd.js";
import { LLUUID } from "./lluuid.js";
import { LLDate } from "./lldate.js";
import { LLURI } from "./lluri.js";

export class BinaryCodec {
  public static readonly binaryHeader = "<? llsd/binary ?>\n";
  private static readonly textEncoder = new TextEncoder();

  private static getUtf8ByteLength(str: string): number {
    let len = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 0x80) {
        len += 1;
      } else if (code < 0x800) {
        len += 2;
      } else if (
        code >= 0xd800 &&
        code <= 0xdbff &&
        i + 1 < str.length &&
        str.charCodeAt(i + 1) >= 0xdc00 &&
        str.charCodeAt(i + 1) <= 0xdfff
      ) {
        len += 4;
        i++;
      } else {
        len += 3;
      }
    }
    return len;
  }

  public static calculateBinarySize(sd: LLSD): number {
    switch (sd.type) {
      case LLSDType.Undefined:
      case LLSDType.Boolean:
        return 1;
      case LLSDType.Integer:
        return 5;
      case LLSDType.Real:
        return 9;
      case LLSDType.UUID:
        return 17;
      case LLSDType.String:
        return 5 + this.getUtf8ByteLength(sd.asString());
      case LLSDType.URI:
        return 5 + this.getUtf8ByteLength(sd.asURI().asString());
      case LLSDType.Binary:
        return 5 + sd.asBinary().length;
      case LLSDType.Date:
        return 9;
      case LLSDType.Map: {
        let size = 5; // '{' + uint32 count
        sd.asMap().forEach((v, k) => {
          size += 5 + this.getUtf8ByteLength(k);
          size += this.calculateBinarySize(v);
        });
        size += 1; // '}'
        return size;
      }
      case LLSDType.Array: {
        let size = 5; // '[' + uint32 count
        const arr = sd.asArray();
        for (let i = 0; i < arr.length; i++) {
          size += this.calculateBinarySize(arr[i]);
        }
        size += 1; // ']'
        return size;
      }
      default:
        return 1;
    }
  }

  public static encode(sd: LLSD): Uint8Array {
    return this.toBinary(sd);
  }

  public static toBinary(sd: LLSD): Uint8Array {
    const totalLen = this.calculateBinarySize(sd);
    const res = new Uint8Array(totalLen);
    const dv = new DataView(res.buffer, res.byteOffset, res.byteLength);
    this.writeBinaryDirect(sd, res, dv, 0);
    return res;
  }

  private static writeBinaryDirect(
    sd: LLSD,
    buffer: Uint8Array,
    dv: DataView,
    offset: number,
  ): number {
    switch (sd.type) {
      case LLSDType.Undefined:
        buffer[offset++] = 33; // '!'
        return offset;
      case LLSDType.Boolean:
        buffer[offset++] = sd.asBoolean() ? 49 : 48; // '1' or '0'
        return offset;
      case LLSDType.Integer:
        buffer[offset++] = 105; // 'i'
        dv.setInt32(offset, sd.asInteger(), false); // Big endian
        return offset + 4;
      case LLSDType.Real:
        buffer[offset++] = 114; // 'r'
        dv.setFloat64(offset, sd.asReal(), false); // Big endian
        return offset + 8;
      case LLSDType.UUID:
        buffer[offset++] = 117; // 'u'
        buffer.set(sd.asUUID().bytes, offset);
        return offset + 16;
      case LLSDType.String: {
        buffer[offset++] = 115; // 's'
        const s = sd.asString();
        const strLen = this.getUtf8ByteLength(s);
        dv.setUint32(offset, strLen, false); // Big endian
        offset += 4;
        if (strLen > 0) {
          this.textEncoder.encodeInto(
            s,
            buffer.subarray(offset, offset + strLen),
          );
          offset += strLen;
        }
        return offset;
      }
      case LLSDType.URI: {
        buffer[offset++] = 108; // 'l'
        const uriStr = sd.asURI().asString();
        const uriLen = this.getUtf8ByteLength(uriStr);
        dv.setUint32(offset, uriLen, false); // Big endian
        offset += 4;
        if (uriLen > 0) {
          this.textEncoder.encodeInto(
            uriStr,
            buffer.subarray(offset, offset + uriLen),
          );
          offset += uriLen;
        }
        return offset;
      }
      case LLSDType.Binary: {
        buffer[offset++] = 98; // 'b'
        const bin = sd.asBinary();
        dv.setUint32(offset, bin.length, false); // Big endian
        offset += 4;
        if (bin.length > 0) {
          buffer.set(bin, offset);
          offset += bin.length;
        }
        return offset;
      }
      case LLSDType.Date:
        buffer[offset++] = 100; // 'd'
        dv.setFloat64(offset, sd.asDate().secondsSinceEpoch, true); // Date is LE!
        return offset + 8;
      case LLSDType.Map: {
        buffer[offset++] = 123; // '{'
        const map = sd.asMap();
        dv.setUint32(offset, map.size, false);
        offset += 4;
        map.forEach((v, k) => {
          buffer[offset++] = 107; // 'k'
          const keyLen = this.getUtf8ByteLength(k);
          dv.setUint32(offset, keyLen, false);
          offset += 4;
          if (keyLen > 0) {
            this.textEncoder.encodeInto(
              k,
              buffer.subarray(offset, offset + keyLen),
            );
            offset += keyLen;
          }
          offset = this.writeBinaryDirect(v, buffer, dv, offset);
        });
        buffer[offset++] = 125; // '}'
        return offset;
      }
      case LLSDType.Array: {
        buffer[offset++] = 91; // '['
        const arr = sd.asArray();
        dv.setUint32(offset, arr.length, false);
        offset += 4;
        for (let i = 0; i < arr.length; i++) {
          offset = this.writeBinaryDirect(arr[i], buffer, dv, offset);
        }
        buffer[offset++] = 93; // ']'
        return offset;
      }
      default:
        buffer[offset++] = 33; // '!'
        return offset;
    }
  }

  public static decode(data: Uint8Array): LLSD {
    return this.fromBinary(data);
  }

  public static fromBinary(data: Uint8Array): LLSD {
    if (!data || data.length === 0) return LLSD.undefined;
    const reader = new BinaryReader(data);
    return reader.parse();
  }
}

class BinaryReader {
  private pos = 0;
  private dv: DataView;

  constructor(private data: Uint8Array) {
    let offset = 0;
    if (data.length >= 2 && data[0] === 60 && data[1] === 63) {
      // '<?'
      for (let i = 0; i < data.length; i++) {
        if (data[i] === 10) {
          // '\n'
          offset = i + 1;
          break;
        }
      }
    }
    this.pos = offset;
    this.dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  public parse(): LLSD {
    if (this.pos >= this.data.length) return LLSD.undefined;

    const tag = this.data[this.pos++];
    switch (tag) {
      case 33: // '!'
        return LLSD.undefined;
      case 49: // '1'
      case 116: // 't'
        return new LLSD(true);
      case 48: // '0'
      case 102: // 'f'
        return new LLSD(false);
      case 105: {
        // 'i'
        if (this.pos + 4 > this.data.length) return LLSD.undefined;
        const val = this.dv.getInt32(this.pos, false);
        this.pos += 4;
        return new LLSD(BigInt(val));
      }
      case 114: {
        // 'r'
        if (this.pos + 8 > this.data.length) return LLSD.undefined;
        const val = this.dv.getFloat64(this.pos, false);
        this.pos += 8;
        return new LLSD(val);
      }
      case 100: {
        // 'd'
        if (this.pos + 8 > this.data.length) return LLSD.undefined;
        const secs = this.dv.getFloat64(this.pos, true); // LE double
        this.pos += 8;
        return new LLSD(new LLDate(secs));
      }
      case 115: {
        // 's'
        if (this.pos + 4 > this.data.length) return LLSD.undefined;
        const len = this.dv.getUint32(this.pos, false);
        this.pos += 4;
        if (this.pos + len > this.data.length) return LLSD.undefined;
        const bytes = this.data.subarray(this.pos, this.pos + len);
        this.pos += len;
        return new LLSD(Buffer.from(bytes).toString("utf-8"));
      }
      case 117: {
        // 'u'
        if (this.pos + 16 > this.data.length) return LLSD.undefined;
        const bytes = this.data.subarray(this.pos, this.pos + 16);
        this.pos += 16;
        return new LLSD(new LLUUID(bytes));
      }
      case 108: {
        // 'l'
        if (this.pos + 4 > this.data.length) return LLSD.undefined;
        const len = this.dv.getUint32(this.pos, false);
        this.pos += 4;
        if (this.pos + len > this.data.length) return LLSD.undefined;
        const bytes = this.data.subarray(this.pos, this.pos + len);
        this.pos += len;
        return new LLSD(new LLURI(Buffer.from(bytes).toString("utf-8")));
      }
      case 98: {
        // 'b'
        if (this.pos + 4 > this.data.length) return LLSD.undefined;
        const len = this.dv.getUint32(this.pos, false);
        this.pos += 4;
        if (this.pos + len > this.data.length) return LLSD.undefined;
        const bytes = this.data.slice(this.pos, this.pos + len);
        this.pos += len;
        return new LLSD(bytes);
      }
      case 123: {
        // '{'
        if (this.pos + 4 > this.data.length) return LLSD.undefined;
        const count = this.dv.getUint32(this.pos, false);
        this.pos += 4;
        const map = new Map<string, LLSD>();
        for (let i = 0; i < count; i++) {
          if (this.pos >= this.data.length) break;
          const kTag = this.data[this.pos++];
          if (kTag !== 107 && kTag !== 115) {
            // 'k' or 's'
            break;
          }
          if (this.pos + 4 > this.data.length) break;
          const kLen = this.dv.getUint32(this.pos, false);
          this.pos += 4;
          if (this.pos + kLen > this.data.length) break;
          const kBytes = this.data.subarray(this.pos, this.pos + kLen);
          this.pos += kLen;
          const key = Buffer.from(kBytes).toString("utf-8");
          const val = this.parse();
          map.set(key, val);
        }
        if (this.pos < this.data.length && this.data[this.pos] === 125) {
          // '}'
          this.pos++;
        }
        return new LLSD(map);
      }
      case 91: {
        // '['
        if (this.pos + 4 > this.data.length) return LLSD.undefined;
        const count = this.dv.getUint32(this.pos, false);
        this.pos += 4;
        const list: LLSD[] = [];
        for (let i = 0; i < count; i++) {
          list.push(this.parse());
        }
        if (this.pos < this.data.length && this.data[this.pos] === 93) {
          // ']'
          this.pos++;
        }
        return new LLSD(list);
      }
      default:
        return LLSD.undefined;
    }
  }
}
