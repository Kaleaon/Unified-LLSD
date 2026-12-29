import XCTest
import Foundation
@testable import UnifiedLLSD

final class LLSDTests: XCTestCase {
    func test64BitIntegerHandling() {
        let bigInt: Int64 = 9223372036854775807
        let sd = LLSD.integer(bigInt)
        XCTAssertEqual(sd.asInt64(), bigInt)
    }

    func testBinaryDateLittleEndian() {
        let sd = LLSD.date(LLDate(secondsSinceEpoch: 123456789.0))
        let bin = LLSDSerialize.toBinary(sd)
        let back = LLSDSerialize.fromBinary(bin)
        XCTAssertEqual(back.asDate().secondsSinceEpoch, 123456789.0, accuracy: 0.001)
    }

    func testNotationRoundtrip() {
        let sd = LLSD.integer(42)
        let notation = LLSDSerialize.toNotation(sd)
        XCTAssertEqual(notation, "i42")
        let back = LLSDSerialize.fromNotation(notation)
        XCTAssertEqual(back.asInt64(), 42)
    }

    func testXMLScalarAndSpecialValues() {
        // Undef
        let undefVal = LLSDSerialize.fromXML("<llsd><undef/></llsd>")
        XCTAssertTrue(undefVal.isUndefined)

        // String empty variations
        let emptyStr1 = LLSDSerialize.fromXML("<llsd><string/></llsd>")
        XCTAssertEqual(emptyStr1.asString(), "")
        let emptyStr2 = LLSDSerialize.fromXML("<llsd><string></string></llsd>")
        XCTAssertEqual(emptyStr2.asString(), "")

        // String escaping & unescaping
        let escXml = "<llsd><string>a &amp; b &lt; c &gt; &quot; d &apos; e &#39; f</string></llsd>"
        let parsedEsc = LLSDSerialize.fromXML(escXml)
        XCTAssertEqual(parsedEsc.asString(), "a & b < c > \" d ' e ' f")
        let serializedEsc = LLSDSerialize.toXML(parsedEsc)
        XCTAssertTrue(serializedEsc.contains("a &amp; b &lt; c &gt; &quot; d &apos; e &apos; f"))

        // UUID
        let uuidStr = "d7be4a36-22a7-47b1-9f22-921c17242e20"
        let uuidXml = "<llsd><uuid>\(uuidStr)</uuid></llsd>"
        let parsedUuid = LLSDSerialize.fromXML(uuidXml)
        XCTAssertEqual(parsedUuid.asUUID().description, uuidStr)

        // Date
        let dateStr = "2023-05-15T12:00:00Z"
        let dateXml = "<llsd><date>\(dateStr)</date></llsd>"
        let parsedDate = LLSDSerialize.fromXML(dateXml)
        XCTAssertEqual(parsedDate.asDate().description, dateStr)

        // Binary Base64
        let origData = "Hello World".data(using: .utf8)!
        let binXml = "<llsd><binary encoding=\"base64\">SGVsbG8gV29ybGQ=</binary></llsd>"
        let parsedBin = LLSDSerialize.fromXML(binXml)
        XCTAssertEqual(parsedBin.asString(), "SGVsbG8gV29ybGQ=")
        if case .binary(let data) = parsedBin {
            XCTAssertEqual(data, origData)
        } else {
            XCTFail("Expected binary type")
        }
    }

    func testXMLNestedContainersRoundtrip() {
        let uuid = LLUUID(string: "11111111-2222-3333-4444-555555555555")!
        let date = LLDate(isoString: "2025-01-01T00:00:00Z")!
        let binData = Data([0x01, 0x02, 0x03, 0x04])

        let mapVal: [String: LLSD] = [
            "int": .integer(100),
            "bool": .boolean(true),
            "str": .string("<test>"),
            "uuid": .uuid(uuid),
            "date": .date(date),
            "bin": .binary(binData),
            "arr": .array([.integer(1), .string("two"), .boolean(false)])
        ]
        let sd = LLSD.map(mapVal)

        let xml = LLSDSerialize.toXML(sd, withDeclaration: true)
        XCTAssertTrue(xml.hasPrefix("<?xml version=\"1.0\" ?>\n"))
        XCTAssertTrue(xml.contains("<key>int</key><integer>100</integer>"))
        XCTAssertTrue(xml.contains("<key>str</key><string>&lt;test&gt;</string>"))

        let back = LLSDSerialize.fromXML(xml)
        XCTAssertEqual(back["int"].asInt64(), 100)
        XCTAssertEqual(back["bool"].asBoolean(), true)
        XCTAssertEqual(back["str"].asString(), "<test>")
        XCTAssertEqual(back["uuid"].asUUID(), uuid)
        XCTAssertEqual(back["date"].asDate(), date)
        if case .binary(let b) = back["bin"] {
            XCTAssertEqual(b, binData)
        } else {
            XCTFail("Expected binary in deserialized map")
        }
        XCTAssertEqual(back["arr"][0].asInt64(), 1)
        XCTAssertEqual(back["arr"][1].asString(), "two")
        XCTAssertEqual(back["arr"][2].asBoolean(), false)
    }

    func testNotationRoundtripNestedContainers() {
        let nestedMap: LLSD = .map([
            "a": .integer(100),
            "b": .string("hello world"),
            "c": .array([.integer(1), .integer(2), .boolean(true)])
        ])
        let outerMap: LLSD = .map([
            "inner": nestedMap,
            "flag": .boolean(false),
            "list": .array([.string("item1"), .map(["key": .string("value")])])
        ])

        let notation = LLSDSerialize.toNotation(outerMap)
        let parsed = LLSDSerialize.fromNotation(notation)

        XCTAssertEqual(parsed["inner"]["a"].asInt64(), 100)
        XCTAssertEqual(parsed["inner"]["b"].asString(), "hello world")
        XCTAssertEqual(parsed["inner"]["c"][0].asInt64(), 1)
        XCTAssertEqual(parsed["inner"]["c"][2].asBoolean(), true)
        XCTAssertEqual(parsed["flag"].asBoolean(), false)
        XCTAssertEqual(parsed["list"][0].asString(), "item1")
        XCTAssertEqual(parsed["list"][1]["key"].asString(), "value")
    }

    func testNotationRoundtripRealsAndEscapes() {
        let posReal = LLSD.real(3.14159)
        let posParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(posReal))
        XCTAssertEqual(posParsed.asDouble(), 3.14159, accuracy: 0.00001)

        let nanVal = LLSD.real(.nan)
        let nanParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(nanVal))
        XCTAssertTrue(nanParsed.asDouble().isNaN)

        let infVal = LLSD.real(.infinity)
        let infParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(infVal))
        XCTAssertTrue(infParsed.asDouble().isInfinite && infParsed.asDouble() > 0)

        let escapedStr = LLSD.string("Line1\nLine2\t'escaped\\quote'")
        let strNotation = LLSDSerialize.toNotation(escapedStr)
        let strParsed = LLSDSerialize.fromNotation(strNotation)
        XCTAssertEqual(strParsed.asString(), "Line1\nLine2\t'escaped\\quote'")
    }

    func testNotationTypedScalars() {
        let uuidVal = LLUUID(string: "d7b9a528-1b2c-4e3f-a5a6-7b8c9d0e1f2a")!
        let uuidSD = LLSD.uuid(uuidVal)
        let uuidParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(uuidSD))
        XCTAssertEqual(uuidParsed.asUUID(), uuidVal)

        let dateVal = LLDate(secondsSinceEpoch: 1672531199.0)
        let dateSD = LLSD.date(dateVal)
        let dateParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(dateSD))
        XCTAssertEqual(dateParsed.asDate().secondsSinceEpoch, 1672531199.0, accuracy: 0.001)

        let uriVal = LLURI(uriString: "https://secondlife.com/api/test")
        let uriSD = LLSD.uri(uriVal)
        let uriParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(uriSD))
        XCTAssertEqual(uriParsed.asURI().uriString, "https://secondlife.com/api/test")

        let binVal = Data([0x01, 0x02, 0x03, 0xFF, 0x00, 0xAB])
        let binSD = LLSD.binary(binVal)
        let binParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(binSD))
        XCTAssertEqual(binParsed.asBinary(), binVal)

        let undefParsed = LLSDSerialize.fromNotation("!")
        XCTAssertTrue(undefParsed.isUndefined)
    }

    func testXMLSerializationScalars() {
        XCTAssertEqual(LLSDSerialize.toXML(.undefined), "<llsd><undef/></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.boolean(true)), "<llsd><boolean>true</boolean></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.boolean(false)), "<llsd><boolean>false</boolean></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.integer(12345)), "<llsd><integer>12345</integer></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.real(3.14)), "<llsd><real>3.14</real></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.real(Double.nan)), "<llsd><real>nan</real></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.real(Double.infinity)), "<llsd><real>inf</real></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.real(-Double.infinity)), "<llsd><real>-inf</real></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.string("hello")), "<llsd><string>hello</string></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.string("")), "<llsd><string/></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.uuid(LLUUID.null)), "<llsd><uuid/></llsd>")
        let uuidStr = "a0b1c2d3-e4f5-6789-0123-456789abcdef"
        XCTAssertEqual(LLSDSerialize.toXML(.uuid(LLUUID(string: uuidStr)!)), "<llsd><uuid>\(uuidStr)</uuid></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.date(LLDate(secondsSinceEpoch: 0.0))), "<llsd><date>1970-01-01T00:00:00Z</date></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.uri(LLURI(uriString: "http://example.com"))), "<llsd><uri>http://example.com</uri></llsd>")
        XCTAssertEqual(LLSDSerialize.toXML(.binary(Data([0x01, 0x02, 0x03]))), "<llsd><binary encoding=\"base64\">AQID</binary></llsd>")
    }

    func testXMLSerializationDeclaration() {
        let xml = LLSDSerialize.toXML(.boolean(true), withDeclaration: true)
        XCTAssertEqual(xml, "<?xml version=\"1.0\" ?>\n<llsd><boolean>true</boolean></llsd>")
    }

    func testXMLSerializationMapAndArray() {
        let arraySD = LLSD.array([.integer(1), .string("test")])
        XCTAssertEqual(LLSDSerialize.toXML(arraySD), "<llsd><array><integer>1</integer><string>test</string></array></llsd>")

        let mapSD = LLSD.map(["a": .integer(10)])
        XCTAssertEqual(LLSDSerialize.toXML(mapSD), "<llsd><map><key>a</key><integer>10</integer></map></llsd>")

        let nestedSD = LLSD.map(["items": .array([.integer(1), .integer(2)])])
        XCTAssertEqual(LLSDSerialize.toXML(nestedSD), "<llsd><map><key>items</key><array><integer>1</integer><integer>2</integer></array></map></llsd>")
    }

    func testXMLSerializationLargeNested() {
        var elements: [LLSD] = []
        for i in 0..<100 {
            elements.append(.map(["id": .integer(Int64(i)), "val": .string("item_\(i)")]))
        }
        let payload = LLSD.map(["count": .integer(100), "data": .array(elements)])
        let xml = LLSDSerialize.toXML(payload)
        XCTAssertTrue(xml.hasPrefix("<llsd><map>"))
        XCTAssertTrue(xml.hasSuffix("</map></llsd>"))
        XCTAssertTrue(xml.contains("<key>count</key><integer>100</integer>"))
        XCTAssertTrue(xml.contains("<key>id</key><integer>0</integer>"))
        XCTAssertTrue(xml.contains("<key>val</key><string>item_99</string>"))
    }

    func testBinaryRoundtripAllTypes() {
        guard let uuid = LLUUID(string: "d7be0172-11c5-4927-a0d4-123456789abc") else {
            XCTFail("Failed to create UUID")
            return
        }
        let date = LLDate(secondsSinceEpoch: 1700000000.0)
        let uri = LLURI(uriString: "http://example.com/api")
        let blob = Data([1, 2, 3, 255, 0, 128])

        let innerMap: [String: LLSD] = [
            "uuid_key": .uuid(uuid),
            "uri_key": .uri(uri),
            "blob_key": .binary(blob),
            "str_key": .string("Hello World")
        ]

        let arr: [LLSD] = [
            .undefined,
            .boolean(true),
            .boolean(false),
            .integer(100),
            .real(3.14159),
            .map(innerMap)
        ]

        let rootMap: [String: LLSD] = [
            "array_val": .array(arr),
            "date_val": .date(date),
            "name": .string("Grid Capability")
        ]

        let root = LLSD.map(rootMap)
        let bin = LLSDSerialize.toBinary(root)
        let back = LLSDSerialize.fromBinary(bin)

        XCTAssertEqual(back["name"].asString(), "Grid Capability")
        XCTAssertEqual(back["date_val"].asDate().secondsSinceEpoch, 1700000000.0, accuracy: 0.001)

        let backArr = back["array_val"]
        XCTAssertTrue(backArr[0].isUndefined)
        XCTAssertTrue(backArr[1].asBoolean())
        XCTAssertFalse(backArr[2].asBoolean())
        XCTAssertEqual(backArr[3].asInt64(), 100)
        XCTAssertEqual(backArr[4].asDouble(), 3.14159, accuracy: 0.0001)

        let backInnerMap = backArr[5]
        XCTAssertEqual(backInnerMap["uuid_key"].asUUID().description, "d7be0172-11c5-4927-a0d4-123456789abc")
        XCTAssertEqual(backInnerMap["uri_key"].asURI().uriString, "http://example.com/api")
        if case .binary(let b) = backInnerMap["blob_key"] {
            XCTAssertEqual(b, blob)
        } else {
            XCTFail("Expected binary data")
        }
        XCTAssertEqual(backInnerMap["str_key"].asString(), "Hello World")
    }

    func testNotationRoundtripAllTypes() {
        guard let uuid = LLUUID(string: "d7be0172-11c5-4927-a0d4-123456789abc") else {
            XCTFail("Failed to create UUID")
            return
        }
        guard let date = LLDate(isoString: "2023-05-01T12:00:00Z") else {
            XCTFail("Failed to create Date")
            return
        }
        let uri = LLURI(uriString: "http://secondlife.com")
        let blob = Data([10, 20, 30])

        let map: [String: LLSD] = [
            "u": .uuid(uuid),
            "d": .date(date),
            "l": .uri(uri),
            "b": .binary(blob),
            "s": .string("test string"),
            "arr": .array([.integer(1), .string("item2")])
        ]

        let root = LLSD.map(map)
        let notation = LLSDSerialize.toNotation(root)
        let back = LLSDSerialize.fromNotation(notation)

        XCTAssertEqual(back["u"].asUUID().description, "d7be0172-11c5-4927-a0d4-123456789abc")
        XCTAssertEqual(back["l"].asURI().uriString, "http://secondlife.com")
        if case .binary(let b) = back["b"] {
            XCTAssertEqual(b, blob)
        } else {
            XCTFail("Expected binary data")
        }
        XCTAssertEqual(back["s"].asString(), "test string")
        XCTAssertEqual(back["arr"][0].asInt64(), 1)
        XCTAssertEqual(back["arr"][1].asString(), "item2")
    }

    func testXMLRoundtripAllTypes() {
        guard let uuid = LLUUID(string: "d7be0172-11c5-4927-a0d4-123456789abc") else {
            XCTFail("Failed to create UUID")
            return
        }
        guard let date = LLDate(isoString: "2023-05-01T12:00:00Z") else {
            XCTFail("Failed to create Date")
            return
        }
        let uri = LLURI(uriString: "http://secondlife.com")
        let blob = Data([10, 20, 30])

        let map: [String: LLSD] = [
            "u": .uuid(uuid),
            "d": .date(date),
            "l": .uri(uri),
            "b": .binary(blob),
            "s": .string("xml string & <tag>"),
            "i": .integer(12345),
            "r": .real(2.718),
            "bool": .boolean(true),
            "undef": .undefined
        ]

        let root = LLSD.map(map)
        let xml = LLSDSerialize.toXML(root, withDeclaration: true)
        let back = LLSDSerialize.fromXML(xml)

        XCTAssertEqual(back["u"].asUUID().description, "d7be0172-11c5-4927-a0d4-123456789abc")
        XCTAssertEqual(back["l"].asURI().uriString, "http://secondlife.com")
        if case .binary(let b) = back["b"] {
            XCTAssertEqual(b, blob)
        } else {
            XCTFail("Expected binary data")
        }
        XCTAssertEqual(back["s"].asString(), "xml string & <tag>")
        XCTAssertEqual(back["i"].asInt64(), 12345)
        XCTAssertEqual(back["r"].asDouble(), 2.718, accuracy: 0.001)
        XCTAssertTrue(back["bool"].asBoolean())
        XCTAssertTrue(back["undef"].isUndefined)
    }

    func testDateParsingFractionalAndStandard() {
        // Fractional ISO-8601 date
        let fractionalStr = "2023-05-18T12:34:56.789Z"
        guard let fractionalDate = LLDate(isoString: fractionalStr) else {
            XCTFail("Failed to parse fractional ISO8601 date string")
            return
        }
        XCTAssertEqual(fractionalDate.secondsSinceEpoch, 1684413296.789, accuracy: 0.001)

        // Standard ISO-8601 date
        let standardStr = "2023-05-18T12:34:56Z"
        guard let standardDate = LLDate(isoString: standardStr) else {
            XCTFail("Failed to parse standard ISO8601 date string")
            return
        }
        XCTAssertEqual(standardDate.secondsSinceEpoch, 1684413296.0, accuracy: 0.001)

        // Invalid date string
        let invalidDate = LLDate(isoString: "not-a-valid-date-string")
        XCTAssertNil(invalidDate)
    }

    func testDateDescriptionFormatting() {
        let date = LLDate(secondsSinceEpoch: 1684413296.0)
        XCTAssertEqual(date.description, "2023-05-18T12:34:56Z")
    }

    func testDateSerializationXMLRoundtrip() {
        let originalDate = LLDate(secondsSinceEpoch: 1684413296.0)
        let sd = LLSD.date(originalDate)
        let xml = LLSDSerialize.toXML(sd)
        XCTAssertEqual(xml, "<llsd><date>2023-05-18T12:34:56Z</date></llsd>")

        let fractionalParsed = LLSD.string("2023-05-18T12:34:56.789Z").asDate()
        XCTAssertEqual(fractionalParsed.secondsSinceEpoch, 1684413296.789, accuracy: 0.001)
    }

    func testCanonicalHyphenatedUUIDParsing() {
        let str = "6c188b48-d30e-4340-b302-397e3f84824e"
        guard let uuid = LLUUID(string: str) else {
            XCTFail("Failed to parse canonical UUID string")
            return
        }
        XCTAssertEqual(uuid.description, str)
        let expectedBytes: [UInt8] = [
            0x6c, 0x18, 0x8b, 0x48, 0xd3, 0x0e, 0x43, 0x40,
            0xb3, 0x02, 0x39, 0x7e, 0x3f, 0x84, 0x82, 0x4e
        ]
        XCTAssertEqual(uuid.bytes, expectedBytes)

        let sd = LLSD.string(str)
        XCTAssertEqual(sd.asUUID(), uuid)
    }

    func testBracedUUIDParsing() {
        let braced = "{6c188b48-d30e-4340-b302-397e3f84824e}"
        let canonical = "6c188b48-d30e-4340-b302-397e3f84824e"
        guard let uuid = LLUUID(string: braced) else {
            XCTFail("Failed to parse braced UUID string")
            return
        }
        XCTAssertEqual(uuid.description, canonical)

        let sd = LLSD.string(braced)
        XCTAssertEqual(sd.asUUID(), uuid)
    }

    func testUnhyphenatedUUIDParsing() {
        let unhyphenated = "6c188b48d30e4340b302397e3f84824e"
        let canonical = "6c188b48-d30e-4340-b302-397e3f84824e"
        guard let uuid = LLUUID(string: unhyphenated) else {
            XCTFail("Failed to parse unhyphenated UUID string")
            return
        }
        XCTAssertEqual(uuid.description, canonical)

        let sd = LLSD.string(unhyphenated)
        XCTAssertEqual(sd.asUUID(), uuid)
    }

    func testUppercaseAndMixedCaseUUIDParsing() {
        let uppercase = "6C188B48-D30E-4340-B302-397E3F84824E"
        let mixed = "6c188B48-d30E-4340-B302-397e3F84824e"
        let canonical = "6c188b48-d30e-4340-b302-397e3f84824e"

        guard let uuidUpper = LLUUID(string: uppercase), let uuidMixed = LLUUID(string: mixed) else {
            XCTFail("Failed to parse uppercase or mixed case UUID string")
            return
        }
        XCTAssertEqual(uuidUpper.description, canonical)
        XCTAssertEqual(uuidMixed.description, canonical)
        XCTAssertEqual(uuidUpper, uuidMixed)
    }

    func testInvalidUUIDParsing() {
        let invalidInputs = [
            "6c188b48-d30e-4340-b302-397e3f84824g", // invalid character 'g'
            "6c188b48-d30e-4340-b302",             // too short
            "6c188b48-d30e-4340-b302-397e3f84824e00", // too long
            "6c188b48-d30e-4340-b302-397e3f84824",   // odd hex digit count
            "",                                    // empty string
            "6c188b48 1234 5678",                  // space separator
            "invalid-uuid-string"                  // plain invalid text
        ]

        for input in invalidInputs {
            XCTAssertNil(LLUUID(string: input), "Expected nil for invalid input: \(input)")
            let sd = LLSD.string(input)
            XCTAssertEqual(sd.asUUID(), LLUUID.null, "Expected LLUUID.null from asUUID() for invalid input: \(input)")
        }
    }

    func testBinaryShortStringTag() {
        // Tag 'S' (83) + 1-byte length 5 + "hello"
        var bytes: [UInt8] = [83, 5]
        bytes.append(contentsOf: Array("hello".utf8))
        let parsed = LLSDSerialize.fromBinary(Data(bytes))
        XCTAssertEqual(parsed.asString(), "hello")
    }

    func testXMLEmptyTagVariants() {
        let xml = "<llsd><map><key>u</key><undef/><key>s</key><string/><key>uuid</key><uuid/><key>m</key><map/><key>a</key><array/></map></llsd>"
        let parsed = LLSDSerialize.fromXML(xml)

        XCTAssertTrue(parsed["u"].isUndefined)
        XCTAssertEqual(parsed["s"].asString(), "")
        XCTAssertTrue(parsed["uuid"].asUUID().isNull)
        if case .map(let m) = parsed["m"] { XCTAssertTrue(m.isEmpty) } else { XCTFail("Expected empty map") }
        if case .array(let a) = parsed["a"] { XCTAssertTrue(a.isEmpty) } else { XCTFail("Expected empty array") }
    }

    func testAutoDetectParseMethod() {
        let sd = LLSD.map(["test": .integer(123)])

        let xml = LLSDSerialize.toXML(sd, withDeclaration: true)
        let parsedXml = LLSDSerialize.parse(xml)
        XCTAssertEqual(parsedXml["test"].asInt64(), 123)

        var binData = Data(LLSDSerialize.binaryHeader.utf8)
        binData.append(LLSDSerialize.toBinary(sd))
        let parsedBin = LLSDSerialize.parse(binData)
        XCTAssertEqual(parsedBin["test"].asInt64(), 123)

        let notation = LLSDSerialize.notationHeader + LLSDSerialize.toNotation(sd)
        let parsedNotation = LLSDSerialize.parse(notation)
        XCTAssertEqual(parsedNotation["test"].asInt64(), 123)
    }

    func testAsBinaryAndCodableRoundtrip() throws {
        let blob = Data([0xDE, 0xAD, 0xBE, 0xEF])
        let binSD = LLSD.binary(blob)
        XCTAssertEqual(binSD.asBinary(), blob)
        XCTAssertEqual(LLSD.integer(1).asBinary(), Data())

        let uuid = LLUUID(string: "d7be0172-11c5-4927-a0d4-123456789abc")!
        let date = LLDate(secondsSinceEpoch: 1700000000.0)
        let uri = LLURI(uriString: "https://secondlife.com/api")

        let encoder = JSONEncoder()
        let decoder = JSONDecoder()

        let decodedUUID = try decoder.decode(LLUUID.self, from: encoder.encode(uuid))
        XCTAssertEqual(decodedUUID, uuid)

        let decodedDate = try decoder.decode(LLDate.self, from: encoder.encode(date))
        XCTAssertEqual(decodedDate.secondsSinceEpoch, date.secondsSinceEpoch, accuracy: 1.0)

        let decodedURI = try decoder.decode(LLURI.self, from: encoder.encode(uri))
        XCTAssertEqual(decodedURI, uri)
    }

    static var allTests = [
        ("test64BitIntegerHandling", test64BitIntegerHandling),
        ("testBinaryDateLittleEndian", testBinaryDateLittleEndian),
        ("testNotationRoundtrip", testNotationRoundtrip),
        ("testXMLScalarAndSpecialValues", testXMLScalarAndSpecialValues),
        ("testXMLNestedContainersRoundtrip", testXMLNestedContainersRoundtrip),
        ("testNotationRoundtripNestedContainers", testNotationRoundtripNestedContainers),
        ("testNotationRoundtripRealsAndEscapes", testNotationRoundtripRealsAndEscapes),
        ("testNotationTypedScalars", testNotationTypedScalars),
        ("testXMLSerializationScalars", testXMLSerializationScalars),
        ("testXMLSerializationDeclaration", testXMLSerializationDeclaration),
        ("testXMLSerializationMapAndArray", testXMLSerializationMapAndArray),
        ("testXMLSerializationLargeNested", testXMLSerializationLargeNested),
        ("testBinaryRoundtripAllTypes", testBinaryRoundtripAllTypes),
        ("testNotationRoundtripAllTypes", testNotationRoundtripAllTypes),
        ("testXMLRoundtripAllTypes", testXMLRoundtripAllTypes),
        ("testDateParsingFractionalAndStandard", testDateParsingFractionalAndStandard),
        ("testDateDescriptionFormatting", testDateDescriptionFormatting),
        ("testDateSerializationXMLRoundtrip", testDateSerializationXMLRoundtrip),
        ("testCanonicalHyphenatedUUIDParsing", testCanonicalHyphenatedUUIDParsing),
        ("testBracedUUIDParsing", testBracedUUIDParsing),
        ("testUnhyphenatedUUIDParsing", testUnhyphenatedUUIDParsing),
        ("testUppercaseAndMixedCaseUUIDParsing", testUppercaseAndMixedCaseUUIDParsing),
        ("testInvalidUUIDParsing", testInvalidUUIDParsing),
        ("testBinaryShortStringTag", testBinaryShortStringTag),
        ("testXMLEmptyTagVariants", testXMLEmptyTagVariants),
        ("testAutoDetectParseMethod", testAutoDetectParseMethod),
        ("testAsBinaryAndCodableRoundtrip", testAsBinaryAndCodableRoundtrip),
    ]
}
