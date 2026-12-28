import { LLSD, LLSDType } from "./llsd.js";
import { LLUUID } from "./lluuid.js";
import { LLDate } from "./lldate.js";
import { LLURI } from "./lluri.js";
import { XmlCodec } from "./xml_codec.js";
import { BinaryCodec } from "./binary_codec.js";
import { NotationCodec } from "./notation_codec.js";

export class LLSDSerialize {
  public static readonly binaryHeader = BinaryCodec.binaryHeader;
  public static readonly notationHeader = NotationCodec.notationHeader;
  public static readonly xmlHeader = XmlCodec.xmlHeader;

  public static readonly BINARY_HEADER = "<?llsd/binary?>";
  public static readonly NOTATION_HEADER = "<?llsd/notation?>";
  public static readonly XML_HEADER = "<?xml";

  public static readonly LLSD_WRAPPER_REGEX = /<llsd>([\s\S]*?)<\/llsd>/i;
  public static readonly LLSD_TAG_REGEX =
    /<([a-zA-Z0-9]+)(?:\s+encoding="([^"]+)")?>|<\/([a-zA-Z0-9]+)>|<(undef)\/>/gi;

  // --- JSON ---
  public static toJSON(sd: LLSD | any): string {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return JSON.stringify(LLSDSerialize.toJSONValue(llsd), null, 2);
  }

  public static toJSONValue(val: LLSD): any {
    switch (val.type) {
      case LLSDType.Undefined:
        return null;
      case LLSDType.Boolean:
        return val.asBoolean();
      case LLSDType.Integer:
        return val.asInteger();
      case LLSDType.Real:
        return val.asReal();
      case LLSDType.String:
        return val.asString();
      case LLSDType.UUID:
        return val.asUUID().toString();
      case LLSDType.Date:
        return val.asDate().toISOString();
      case LLSDType.URI:
        return val.asURI().toString();
      case LLSDType.Binary:
        return Buffer.from(val.asBinary()).toString("base64");
      case LLSDType.Map: {
        const res: Record<string, any> = {};
        val.asMap().forEach((v, k) => {
          res[k] = LLSDSerialize.toJSONValue(v);
        });
        return res;
      }
      case LLSDType.Array:
        return val.asArray().map((item) => LLSDSerialize.toJSONValue(item));
      default:
        return null;
    }
  }

  public static fromJSON(jsonStr: string): LLSD {
    const obj = JSON.parse(jsonStr);
    return LLSDSerialize.fromJSObject(obj);
  }

  public static toJSObject(val: LLSD): any {
    switch (val.type) {
      case LLSDType.Undefined:
        return null;
      case LLSDType.Boolean:
        return val.asBoolean();
      case LLSDType.Integer:
        return val.asInteger();
      case LLSDType.Real:
        return val.asReal();
      case LLSDType.String:
        return val.asString();
      case LLSDType.UUID:
        return val.asUUID().toString();
      case LLSDType.Date:
        return val.asDate().date;
      case LLSDType.URI:
        return val.asURI().toString();
      case LLSDType.Binary:
        return val.asBinary();
      case LLSDType.Map: {
        const res: Record<string, any> = {};
        val.asMap().forEach((v, k) => {
          res[k] = LLSDSerialize.toJSObject(v);
        });
        return res;
      }
      case LLSDType.Array:
        return val.asArray().map((item) => LLSDSerialize.toJSObject(item));
      default:
        return null;
    }
  }

  public static fromJSObject(obj: any): LLSD {
    if (obj === null || obj === undefined) return LLSD.undefined;
    if (obj instanceof LLSD) return obj;
    if (typeof obj === "object" && typeof obj.toLLSD === "function")
      return obj.toLLSD();
    if (typeof obj === "boolean") return LLSD.boolean(obj);
    if (typeof obj === "bigint") return LLSD.integer(obj);
    if (typeof obj === "number") {
      return Number.isInteger(obj) ? LLSD.integer(obj) : LLSD.real(obj);
    }
    if (obj instanceof Date) return LLSD.date(new LLDate(obj));
    if (obj instanceof Uint8Array) return LLSD.binary(obj);
    if (typeof obj === "string") {
      if (LLUUID.validate(obj)) return LLSD.uuid(obj);
      if (obj.startsWith("http://") || obj.startsWith("https://"))
        return LLSD.uri(new LLURI(obj));
      return LLSD.string(obj);
    }
    if (Array.isArray(obj)) {
      return LLSD.array(obj.map((item) => LLSDSerialize.fromJSObject(item)));
    }
    if (typeof obj === "object") {
      const mapObj: Record<string, LLSD> = {};
      for (const [k, v] of Object.entries(obj)) {
        mapObj[k] = LLSDSerialize.fromJSObject(v);
      }
      return LLSD.map(mapObj);
    }
    return LLSD.undefined;
  }

  // --- XML ---
  public static toXML(sd: LLSD | any, withDeclaration = false): string {
    const llsd = sd instanceof LLSD ? sd : new LLSD(sd);
    return XmlCodec.toXML(llsd, withDeclaration);
  }

  public static xmlEscape(s: string): string {
    return XmlCodec.xmlEscape(s);
  }

  public static xmlUnescape(s: string): string {
    return XmlCodec.xmlUnescape(s);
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

  // --- Auto-detect Parse ---
  public static parse(data: Uint8Array | string): LLSD {
    if (data instanceof Uint8Array) {
      if (data.length === 0) {
        return LLSD.undefined;
      }
      if (data.length >= 2 && data[0] === 60 && data[1] === 63) {
        // '<?'
        const headerStr = Buffer.from(
          data.subarray(0, Math.min(64, data.length)),
        ).toString("ascii");
        if (headerStr.includes("llsd/binary")) {
          return BinaryCodec.fromBinary(data);
        }
        if (headerStr.includes("llsd/notation")) {
          return NotationCodec.fromNotation(
            Buffer.from(data).toString("utf-8"),
          );
        }
        if (headerStr.includes("xml") || headerStr.includes("llsd")) {
          return XmlCodec.fromXML(Buffer.from(data).toString("utf-8"));
        }
      }
      if (data.length >= 6 && data[0] === 60) {
        // '<'
        const prefix = Buffer.from(data.subarray(0, Math.min(16, data.length)))
          .toString("ascii")
          .trimStart();
        if (prefix.startsWith("<llsd")) {
          return XmlCodec.fromXML(Buffer.from(data).toString("utf-8"));
        }
      }
      return BinaryCodec.fromBinary(data);
    } else if (typeof data === "string") {
      const trimmed = data.trimStart();
      if (trimmed.startsWith("<")) {
        return XmlCodec.fromXML(data);
      }
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          return this.fromJSON(trimmed);
        } catch {
          return NotationCodec.fromNotation(data);
        }
      }
      return NotationCodec.fromNotation(data);
    }
    return LLSD.undefined;
  }
}
