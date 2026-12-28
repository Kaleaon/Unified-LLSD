import test from "node:test";
import assert from "node:assert";
import {
  LLSD,
  LLSDValue,
  LLUUID,
  LLDate,
  LLSDDate,
  LLURI,
  LLSDSerialize,
  Vector2,
  Vector3,
  JointInfluence,
  GLTFMaterialAdapter,
  MeshBlockAdapter,
  TextureTransformAdapter,
  DetailLevel,
  CapabilityClient,
  EventQueueClient,
  UIComponent,
  sanitizeCSSFocusRules,
} from "../index.js";

test("64-bit integer handling", () => {
  const bigInt = 9223372036854775807n;
  const sd = new LLSD(bigInt);
  assert.strictEqual(sd.asBigInt(), bigInt);
});

test("Binary date LE endianness", () => {
  const sd = new LLSD(new LLDate(123456789.0));
  const bin = LLSDSerialize.toBinary(sd);
  const back = LLSDSerialize.fromBinary(bin);
  assert.strictEqual(
    Math.abs(back.asDate().secondsSinceEpoch - 123456789.0) < 0.001,
    true,
  );
});

test("Notation roundtrip integer", () => {
  const sd = new LLSD(42n);
  const notation = LLSDSerialize.toNotation(sd);
  assert.strictEqual(notation, "i42");
  const back = LLSDSerialize.fromNotation(notation);
  assert.strictEqual(back.asBigInt(), 42n);
});

test("XML scalar and special values", () => {
  const undefVal = LLSDSerialize.fromXML("<llsd><undef/></llsd>");
  assert.strictEqual(undefVal.isUndefined, true);

  const emptyStr1 = LLSDSerialize.fromXML("<llsd><string/></llsd>");
  assert.strictEqual(emptyStr1.asString(), "");

  const emptyStr2 = LLSDSerialize.fromXML("<llsd><string></string></llsd>");
  assert.strictEqual(emptyStr2.asString(), "");

  const escXml =
    "<llsd><string>a &amp; b &lt; c &gt; &quot; d &apos; e &#39; f</string></llsd>";
  const parsedEsc = LLSDSerialize.fromXML(escXml);
  assert.strictEqual(parsedEsc.asString(), "a & b < c > \" d ' e ' f");

  const serializedEsc = LLSDSerialize.toXML(parsedEsc);
  assert.strictEqual(
    serializedEsc.includes("a &amp; b &lt; c &gt; &quot; d &apos; e &apos; f"),
    true,
  );

  const uuidStr = "d7be4a36-22a7-47b1-9f22-921c17242e20";
  const parsedUuid = LLSDSerialize.fromXML(
    `<llsd><uuid>${uuidStr}</uuid></llsd>`,
  );
  assert.strictEqual(parsedUuid.asUUID().toString(), uuidStr);

  const dateStr = "2023-05-15T12:00:00.000Z";
  const parsedDate = LLSDSerialize.fromXML(
    `<llsd><date>${dateStr}</date></llsd>`,
  );
  assert.strictEqual(parsedDate.asDate().toISOString(), dateStr);

  const parsedBin = LLSDSerialize.fromXML(
    '<llsd><binary encoding="base64">SGVsbG8gV29ybGQ=</binary></llsd>',
  );
  assert.strictEqual(
    Buffer.from(parsedBin.asBinary()).toString("utf8"),
    "Hello World",
  );
});

test("XML nested containers roundtrip", () => {
  const map = new Map<string, LLSD>();
  map.set("int", new LLSD(100n));
  map.set("bool", new LLSD(true));
  map.set("str", new LLSD("<test>"));
  map.set("arr", new LLSD([new LLSD(1n), new LLSD("two"), new LLSD(false)]));

  const sd = new LLSD(map);

  const xml = LLSDSerialize.toXML(sd, true);
  assert.strictEqual(xml.startsWith('<?xml version="1.0" ?>\n'), true);
  assert.strictEqual(
    xml.includes("<key>int</key><integer>100</integer>"),
    true,
  );
  assert.strictEqual(
    xml.includes("<key>str</key><string>&lt;test&gt;</string>"),
    true,
  );

  const back = LLSDSerialize.fromXML(xml);
  assert.strictEqual(back.get("int").asBigInt(), 100n);
  assert.strictEqual(back.get("bool").asBoolean(), true);
  assert.strictEqual(back.get("str").asString(), "<test>");
  assert.strictEqual(back.get("arr").get(0).asBigInt(), 1n);
  assert.strictEqual(back.get("arr").get(1).asString(), "two");
  assert.strictEqual(back.get("arr").get(2).asBoolean(), false);
});

test("Notation roundtrip nested containers", () => {
  const innerMap = new Map<string, LLSD>([
    ["a", new LLSD(100n)],
    ["b", new LLSD("hello world")],
    ["c", new LLSD([new LLSD(1n), new LLSD(2n), new LLSD(true)])],
  ]);
  const outerMap = new Map<string, LLSD>([
    ["inner", new LLSD(innerMap)],
    ["flag", new LLSD(false)],
    [
      "list",
      new LLSD([
        new LLSD("item1"),
        new LLSD(new Map<string, LLSD>([["key", new LLSD("value")]])),
      ]),
    ],
  ]);

  const outerSD = new LLSD(outerMap);
  const notation = LLSDSerialize.toNotation(outerSD);
  const parsed = LLSDSerialize.fromNotation(notation);

  assert.strictEqual(parsed.get("inner").get("a").asBigInt(), 100n);
  assert.strictEqual(parsed.get("inner").get("b").asString(), "hello world");
  assert.strictEqual(parsed.get("inner").get("c").get(0).asBigInt(), 1n);
  assert.strictEqual(parsed.get("inner").get("c").get(2).asBoolean(), true);
  assert.strictEqual(parsed.get("flag").asBoolean(), false);
  assert.strictEqual(parsed.get("list").get(0).asString(), "item1");
  assert.strictEqual(parsed.get("list").get(1).get("key").asString(), "value");
});

test("Notation roundtrip reals and escapes", () => {
  const posReal = new LLSD(3.14159);
  const posParsed = LLSDSerialize.fromNotation(
    LLSDSerialize.toNotation(posReal),
  );
  assert.strictEqual(Math.abs(posParsed.asReal() - 3.14159) < 0.00001, true);

  const nanVal = new LLSD(NaN);
  const nanParsed = LLSDSerialize.fromNotation(
    LLSDSerialize.toNotation(nanVal),
  );
  assert.strictEqual(isNaN(nanParsed.asReal()), true);

  const infVal = new LLSD(Infinity);
  const infParsed = LLSDSerialize.fromNotation(
    LLSDSerialize.toNotation(infVal),
  );
  assert.strictEqual(
    !isFinite(infParsed.asReal()) && infParsed.asReal() > 0,
    true,
  );

  const escapedStr = new LLSD("Line1\nLine2\t'escaped\\quote'");
  const strNotation = LLSDSerialize.toNotation(escapedStr);
  const strParsed = LLSDSerialize.fromNotation(strNotation);
  assert.strictEqual(strParsed.asString(), "Line1\nLine2\t'escaped\\quote'");
});

test("Notation typed scalars", () => {
  const uuidVal = new LLUUID("d7b9a528-1b2c-4e3f-a5a6-7b8c9d0e1f2a");
  const uuidSD = new LLSD(uuidVal);
  const uuidParsed = LLSDSerialize.fromNotation(
    LLSDSerialize.toNotation(uuidSD),
  );
  assert.strictEqual(uuidParsed.asUUID().toString(), uuidVal.toString());

  const dateVal = new LLDate(1672531199.0);
  const dateSD = new LLSD(dateVal);
  const dateParsed = LLSDSerialize.fromNotation(
    LLSDSerialize.toNotation(dateSD),
  );
  assert.strictEqual(
    Math.abs(dateParsed.asDate().secondsSinceEpoch - 1672531199.0) < 0.001,
    true,
  );

  const uriVal = new LLURI("https://secondlife.com/api/test");
  const uriSD = new LLSD(uriVal);
  const uriParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(uriSD));
  assert.strictEqual(
    uriParsed.asURI().asString(),
    "https://secondlife.com/api/test",
  );

  const binVal = new Uint8Array([0x01, 0x02, 0x03, 0xff, 0x00, 0xab]);
  const binSD = new LLSD(binVal);
  const binParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(binSD));
  assert.deepStrictEqual(binParsed.asBinary(), binVal);

  const undefParsed = LLSDSerialize.fromNotation("!");
  assert.strictEqual(undefParsed.isUndefined, true);
});

test("Keyboard focus and activation handlers on UI components", () => {
  let activated = 0;
  let prevented = false;

  const listeners: Record<string, (evt: any) => void> = {};
  const mockElement = {
    tagName: "CANVAS",
    attributes: {} as Record<string, string>,
    style: {} as Record<string, string>,
    tabIndex: -1,
    setAttribute(name: string, value: string) {
      this.attributes[name] = value;
    },
    addEventListener(evt: string, fn: (evt: any) => void) {
      listeners[evt] = fn;
    },
    removeEventListener(evt: string) {
      delete listeners[evt];
    },
  };

  const comp = new UIComponent(mockElement, {
    onClick: () => {
      activated++;
    },
    label: "Render Canvas Controls",
  });

  // Verify tabindex="0" set
  assert.strictEqual(mockElement.attributes["tabindex"], "0");
  assert.strictEqual(mockElement.tabIndex, 0);

  // Verify focus ring styles applied
  assert.strictEqual(mockElement.style["outline"], "2px solid #005fcc");
  assert.strictEqual(mockElement.style["outlineOffset"], "2px");

  // Test Enter activation
  listeners["keydown"]({ key: "Enter" });
  assert.strictEqual(activated, 1);

  // Test Space activation with preventDefault
  listeners["keydown"]({
    key: " ",
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.strictEqual(activated, 2);
  assert.strictEqual(prevented, true);

  comp.destroy();
});

test("Replace outline: none rules with high-contrast focus rings", () => {
  const rawCSS = ".control:focus { outline: none; } div:focus { outline: 0; }";
  const cleanCSS = sanitizeCSSFocusRules(rawCSS);

  assert.strictEqual(cleanCSS.includes("outline: none"), false);
  assert.strictEqual(cleanCSS.includes("outline: 0"), false);
  assert.strictEqual(
    cleanCSS.includes("outline: 2px solid #005fcc; outline-offset: 2px;"),
    true,
  );
  assert.strictEqual(cleanCSS.includes(":focus-visible"), true);
});

test("Two-pass direct single-buffer binary serialization", () => {
  const mapData = new Map<string, LLSD>();
  mapData.set("name", new LLSD("Test Avatar 😀"));
  mapData.set("balance", new LLSD(500n));
  mapData.set("active", new LLSD(true));
  mapData.set("empty_map", LLSD.emptyMap());
  mapData.set("empty_arr", LLSD.emptyArray());

  const root = new LLSD(mapData);
  const size = LLSDSerialize.calculateBinarySize(root);
  const bytes = LLSDSerialize.toBinary(root);

  assert.strictEqual(bytes.length, size);

  const back = LLSDSerialize.fromBinary(bytes);
  assert.strictEqual(back.get("name").asString(), "Test Avatar 😀");
  assert.strictEqual(back.get("balance").asBigInt(), 500n);
  assert.strictEqual(back.get("active").asBoolean(), true);
  assert.strictEqual(back.get("empty_map").asMap().size, 0);
  assert.strictEqual(back.get("empty_arr").asArray().length, 0);
});

test("Binary roundtrip all types", () => {
  const uuid = new LLUUID("d7be0172-11c5-4927-a0d4-123456789abc");
  const date = new LLDate(1700000000);
  const uri = new LLURI("http://example.com/api");
  const blob = new Uint8Array([1, 2, 3, 255, 0, 128]);

  const innerMap = new Map<string, LLSD>([
    ["uuid_key", new LLSD(uuid)],
    ["uri_key", new LLSD(uri)],
    ["blob_key", new LLSD(blob)],
    ["str_key", new LLSD("Hello World")],
  ]);

  const arr = [
    LLSD.undefined,
    new LLSD(true),
    new LLSD(false),
    new LLSD(100n),
    new LLSD(3.14159),
    new LLSD(innerMap),
  ];

  const rootMap = new Map<string, LLSD>([
    ["array_val", new LLSD(arr)],
    ["date_val", new LLSD(date)],
    ["name", new LLSD("Grid Capability")],
  ]);

  const root = new LLSD(rootMap);
  const bin = LLSDSerialize.toBinary(root);
  const back = LLSDSerialize.fromBinary(bin);

  assert.strictEqual(back.get("name").asString(), "Grid Capability");
  assert.strictEqual(
    Math.abs(back.get("date_val").asDate().secondsSinceEpoch - 1700000000) <
      0.001,
    true,
  );

  const backArr = back.get("array_val");
  assert.strictEqual(backArr.get(0).isUndefined, true);
  assert.strictEqual(backArr.get(1).asBoolean(), true);
  assert.strictEqual(backArr.get(2).asBoolean(), false);
  assert.strictEqual(backArr.get(3).asBigInt(), 100n);
  assert.strictEqual(
    Math.abs(backArr.get(4).asReal() - 3.14159) < 0.0001,
    true,
  );

  const backInnerMap = backArr.get(5);
  assert.strictEqual(
    backInnerMap.get("uuid_key").asUUID().toString(),
    "d7be0172-11c5-4927-a0d4-123456789abc",
  );
  assert.strictEqual(
    backInnerMap.get("uri_key").asURI().asString(),
    "http://example.com/api",
  );
  assert.deepStrictEqual(backInnerMap.get("blob_key").asBinary(), blob);
  assert.strictEqual(backInnerMap.get("str_key").asString(), "Hello World");
});

test("Notation roundtrip all types", () => {
  const uuid = new LLUUID("d7be0172-11c5-4927-a0d4-123456789abc");
  const date = new LLDate("2023-05-01T12:00:00.000Z");
  const uri = new LLURI("http://secondlife.com");
  const blob = new Uint8Array([10, 20, 30]);

  const map = new Map<string, LLSD>([
    ["u", new LLSD(uuid)],
    ["d", new LLSD(date)],
    ["l", new LLSD(uri)],
    ["b", new LLSD(blob)],
    ["s", new LLSD("test string")],
    ["arr", new LLSD([new LLSD(1n), new LLSD("item2")])],
  ]);

  const root = new LLSD(map);
  const notation = LLSDSerialize.toNotation(root);
  const back = LLSDSerialize.fromNotation(notation);

  assert.strictEqual(
    back.get("u").asUUID().toString(),
    "d7be0172-11c5-4927-a0d4-123456789abc",
  );
  assert.strictEqual(back.get("l").asURI().asString(), "http://secondlife.com");
  assert.deepStrictEqual(back.get("b").asBinary(), blob);
  assert.strictEqual(back.get("s").asString(), "test string");
  assert.strictEqual(back.get("arr").get(0).asBigInt(), 1n);
  assert.strictEqual(back.get("arr").get(1).asString(), "item2");
});

test("XML roundtrip all types", () => {
  const uuid = new LLUUID("d7be0172-11c5-4927-a0d4-123456789abc");
  const date = new LLDate("2023-05-01T12:00:00.000Z");
  const uri = new LLURI("http://secondlife.com");
  const blob = new Uint8Array([10, 20, 30]);

  const map = new Map<string, LLSD>([
    ["u", new LLSD(uuid)],
    ["d", new LLSD(date)],
    ["l", new LLSD(uri)],
    ["b", new LLSD(blob)],
    ["s", new LLSD("xml string & <tag>")],
    ["i", new LLSD(12345n)],
    ["r", new LLSD(2.718)],
    ["bool", new LLSD(true)],
    ["undef", LLSD.undefined],
  ]);

  const root = new LLSD(map);
  const xml = LLSDSerialize.toXML(root, true);
  const back = LLSDSerialize.fromXML(xml);

  assert.strictEqual(
    back.get("u").asUUID().toString(),
    "d7be0172-11c5-4927-a0d4-123456789abc",
  );
  assert.strictEqual(back.get("l").asURI().asString(), "http://secondlife.com");
  assert.deepStrictEqual(back.get("b").asBinary(), blob);
  assert.strictEqual(back.get("s").asString(), "xml string & <tag>");
  assert.strictEqual(back.get("i").asBigInt(), 12345n);
  assert.strictEqual(Math.abs(back.get("r").asReal() - 2.718) < 0.001, true);
  assert.strictEqual(back.get("bool").asBoolean(), true);
  assert.strictEqual(back.get("undef").isUndefined, true);
});

test("Container Inspection API: asMap(), asArray(), size", () => {
  const mapData = new Map<string, LLSD>();
  mapData.set("a", new LLSD("valA"));
  mapData.set("b", new LLSD(100n));

  const mapSD = new LLSD(mapData);
  assert.strictEqual(mapSD.size, 2);
  assert.strictEqual(mapSD.asMap().get("a")?.asString(), "valA");
  assert.strictEqual(mapSD.asArray().length, 0);

  const arrayData = [new LLSD("item1"), new LLSD("item2"), new LLSD("item3")];
  const arraySD = new LLSD(arrayData);
  assert.strictEqual(arraySD.size, 3);
  assert.strictEqual(arraySD.asArray().length, 3);
  assert.strictEqual(arraySD.asMap().size, 0);

  const scalarSD = new LLSD(42);
  assert.strictEqual(scalarSD.size, 0);
  assert.strictEqual(scalarSD.asMap().size, 0);
  assert.strictEqual(scalarSD.asArray().length, 0);
});

test("LLSDSerialize facade delegation & auto-detect parse", () => {
  const sd = new LLSD("Facade Test");

  // XML facade
  const xml = LLSDSerialize.toXML(sd);
  assert.strictEqual(xml.includes("<string>Facade Test</string>"), true);
  assert.strictEqual(LLSDSerialize.fromXML(xml).asString(), "Facade Test");

  // Binary facade
  const bin = LLSDSerialize.toBinary(sd);
  assert.strictEqual(LLSDSerialize.fromBinary(bin).asString(), "Facade Test");

  // Notation facade
  const notation = LLSDSerialize.toNotation(sd);
  assert.strictEqual(
    LLSDSerialize.fromNotation(notation).asString(),
    "Facade Test",
  );

  // Auto-detect parse
  assert.strictEqual(LLSDSerialize.parse(xml).asString(), "Facade Test");
  assert.strictEqual(LLSDSerialize.parse(bin).asString(), "Facade Test");
  assert.strictEqual(LLSDSerialize.parse(notation).asString(), "Facade Test");
});

test("CapabilityClient Content-Type binary parsing and sequence ACK tracking", async () => {
  let capturedBody: any = null;
  const binData = LLSDSerialize.toBinary(
    new LLSD({ id: 101, events: [{ message: "TestBinary", body: "ok" }] }),
  );

  const mockFetch: any = async (url: string, init: any) => {
    capturedBody = init.body;
    return {
      ok: true,
      status: 200,
      headers: new Map([["content-type", "application/llsd+binary"]]),
      arrayBuffer: async () =>
        binData.buffer.slice(
          binData.byteOffset,
          binData.byteOffset + binData.byteLength,
        ),
    };
  };

  const capClient = new CapabilityClient(mockFetch);
  const result = await capClient.pollEventQueue("https://example.com/eq", 50);

  assert.strictEqual(result.id, 101);
  assert.strictEqual(result.nextAck, 101);
  assert.strictEqual(result.events.length, 1);
  assert.strictEqual(result.events[0].message, "TestBinary");
  assert.ok(capturedBody.includes("<key>ack</key><integer>50</integer>"));
});

test("EventQueueClient long-poll 502/504 timeout reset vs 500 backoff", async () => {
  let callCount = 0;
  const mockFetch: any = async () => {
    callCount++;
    if (callCount === 1) {
      return {
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
      };
    }
    return {
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    };
  };

  const capClient = new CapabilityClient(mockFetch);
  const eqClient = new EventQueueClient(capClient);
  eqClient.queueUrl = "https://example.com/eq";
  eqClient.baseDelay = 1000;
  eqClient.currentDelay = 1000;

  // Call 1: HTTP 502 -> resets delay to baseDelay
  try {
    await eqClient.pollOnce();
  } catch (e) {
    // Expected error
  }
  assert.strictEqual(eqClient.currentDelay, 1000);

  // Call 2: HTTP 500 -> exponential backoff to 2000
  try {
    await eqClient.pollOnce();
  } catch (e) {
    // Expected error
  }
  assert.strictEqual(eqClient.currentDelay, 2000);
});

test("XML roundtrip and auto-detect via LLSDValue helpers", () => {
  const mapVal = LLSDValue.map({
    bool_true: LLSDValue.boolean(true),
    int_val: LLSDValue.integer(100),
    string_val: LLSDValue.string("hello & world"),
  });

  const xmlStr = LLSDSerialize.toXML(mapVal);
  const parsed = LLSDSerialize.parse(xmlStr);
  assert.strictEqual(parsed.get("bool_true").asBoolean(), true);
  assert.strictEqual(parsed.get("int_val").asInteger(), 100);
  assert.strictEqual(parsed.get("string_val").asString(), "hello & world");
});

test("JSON roundtrip and auto-detect", () => {
  const original = LLSDValue.map({
    key1: LLSDValue.string("value1"),
    key2: LLSDValue.integer(123),
  });
  const jsonStr = LLSDSerialize.toJSON(original);
  const back = LLSDSerialize.fromJSON(jsonStr);
  assert.strictEqual(back.get("key1").asString(), "value1");
  assert.strictEqual(back.get("key2").asInteger(), 123);

  const autoParsed = LLSDSerialize.parse(jsonStr);
  assert.strictEqual(autoParsed.get("key1").asString(), "value1");
  assert.strictEqual(autoParsed.get("key2").asInteger(), 123);
});

test("Executable schema adapter classes and packing utilities", () => {
  const v2 = new Vector2(1.0, 2.0);
  assert.deepStrictEqual(Array.from(v2.getPacked()), [1.0, 2.0]);

  const v3 = new Vector3(1.0, 2.0, 3.0);
  assert.deepStrictEqual(Array.from(v3.getPacked()), [1.0, 2.0, 3.0]);

  const ji = new JointInfluence(5, 0.75);
  assert.deepStrictEqual(Array.from(ji.getPacked()), [5, 0.75]);

  const tt = new TextureTransformAdapter(2.0, 3.0, 1.0, 0.5, 0.25);
  const mat = new GLTFMaterialAdapter(0, 0.5, false, [tt]);
  assert.strictEqual(mat.getPackedTransforms().length, 8);
  assert.strictEqual(mat.getPacked(0).length, 8);

  const block = new MeshBlockAdapter(
    DetailLevel.HIGHEST,
    [v3],
    [v3],
    [v2],
    [ji],
  );
  assert.deepStrictEqual(
    Array.from(block.getPackedPositions()),
    [1.0, 2.0, 3.0],
  );
  assert.deepStrictEqual(Array.from(block.getPackedNormals()), [1.0, 2.0, 3.0]);
  assert.deepStrictEqual(Array.from(block.getPackedTexCoords()), [1.0, 2.0]);

  const d = new LLSDDate(123456789.0);
  assert.strictEqual(d.getSecondsSinceEpoch(), 123456789.0);
});
