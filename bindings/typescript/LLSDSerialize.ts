// Backwards-compatible wrapper delegating to canonical @unified-llsd/typescript
import {
  LLSDSerialize as CanonicalLLSDSerialize,
  LLSD,
} from "@unified-llsd/typescript";
import { LLSDValue } from "./LLSD.js";

function unwrap(val: LLSDValue | LLSD | any): LLSD | any {
  return val instanceof LLSDValue ? val.toLLSD() : val;
}

export class LLSDSerialize {
  public static readonly BINARY_HEADER = CanonicalLLSDSerialize.BINARY_HEADER;
  public static readonly NOTATION_HEADER =
    CanonicalLLSDSerialize.NOTATION_HEADER;
  public static readonly XML_HEADER = CanonicalLLSDSerialize.XML_HEADER;

  public static readonly LLSD_WRAPPER_REGEX =
    CanonicalLLSDSerialize.LLSD_WRAPPER_REGEX;
  public static readonly LLSD_TAG_REGEX = CanonicalLLSDSerialize.LLSD_TAG_REGEX;

  public static parse(data: string | Uint8Array): LLSDValue {
    return LLSDValue.fromLLSD(CanonicalLLSDSerialize.parse(data));
  }

  public static toJSON(value: LLSDValue | LLSD | any): string {
    return CanonicalLLSDSerialize.toJSON(unwrap(value));
  }

  public static fromJSON(jsonStr: string): LLSDValue {
    return LLSDValue.fromLLSD(CanonicalLLSDSerialize.fromJSON(jsonStr));
  }

  public static toNotation(value: LLSDValue | LLSD | any): string {
    return CanonicalLLSDSerialize.toNotation(unwrap(value));
  }

  public static fromNotation(notationStr: string): LLSDValue {
    return LLSDValue.fromLLSD(CanonicalLLSDSerialize.fromNotation(notationStr));
  }

  private static readonly BINARY_HEADER_BYTES = new TextEncoder().encode(
    CanonicalLLSDSerialize.BINARY_HEADER + "\n",
  );

  public static calculateBinarySize(value: LLSDValue | LLSD | any): number {
    return CanonicalLLSDSerialize.calculateBinarySize(unwrap(value));
  }

  public static toBinary(value: LLSDValue | LLSD | any): Uint8Array {
    const body = CanonicalLLSDSerialize.toBinary(unwrap(value));
    const header = LLSDSerialize.BINARY_HEADER_BYTES;
    const result = new Uint8Array(header.length + body.length);
    result.set(header, 0);
    result.set(body, header.length);
    return result;
  }

  public static fromBinary(data: Uint8Array): LLSDValue {
    return LLSDValue.fromLLSD(CanonicalLLSDSerialize.fromBinary(data));
  }

  public static toXML(
    value: LLSDValue | LLSD | any,
    withDeclaration = false,
  ): string {
    return CanonicalLLSDSerialize.toXML(unwrap(value), withDeclaration);
  }

  public static fromXML(xmlStr: string): LLSDValue {
    return LLSDValue.fromLLSD(CanonicalLLSDSerialize.fromXML(xmlStr));
  }
}
