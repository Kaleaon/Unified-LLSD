import XCTest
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

    static var allTests = [
        ("test64BitIntegerHandling", test64BitIntegerHandling),
        ("testBinaryDateLittleEndian", testBinaryDateLittleEndian),
        ("testNotationRoundtrip", testNotationRoundtrip),
        ("testXMLScalarAndSpecialValues", testXMLScalarAndSpecialValues),
        ("testXMLNestedContainersRoundtrip", testXMLNestedContainersRoundtrip),
        ("testCanonicalHyphenatedUUIDParsing", testCanonicalHyphenatedUUIDParsing),
        ("testBracedUUIDParsing", testBracedUUIDParsing),
        ("testUnhyphenatedUUIDParsing", testUnhyphenatedUUIDParsing),
        ("testUppercaseAndMixedCaseUUIDParsing", testUppercaseAndMixedCaseUUIDParsing),
        ("testInvalidUUIDParsing", testInvalidUUIDParsing),
    ]
}
