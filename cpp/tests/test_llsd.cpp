#include "../../bindings/cpp/AssetSchemaAdapter.h"
#include "llsd/llsd.h"
#include "llsd/llsdserialize.h"
#include "llsd/network.h"
#include <cassert>
#include <cmath>
#include <iostream>
#include <thread>
#include <unordered_set>
#include <vector>

int main() {
    std::cout << "Running C++ LLSD Conformance Tests..." << std::endl;

    // Test 1: 64-bit Integer & Scalars
    int64_t bigInt = 9223372036854775807LL;
    llsd::LLSD sdInt(bigInt);
    assert(sdInt.asInteger64() == bigInt);

    // Test 2: Map and Array
    llsd::LLSD mapSd = llsd::LLSD::emptyMap();
    mapSd["int"] = bigInt;
    mapSd["str"] = "hello world";
    mapSd["bool"] = true;
    mapSd["real"] = 3.14159;
    mapSd["uuid"] = llsd::LLUUID("550e8400-e29b-41d4-a716-446655440000");

    assert(mapSd["int"].asInteger64() == bigInt);
    assert(mapSd["str"].asString() == "hello world");
    assert(mapSd["bool"].asBoolean() == true);

    // Test 3: XML Round-trip
    std::string xml = llsd::LLSDSerialize::toXML(mapSd, true);
    llsd::LLSD backXml = llsd::LLSDSerialize::fromXML(xml);
    assert(backXml["int"].asInteger64() == bigInt);
    assert(backXml["str"].asString() == "hello world");
    assert(backXml["bool"].asBoolean() == true);

    // Test 4: Binary Round-trip & Endianness (Date is LE 8-byte double, Int is BE)
    llsd::LLDate testDate(123456789.0);
    mapSd["date"] = testDate;
    std::vector<uint8_t> bin = llsd::LLSDSerialize::toBinary(mapSd);
    llsd::LLSD backBin = llsd::LLSDSerialize::fromBinary(bin);
    assert(backBin["int"].asInteger64() == static_cast<int32_t>(bigInt)); // 32-bit in binary
    assert(backBin["str"].asString() == "hello world");
    assert(std::abs(backBin["date"].asDate().secondsSinceEpoch() - 123456789.0) < 0.001);

    // Test 5: Notation Round-trip
    std::string notation = llsd::LLSDSerialize::toNotation(mapSd);
    llsd::LLSD backNotation = llsd::LLSDSerialize::fromNotation(notation);
    assert(backNotation["int"].asInteger64() == bigInt);
    assert(backNotation["str"].asString() == "hello world");

    // Test 6: TextureTransform & GLTFMaterialAdapter Packing (8-float std140)
    UnifiedLLSD::TextureTransformAdapter transformAdapter{2.0f, 3.0f, 1.5707963f, 0.5f, 0.25f};
    auto packed8 = transformAdapter.getPacked();

    assert(packed8.size() == 8);
    assert(packed8[0] == 2.0f);
    assert(packed8[1] == 3.0f);
    assert(std::abs(packed8[2] - 1.5707963f) < 0.0001f);
    assert(packed8[3] == 0.0f);
    assert(packed8[4] == 0.5f);
    assert(packed8[5] == 0.25f);
    assert(packed8[6] == 0.0f);
    assert(packed8[7] == 0.0f);

    UnifiedLLSD::GLTFMaterialAdapter matAdapter;
    matAdapter.transforms.push_back(transformAdapter);
    auto matPacked8 = matAdapter.getPacked(0);
    assert(matPacked8.size() == 8);
    assert(matPacked8[0] == 2.0f);
    assert(matPacked8[4] == 0.5f);

    // Test 7: LLUUID Generation & Bit Settings Verification
    constexpr size_t UUID_BATCH_COUNT = 10000;
    std::unordered_set<std::string> generatedUuids;
    generatedUuids.reserve(UUID_BATCH_COUNT);

    for (size_t i = 0; i < UUID_BATCH_COUNT; ++i) {
        llsd::LLUUID genUuid = llsd::LLUUID::generate();
        assert(!genUuid.isNull());

        std::string str = genUuid.toString();
        assert(str.length() == 36);

        // Version 4 check: top 4 bits of byte 6 must be 0x4
        assert((genUuid.mData[6] & 0xf0) == 0x40);

        // Variant 1 check: top 2 bits of byte 8 must be 0x8 (10xx)
        assert((genUuid.mData[8] & 0xc0) == 0x80);

        generatedUuids.insert(str);
    }
    assert(generatedUuids.size() == UUID_BATCH_COUNT);

    // Multi-threaded thread-local engine safety verification
    constexpr size_t THREAD_COUNT = 4;
    constexpr size_t PER_THREAD_COUNT = 2500;
    std::vector<std::thread> threads;
    std::vector<std::vector<std::string>> threadResults(THREAD_COUNT);

    for (size_t t = 0; t < THREAD_COUNT; ++t) {
        threads.emplace_back([t, &threadResults]() {
            threadResults[t].reserve(PER_THREAD_COUNT);
            for (size_t i = 0; i < PER_THREAD_COUNT; ++i) {
                llsd::LLUUID u = llsd::LLUUID::generate();
                assert(!u.isNull());
                assert((u.mData[6] & 0xf0) == 0x40);
                assert((u.mData[8] & 0xc0) == 0x80);
                threadResults[t].push_back(u.toString());
            }
        });
    }

    std::unordered_set<std::string> mtUuids;
    mtUuids.reserve(THREAD_COUNT * PER_THREAD_COUNT);
    for (size_t t = 0; t < THREAD_COUNT; ++t) {
        threads[t].join();
        for (const auto &s : threadResults[t]) {
            mtUuids.insert(s);
        }
    }
    assert(mtUuids.size() == THREAD_COUNT * PER_THREAD_COUNT);

    // Test 8: Base64 Decoding Tests & Edge Cases
    std::string b64Xml1 = "<llsd><binary encoding=\"base64\">SGVsbG8gV29ybGQ=</binary></llsd>";
    llsd::LLSD b64Sd1 = llsd::LLSDSerialize::fromXML(b64Xml1);
    std::vector<uint8_t> b64Expected1 = {'H', 'e', 'l', 'l', 'o', ' ', 'W', 'o', 'r', 'l', 'd'};
    assert(b64Sd1.asBinary() == b64Expected1);

    std::string b64XmlPadding1 = "<llsd><binary encoding=\"base64\">SGVsbG8=</binary></llsd>";
    llsd::LLSD b64SdPad1 = llsd::LLSDSerialize::fromXML(b64XmlPadding1);
    std::vector<uint8_t> b64ExpectedPad1 = {'H', 'e', 'l', 'l', 'o'};
    assert(b64SdPad1.asBinary() == b64ExpectedPad1);

    std::string b64XmlPadding2 = "<llsd><binary encoding=\"base64\">UVQ=</binary></llsd>";
    llsd::LLSD b64SdPad2 = llsd::LLSDSerialize::fromXML(b64XmlPadding2);
    std::vector<uint8_t> b64ExpectedPad2 = {'Q', 'T'};
    assert(b64SdPad2.asBinary() == b64ExpectedPad2);

    std::string b64Notation = "b64\"SGVsbG8gV29ybGQ=\"";
    llsd::LLSD b64SdNot = llsd::LLSDSerialize::fromNotation(b64Notation);
    assert(b64SdNot.asBinary() == b64Expected1);

    // Test 9: Hex (Base16) Decoding Tests & Edge Cases
    std::string hexXmlLower =
        "<llsd><binary encoding=\"base16\">48656c6c6f20576f726c64</binary></llsd>";
    llsd::LLSD hexSdLower = llsd::LLSDSerialize::fromXML(hexXmlLower);
    assert(hexSdLower.asBinary() == b64Expected1);

    std::string hexXmlUpper = "<llsd><binary encoding=\"base16\">DEADBEEF</binary></llsd>";
    llsd::LLSD hexSdUpper = llsd::LLSDSerialize::fromXML(hexXmlUpper);
    std::vector<uint8_t> hexExpectedUpper = {0xDE, 0xAD, 0xBE, 0xEF};
    assert(hexSdUpper.asBinary() == hexExpectedUpper);

    std::string hexXmlWhitespace =
        "<llsd><binary encoding=\"base16\"> 4865 6c6c\n6f20 576f\t726c64  </binary></llsd>";
    llsd::LLSD hexSdWS = llsd::LLSDSerialize::fromXML(hexXmlWhitespace);
    assert(hexSdWS.asBinary() == b64Expected1);

    std::string hexNotation = "b16\"deadbeef\"";
    llsd::LLSD hexSdNot = llsd::LLSDSerialize::fromNotation(hexNotation);
    assert(hexSdNot.asBinary() == hexExpectedUpper);

    std::string hexOddLength = "<llsd><binary encoding=\"base16\">41424</binary></llsd>";
    llsd::LLSD hexSdOdd = llsd::LLSDSerialize::fromXML(hexOddLength);
    std::vector<uint8_t> hexExpectedOdd = {'A', 'B', 0x04};
    assert(hexSdOdd.asBinary() == hexExpectedOdd);

    // Notation whitespace-padded & mixed-case base16 data
    std::string whitespaceBase16 = "b16\" 48 65 \n 6C 6c 6F \"";
    llsd::LLSD parsedWsHex = llsd::LLSDSerialize::fromNotation(whitespaceBase16);
    assert(parsedWsHex.isBinary());
    auto binWsVec = parsedWsHex.asBinary();
    std::string binWsStr(binWsVec.begin(), binWsVec.end());
    assert(binWsStr == "Hello");

    // Notation odd-length base16 payload
    std::string oddBase16 = "b16\"48656c6c6fF\"";
    llsd::LLSD parsedOddHex = llsd::LLSDSerialize::fromNotation(oddBase16);
    assert(parsedOddHex.isBinary());
    auto binOddVec = parsedOddHex.asBinary();
    assert(binOddVec.size() == 6);
    assert(binOddVec[5] == 0x0f);

    // Test 10: LLUUID Positional Parsing
    std::string canonicalStr = "550e8400-e29b-41d4-a716-446655440000";
    llsd::LLUUID u1(canonicalStr);
    assert(u1.notNull());
    assert(u1.toString() == canonicalStr);

    std::string bracedStr = "{550e8400-e29b-41d4-a716-446655440000}";
    llsd::LLUUID u2(bracedStr);
    assert(u2.notNull());
    assert(u2 == u1);

    std::string rawHexStr = "550e8400e29b41d4a716446655440000";
    llsd::LLUUID u3(rawHexStr);
    assert(u3.notNull());
    assert(u3 == u1);

    std::string bracedRawHexStr = "{550e8400e29b41d4a716446655440000}";
    llsd::LLUUID u4(bracedRawHexStr);
    assert(u4.notNull());
    assert(u4 == u1);

    // Test Null / Invalid UUIDs
    llsd::LLUUID nullUuid("00000000-0000-0000-0000-000000000000");
    assert(nullUuid.isNull());

    assert(llsd::LLUUID("invalid-uuid-string").isNull());
    assert(llsd::LLUUID("550e8400-e29b-41d4-a716-44665544000").isNull());    // 35 chars
    assert(llsd::LLUUID("550e8400-e29b-41d4-a716-4466554400001").isNull());  // 37 chars
    assert(llsd::LLUUID("550e8400e29b-41d4-a716-446655440000").isNull());    // misplaced hyphen
    assert(llsd::LLUUID("550e8400-e29g-41d4-a716-446655440000").isNull());   // non-hex char
    assert(llsd::LLUUID("{550e8400-e29b-41d4-a716-446655440000!").isNull()); // bad brace

    // Test 11: Network Transport & Bitmasks
    assert(llsd::PacketFlags::ZERO_CODED == 0x80);
    assert(llsd::PacketFlags::RELIABLE == 0x40);
    assert(llsd::PacketFlags::RESENT == 0x20);
    assert(llsd::PacketFlags::ACKS == 0x10);

    std::vector<uint8_t> raw = {0x80, 0x00, 0x00, 0x00, 0x01, 0x00, 0x42, 0x00, 0x03, 0x05, 0x06};
    size_t header_len = 0;
    llsd::PacketHeader header = llsd::PacketCodec::decode_header(raw, header_len);
    assert(header.is_zero_coded());
    assert(!header.is_reliable());
    assert(header.sequence_number == 1);
    assert(header.message_id == 0x42);
    assert(header_len == 7);

    std::vector<uint8_t> uncompressed = llsd::PacketCodec::zero_decode(raw, header_len);
    std::vector<uint8_t> expected_uncompressed = {0x80, 0x00, 0x00, 0x00, 0x01, 0x00,
                                                  0x42, 0x00, 0x00, 0x00, 0x05, 0x06};
    assert(uncompressed == expected_uncompressed);

    llsd::CircuitManager cm(12345);
    assert(cm.get_next_sequence_number() == 1);
    assert(cm.get_next_sequence_number() == 2);
    assert(cm.process_inbound_packet(100, true));
    assert(!cm.process_inbound_packet(100, true));

    std::cout << "All C++ LLSD Conformance Tests Passed!" << std::endl;
    return 0;
}
