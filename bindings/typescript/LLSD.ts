// Backwards-compatible wrapper delegating to canonical @unified-llsd/typescript
import {
  LLSD,
  LLSDType,
  LLSDException,
  LLUUID,
  LLDate,
  LLSDDate,
  LLURI,
  LLSDURI,
  LLSDBinary,
} from "@unified-llsd/typescript";

export {
  LLSD,
  LLSDType,
  LLSDException,
  LLUUID,
  LLDate,
  LLSDDate,
  LLURI,
  LLSDURI,
  LLSDBinary,
};

/**
 * Legacy @unified-llsd/viewer LLSDValue wrapper backed by canonical @unified-llsd/typescript LLSD.
 * Preserves .isUndefined() method, .asArray/.asMap property getters, and LLSDBinary return from .asBinary().
 */
export class LLSDValue {
  private readonly inner: LLSD;

  public get type(): LLSDType {
    return this.inner.type;
  }

  constructor(
    typeOrInner: LLSDType | LLSD = LLSDType.UNDEFINED,
    rawValue: any = null,
  ) {
    if (typeOrInner instanceof LLSD) {
      this.inner = typeOrInner;
    } else if (typeOrInner === LLSDType.UNDEFINED) {
      this.inner = LLSD.undefined;
    } else {
      this.inner = new LLSD(rawValue, typeOrInner);
    }
  }

  public toLLSD(): LLSD {
    return this.inner;
  }

  public static fromLLSD(sd: LLSD): LLSDValue {
    return new LLSDValue(sd);
  }

  public static undefined(): LLSDValue {
    return new LLSDValue(LLSD.undefined);
  }

  public static boolean(val: boolean): LLSDValue {
    return new LLSDValue(LLSD.boolean(val));
  }

  public static integer(val: number | bigint): LLSDValue {
    return new LLSDValue(LLSD.integer(val));
  }

  public static real(val: number): LLSDValue {
    return new LLSDValue(LLSD.real(val));
  }

  public static string(val: string): LLSDValue {
    return new LLSDValue(LLSD.string(val));
  }

  public static uuid(val: LLUUID | string): LLSDValue {
    return new LLSDValue(LLSD.uuid(val));
  }

  public static date(val: LLSDDate | Date | string | number): LLSDValue {
    return new LLSDValue(LLSD.date(val));
  }

  public static uri(val: LLSDURI | string): LLSDValue {
    return new LLSDValue(LLSD.uri(val));
  }

  public static binary(val: LLSDBinary | Uint8Array | number[]): LLSDValue {
    return new LLSDValue(LLSD.binary(val));
  }

  public static map(
    entries?: Record<string, LLSDValue | LLSD> | Map<string, LLSDValue | LLSD>,
  ): LLSDValue {
    const mapObj = new Map<string, LLSD>();
    if (entries) {
      if (entries instanceof Map) {
        entries.forEach((v, k) =>
          mapObj.set(k, v instanceof LLSDValue ? v.toLLSD() : new LLSD(v)),
        );
      } else {
        for (const [k, v] of Object.entries(entries)) {
          mapObj.set(k, v instanceof LLSDValue ? v.toLLSD() : new LLSD(v));
        }
      }
    }
    return new LLSDValue(new LLSD(mapObj, LLSDType.MAP));
  }

  public static array(items?: Array<LLSDValue | LLSD>): LLSDValue {
    const arr = items
      ? items.map((v) => (v instanceof LLSDValue ? v.toLLSD() : new LLSD(v)))
      : [];
    return new LLSDValue(new LLSD(arr, LLSDType.ARRAY));
  }

  public static fromJSObject(obj: any): LLSDValue {
    if (obj instanceof LLSDValue) return obj;
    return new LLSDValue(LLSD.fromJSObject(obj));
  }

  public isUndefined(): boolean {
    return this.inner.isUndefined;
  }

  public asBoolean(): boolean {
    return this.inner.asBoolean();
  }

  public asInteger(): number {
    return this.inner.asInteger();
  }

  public asBigInt(): bigint {
    return this.inner.asBigInt();
  }

  public asReal(): number {
    return this.inner.asReal();
  }

  public asString(): string {
    return this.inner.asString();
  }

  public asUUID(): LLUUID {
    return this.inner.asUUID();
  }

  public asDate(): LLSDDate {
    return this.inner.asDate();
  }

  public asURI(): LLSDURI {
    return this.inner.asURI();
  }

  public asBinary(): LLSDBinary {
    return new LLSDBinary(this.inner.asBinary());
  }

  public get(key: string): LLSDValue {
    return new LLSDValue(this.inner.get(key));
  }

  public getAt(index: number): LLSDValue {
    return new LLSDValue(this.inner.getAt(index));
  }

  public get asMap(): Map<string, LLSDValue> {
    const res = new Map<string, LLSDValue>();
    this.inner.asMap().forEach((v, k) => res.set(k, new LLSDValue(v)));
    return res;
  }

  public get asArray(): LLSDValue[] {
    return this.inner.asArray().map((item) => new LLSDValue(item));
  }
}
