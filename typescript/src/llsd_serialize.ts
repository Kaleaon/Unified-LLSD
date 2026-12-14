import { LLSD, LLSDType } from './llsd.js';
import { LLUUID } from './lluuid.js';
import { LLDate } from './lldate.js';
import { LLURI } from './lluri.js';
import { XmlCodec } from './xml_codec.js';
import { BinaryCodec } from './binary_codec.js';
import { NotationCodec } from './notation_codec.js';

export class LLSDSerialize {
  public static readonly binaryHeader = BinaryCodec.binaryHeader;
  public static readonly notationHeader = NotationCodec.notationHeader;
  public static readonly xmlHeader = XmlCodec.xmlHeader;

  // --- XML ---
  public static toXML(sd: LLSD | any, withDeclaration = false): string {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return XmlCodec.toXML(llsd, withDeclaration);
  }

  public static fromXML(xml: string): LLSD {
    return XmlCodec.fromXML(xml);
  }

  // --- Binary ---
  public static calculateBinarySize(sd: LLSD | any): number {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return BinaryCodec.calculateBinarySize(llsd);
  }

  public static toBinary(sd: LLSD | any): Uint8Array {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return BinaryCodec.toBinary(llsd);
  }

  public static fromBinary(bytes: Uint8Array): LLSD {
    return BinaryCodec.fromBinary(bytes);
  }

  // --- Notation ---
  public static toNotation(sd: LLSD | any): string {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return NotationCodec.toNotation(llsd);
  }

  public static fromNotation(text: string): LLSD {
    return NotationCodec.fromNotation(text);
  }

  // --- JSON ---
  public static toJSON(sd: LLSD | any): string {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return JSON.stringify(LLSDSerialize.toJSONValue(llsd), null, 2);
  }

  public static toJSONValue(val: LLSD): any {
    switch (val.type) {
      case LLSDType.Undefined: return null;
      case LLSDType.Boolean: return val.asBoolean();
      case LLSDType.Integer: return val.asInteger();
      case LLSDType.Real: return val.asReal();
      case LLSDType.String: return val.asString();
      case LLSDType.UUID: return val.asUUID().toString();
      case LLSDType.Date: return val.asDate().toISOString();
      case LLSDType.URI: return val.asURI().toString();
      case LLSDType.Binary: return Buffer.from(val.asBinary()).toString('base64');
      case LLSDType.Map: {
        const res: Record<string, any> = {};
        val.asMap().forEach((v, k) => {
          res[k] = LLSDSerialize.toJSONValue(v);
        });
        return res;
      }
      case LLSDType.Array:
        return val.asArray().map(item => LLSDSerialize.toJSONValue(item));
    }
  }

  public static fromJSON(jsonStr: string): LLSD {
    const obj = JSON.parse(jsonStr);
    return LLSDSerialize.fromJSObject(obj);
  }

  public static toJSObject(val: LLSD): any {
    switch (val.type) {
      case LLSDType.Undefined: return null;
      case LLSDType.Boolean: return val.asBoolean();
      case LLSDType.Integer: return val.asInteger();
      case LLSDType.Real: return val.asReal();
      case LLSDType.String: return val.asString();
      case LLSDType.UUID: return val.asUUID().toString();
      case LLSDType.Date: return val.asDate().date;
      case LLSDType.URI: return val.asURI().toString();
      case LLSDType.Binary: return val.asBinary();
      case LLSDType.Map: {
        const res: Record<string, any> = {};
        val.asMap().forEach((v, k) => {
          res[k] = LLSDSerialize.toJSObject(v);
        });
        return res;
      }
      case LLSDType.Array:
        return val.asArray().map(item => LLSDSerialize.toJSObject(item));
    }
  }

  public static fromJSObject(obj: any): LLSD {
    if (obj === null || obj === undefined) return LLSD.undefined;
    if (obj instanceof LLSD) return obj;
    if (typeof obj === 'boolean') return new LLSD(obj, LLSDType.Boolean);
    if (typeof obj === 'bigint') return new LLSD(obj, LLSDType.Integer);
    if (typeof obj === 'number') {
      return Number.isInteger(obj) ? new LLSD(obj, LLSDType.Integer) : new LLSD(obj, LLSDType.Real);
    }
    if (obj instanceof Date) return new LLSD(new LLDate(obj), LLSDType.Date);
    if (obj instanceof Uint8Array) return new LLSD(obj, LLSDType.Binary);
    if (typeof obj === 'string') {
      if (LLUUID.validate(obj)) return new LLSD(new LLUUID(obj), LLSDType.UUID);
      if (obj.startsWith('http://') || obj.startsWith('https://')) return new LLSD(new LLURI(obj), LLSDType.URI);
      return new LLSD(obj, LLSDType.String);
    }
    if (Array.isArray(obj)) {
      return new LLSD(obj.map(item => LLSDSerialize.fromJSObject(item)), LLSDType.Array);
    }
    if (typeof obj === 'object') {
      const m = new Map<string, LLSD>();
      for (const [k, v] of Object.entries(obj)) {
        m.set(k, LLSDSerialize.fromJSObject(v));
      }
      return new LLSD(m, LLSDType.Map);
    }
    return LLSD.undefined;
  }

  // --- Auto-detect Parse ---
  public static parse(data: Uint8Array | string): LLSD {
    if (data instanceof Uint8Array) {
      if (data.length === 0) {
        return LLSD.undefined;
      }
      if (data.length >= 2 && data[0] === 60 && data[1] === 63) { // '<?'
        const headerStr = Buffer.from(data.subarray(0, Math.min(64, data.length))).toString('ascii');
        if (headerStr.includes('llsd/binary')) {
          return BinaryCodec.fromBinary(data);
        }
        if (headerStr.includes('llsd/notation')) {
          return NotationCodec.fromNotation(Buffer.from(data).toString('utf-8'));
        }
        if (headerStr.includes('xml') || headerStr.includes('llsd')) {
          return XmlCodec.fromXML(Buffer.from(data).toString('utf-8'));
        }
      }
      if (data.length >= 6 && data[0] === 60) { // '<'
        const prefix = Buffer.from(data.subarray(0, Math.min(16, data.length))).toString('ascii').trimStart();
        if (prefix.startsWith('<llsd')) {
          return XmlCodec.fromXML(Buffer.from(data).toString('utf-8'));
        }
      }
      return BinaryCodec.fromBinary(data);
    } else if (typeof data === 'string') {
      const trimmed = data.trimStart();
      if (trimmed.startsWith('<')) {
        return XmlCodec.fromXML(data);
      }
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          return LLSDSerialize.fromJSON(trimmed);
        } catch {
          return NotationCodec.fromNotation(data);
        }
      }
      return NotationCodec.fromNotation(data);
    }
    return LLSD.undefined;
  }
}
