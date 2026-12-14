import { LLSD } from './llsd.js';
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
      return NotationCodec.fromNotation(data);
    }
    return LLSD.undefined;
  }
}
