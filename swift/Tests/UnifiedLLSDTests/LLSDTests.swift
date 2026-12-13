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

    func testAllElevenTypesXmlRoundtrip() {
        let uuidVal = LLUUID(string: "d7a9aed0-8352-4467-b76f-0e1d03f0d01d")!
        let dateVal = LLDate(secondsSinceEpoch: 1700000000.0)
        let uriVal = LLURI(uriString: "https://secondlife.com/api")
        let binData = Data([0x01, 0x02, 0x03, 0xFF])

        let complexMap: LLSD = .map([
            "undef": .undefined,
            "bool_t": .boolean(true),
            "bool_f": .boolean(false),
            "int": .integer(-123456789),
            "real": .real(3.14159),
            "string": .string("Hello <World> & \"Friends\""),
            "uuid": .uuid(uuidVal),
            "date": .date(dateVal),
            "uri": .uri(uriVal),
            "binary": .binary(binData),
            "array": .array([.integer(1), .string("two"), .boolean(true)])
        ])

        let xml = LLSDSerialize.toXML(complexMap)
        let parsed = LLSDSerialize.fromXML(xml)

        XCTAssertTrue(parsed["undef"].isUndefined)
        XCTAssertEqual(parsed["bool_t"].asBoolean(), true)
        XCTAssertEqual(parsed["bool_f"].asBoolean(), false)
        XCTAssertEqual(parsed["int"].asInt64(), -123456789)
        XCTAssertEqual(parsed["real"].asDouble(), 3.14159, accuracy: 0.0001)
        XCTAssertEqual(parsed["string"].asString(), "Hello <World> & \"Friends\"")
        XCTAssertEqual(parsed["uuid"].asUUID(), uuidVal)
        XCTAssertEqual(parsed["date"].asDate().secondsSinceEpoch, 1700000000.0, accuracy: 1.0)
        XCTAssertEqual(parsed["uri"].asURI().uriString, "https://secondlife.com/api")
        XCTAssertEqual(parsed["binary"].asBinary(), binData)
        XCTAssertEqual(parsed["array"][0].asInt64(), 1)
        XCTAssertEqual(parsed["array"][1].asString(), "two")
        XCTAssertEqual(parsed["array"][2].asBoolean(), true)
    }

    func testAllElevenTypesBinaryRoundtrip() {
        let uuidVal = LLUUID(string: "a1b2c3d4-e5f6-7890-1234-56789abcdef0")!
        let dateVal = LLDate(secondsSinceEpoch: 1600000000.0)
        let uriVal = LLURI(uriString: "http://example.com/test")
        let binData = Data([0xDE, 0xAD, 0xBE, 0xEF])

        let complexMap: LLSD = .map([
            "undef": .undefined,
            "bool": .boolean(true),
            "int": .integer(987654321),
            "real": .real(-42.5),
            "string": .string("Short string and long string test"),
            "uuid": .uuid(uuidVal),
            "date": .date(dateVal),
            "uri": .uri(uriVal),
            "binary": .binary(binData),
            "nested": .array([.map(["inner": .integer(100)])])
        ])

        let bin = LLSDSerialize.toBinary(complexMap)
        let parsed = LLSDSerialize.fromBinary(bin)

        XCTAssertTrue(parsed["undef"].isUndefined)
        XCTAssertEqual(parsed["bool"].asBoolean(), true)
        XCTAssertEqual(parsed["int"].asInt64(), 987654321)
        XCTAssertEqual(parsed["real"].asDouble(), -42.5)
        XCTAssertEqual(parsed["string"].asString(), "Short string and long string test")
        XCTAssertEqual(parsed["uuid"].asUUID(), uuidVal)
        XCTAssertEqual(parsed["date"].asDate().secondsSinceEpoch, 1600000000.0, accuracy: 0.001)
        XCTAssertEqual(parsed["uri"].asURI().uriString, "http://example.com/test")
        XCTAssertEqual(parsed["binary"].asBinary(), binData)
        XCTAssertEqual(parsed["nested"][0]["inner"].asInt64(), 100)
    }

    func testBinaryShortStringParsing() {
        // Tag 'S' (83) + 1-byte length 5 + "hello"
        var data = Data([83, 5])
        data.append(contentsOf: "hello".utf8)
        let parsed = LLSDSerialize.fromBinary(data)
        XCTAssertEqual(parsed.asString(), "hello")
    }

    func testXmlEmptyTagVariants() {
        let xml = "<llsd><map><key>u</key><undef/><key>s</key><string/><key>uuid</key><uuid/><key>m</key><map/><key>a</key><array/></map></llsd>"
        let parsed = LLSDSerialize.fromXML(xml)

        XCTAssertTrue(parsed["u"].isUndefined)
        XCTAssertEqual(parsed["s"].asString(), "")
        XCTAssertEqual(parsed["uuid"].asUUID(), LLUUID.null)
        XCTAssertEqual(parsed["m"].asString(), "")
        XCTAssertEqual(parsed["a"].asString(), "")
    }

    func testNotationComplexRoundtrip() {
        let uuidVal = LLUUID(string: "00000000-0000-0000-0000-000000000001")!
        let map: LLSD = .map([
            "a": .integer(1),
            "b": .string("hello 'world'"),
            "c": .uuid(uuidVal),
            "d": .array([.boolean(true), .boolean(false)])
        ])

        let notation = LLSDSerialize.toNotation(map)
        let parsed = LLSDSerialize.fromNotation(notation)

        XCTAssertEqual(parsed["a"].asInt64(), 1)
        XCTAssertEqual(parsed["b"].asString(), "hello 'world'")
        XCTAssertEqual(parsed["c"].asUUID(), uuidVal)
        XCTAssertEqual(parsed["d"][0].asBoolean(), true)
        XCTAssertEqual(parsed["d"][1].asBoolean(), false)
    }

    func testAutoDetectParse() {
        let sd: LLSD = .map(["test": .integer(123)])

        let xml = LLSDSerialize.toXML(sd, withDeclaration: true)
        let parsedXml = LLSDSerialize.parse(xml)
        XCTAssertEqual(parsedXml["test"].asInt64(), 123)

        let bin = LLSDSerialize.binaryHeader.data(using: .utf8)! + LLSDSerialize.toBinary(sd)
        let parsedBin = LLSDSerialize.parse(bin)
        XCTAssertEqual(parsedBin["test"].asInt64(), 123)

        let notation = LLSDSerialize.notationHeader + LLSDSerialize.toNotation(sd)
        let parsedNotation = LLSDSerialize.parse(notation)
        XCTAssertEqual(parsedNotation["test"].asInt64(), 123)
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
        ("testAllElevenTypesXmlRoundtrip", testAllElevenTypesXmlRoundtrip),
        ("testAllElevenTypesBinaryRoundtrip", testAllElevenTypesBinaryRoundtrip),
        ("testBinaryShortStringParsing", testBinaryShortStringParsing),
        ("testXmlEmptyTagVariants", testXmlEmptyTagVariants),
        ("testNotationComplexRoundtrip", testNotationComplexRoundtrip),
        ("testAutoDetectParse", testAutoDetectParse),
        ("testCanonicalHyphenatedUUIDParsing", testCanonicalHyphenatedUUIDParsing),
        ("testBracedUUIDParsing", testBracedUUIDParsing),
        ("testUnhyphenatedUUIDParsing", testUnhyphenatedUUIDParsing),
        ("testUppercaseAndMixedCaseUUIDParsing", testUppercaseAndMixedCaseUUIDParsing),
        ("testInvalidUUIDParsing", testInvalidUUIDParsing),
    ]
}
