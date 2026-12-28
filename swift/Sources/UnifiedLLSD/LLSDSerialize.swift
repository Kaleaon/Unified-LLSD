import Foundation

public struct LLSDSerialize {
    public static let binaryHeader = "<? llsd/binary ?>\n"
    public static let notationHeader = "<? llsd/notation ?>\n"
    public static let xmlHeader = "<?xml version=\"1.0\" ?>\n"

    public enum Format {
        case xml
        case binary
        case notation
    }

    // --- Auto-Detection & General Parse ---
    public static func parse(_ data: Data) -> LLSD {
        guard !data.isEmpty else { return .undefined }
        let format = detectFormat(data)
        switch format {
        case .binary:
            return fromBinary(data)
        case .notation:
            if let str = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) {
                return fromNotation(str)
            }
            return .undefined
        case .xml:
            if let str = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) {
                return fromXML(str)
            }
            return .undefined
        }
    }

    public static func parse(_ string: String) -> LLSD {
        let clean = string.trimmingCharacters(in: .whitespacesAndNewlines)
        if clean.hasPrefix("<? llsd/binary ?>") || clean.hasPrefix("<?llsd/binary?>") {
            if let data = string.data(using: .utf8) ?? string.data(using: .isoLatin1) {
                return fromBinary(data)
            }
        }
        if clean.hasPrefix("<? llsd/notation ?>") || clean.hasPrefix("<?llsd/notation?>") {
            return fromNotation(string)
        }
        return fromXML(string)
    }

    public static func detectFormat(_ data: Data) -> Format {
        if data.count >= 2 && data[0] == 0x3c && data[1] == 0x3f { // "<?"
            let prefixStr = String(data: data.prefix(64), encoding: .isoLatin1) ?? ""
            if prefixStr.contains("llsd/binary") { return .binary }
            if prefixStr.contains("llsd/notation") { return .notation }
            if prefixStr.contains("xml") { return .xml }
        }
        if data.count >= 1 {
            let tag = data[0]
            if tag == 0x3c { return .xml } // '<'
            if tag == 0x21 || tag == 0x31 || tag == 0x30 || tag == 0x69 || tag == 0x72 ||
               tag == 0x73 || tag == 0x53 || tag == 0x75 || tag == 0x64 || tag == 0x6c ||
               tag == 0x62 || tag == 0x7b || tag == 0x5b {
                return .binary
            }
        }
        return .xml
    }

    // --- XML ---
    public static func toXML(_ sd: LLSD, withDeclaration: Bool = false) -> String {
        var xml = ""
        xml.reserveCapacity(256)
        if withDeclaration {
            xml.append(xmlHeader)
        }
        xml.append("<llsd>")
        writeXmlElement(sd, into: &xml)
        xml.append("</llsd>")
        return xml
    }

    private static func writeXmlElement(_ sd: LLSD, into xml: inout String) {
        switch sd {
        case .undefined:
            xml.append("<undef/>")
        case .boolean(let b):
            xml.append("<boolean>")
            xml.append(b ? "true" : "false")
            xml.append("</boolean>")
        case .integer(let i):
            xml.append("<integer>")
            xml.append(String(i))
            xml.append("</integer>")
        case .real(let r):
            xml.append("<real>")
            if r.isNaN {
                xml.append("nan")
            } else if r.isInfinite {
                xml.append(r > 0 ? "inf" : "-inf")
            } else {
                xml.append(String(r))
            }
            xml.append("</real>")
        case .string(let s):
            if s.isEmpty {
                xml.append("<string/>")
            } else {
                xml.append("<string>")
                xml.append(xmlEscape(s))
                xml.append("</string>")
            }
        case .uuid(let u):
            if u.isNull {
                xml.append("<uuid/>")
            } else {
                xml.append("<uuid>")
                xml.append(u.description)
                xml.append("</uuid>")
            }
        case .date(let d):
            xml.append("<date>")
            xml.append(d.description)
            xml.append("</date>")
        case .uri(let u):
            if u.uriString.isEmpty {
                xml.append("<uri/>")
            } else {
                xml.append("<uri>")
                xml.append(xmlEscape(u.uriString))
                xml.append("</uri>")
            }
        case .binary(let b):
            if b.isEmpty {
                xml.append("<binary/>")
            } else {
                xml.append("<binary encoding=\"base64\">")
                xml.append(b.base64EncodedString())
                xml.append("</binary>")
            }
        case .map(let m):
            if m.isEmpty {
                xml.append("<map/>")
                return
            }
            xml.append("<map>")
            for (k, v) in m {
                xml.append("<key>")
                xml.append(xmlEscape(k))
                xml.append("</key>")
                writeXmlElement(v, into: &xml)
            }
            xml.append("</map>")
        case .array(let a):
            if a.isEmpty {
                xml.append("<array/>")
                return
            }
            xml.append("<array>")
            for v in a {
                writeXmlElement(v, into: &xml)
            }
            xml.append("</array>")
        }
    }

    public static func xmlEscape(_ s: String) -> String {
        return s.replacingOccurrences(of: "&", with: "&amp;")
                .replacingOccurrences(of: "<", with: "&lt;")
                .replacingOccurrences(of: ">", with: "&gt;")
                .replacingOccurrences(of: "\"", with: "&quot;")
                .replacingOccurrences(of: "'", with: "&apos;")
    }

    public static func xmlUnescape(_ s: String) -> String {
        var res = s.replacingOccurrences(of: "&lt;", with: "<")
                   .replacingOccurrences(of: "&gt;", with: ">")
                   .replacingOccurrences(of: "&quot;", with: "\"")
                   .replacingOccurrences(of: "&apos;", with: "'")
                   .replacingOccurrences(of: "&#39;", with: "'")
                   .replacingOccurrences(of: "&amp;", with: "&")
        if res.contains("&#") {
            res = decodeNumericEntities(res)
        }
        return res
    }

    private static func decodeNumericEntities(_ s: String) -> String {
        var result = ""
        var index = s.startIndex
        while index < s.endIndex {
            if s[index] == "&" {
                let rest = s[index...]
                if rest.hasPrefix("&#x") || rest.hasPrefix("&#X") {
                    if let semi = rest.firstIndex(of: ";") {
                        let numStart = s.index(index, offsetBy: 3)
                        let numStr = String(s[numStart..<semi])
                        if let codePoint = UInt32(numStr, radix: 16), let scalar = UnicodeScalar(codePoint) {
                            result.append(Character(scalar))
                            index = s.index(after: semi)
                            continue
                        }
                    }
                } else if rest.hasPrefix("&#") {
                    if let semi = rest.firstIndex(of: ";") {
                        let numStart = s.index(index, offsetBy: 2)
                        let numStr = String(s[numStart..<semi])
                        if let codePoint = UInt32(numStr, radix: 10), let scalar = UnicodeScalar(codePoint) {
                            result.append(Character(scalar))
                            index = s.index(after: semi)
                            continue
                        }
                    }
                }
            }
            result.append(s[index])
            index = s.index(after: index)
        }
        return result
    }

    public static func fromXML(_ xml: String) -> LLSD {
        let parser = LLSDXMLParser(input: xml)
        return parser.parse()
    }

    // --- Binary ---
    public static func toBinary(_ sd: LLSD) -> Data {
        var data = Data()
        writeBinary(&data, sd)
        return data
    }

    private static func writeBinary(_ data: inout Data, _ sd: LLSD) {
        switch sd {
        case .undefined:
            data.append(33) // '!'
        case .boolean(let b):
            data.append(b ? 49 : 48) // '1' or '0'
        case .integer(let i):
            data.append(105) // 'i'
            var be32 = Int32(truncatingIfNeeded: i).bigEndian
            withUnsafeBytes(of: &be32) { data.append(contentsOf: $0) }
        case .real(let r):
            data.append(114) // 'r'
            var bitPattern = r.bitPattern.bigEndian
            withUnsafeBytes(of: &bitPattern) { data.append(contentsOf: $0) }
        case .string(let s):
            data.append(115) // 's'
            let utf8 = Data(s.utf8)
            var len32 = Int32(utf8.count).bigEndian
            withUnsafeBytes(of: &len32) { data.append(contentsOf: $0) }
            data.append(utf8)
        case .uuid(let u):
            data.append(117) // 'u'
            data.append(contentsOf: u.bytes)
        case .date(let d):
            data.append(100) // 'd'
            var bitPattern = d.secondsSinceEpoch.bitPattern.littleEndian
            withUnsafeBytes(of: &bitPattern) { data.append(contentsOf: $0) }
        case .uri(let u):
            data.append(108) // 'l'
            let utf8 = Data(u.uriString.utf8)
            var len32 = Int32(utf8.count).bigEndian
            withUnsafeBytes(of: &len32) { data.append(contentsOf: $0) }
            data.append(utf8)
        case .binary(let b):
            data.append(98) // 'b'
            var len32 = Int32(b.count).bigEndian
            withUnsafeBytes(of: &len32) { data.append(contentsOf: $0) }
            data.append(b)
        case .map(let m):
            data.append(123) // '{'
            var count32 = Int32(m.count).bigEndian
            withUnsafeBytes(of: &count32) { data.append(contentsOf: $0) }
            for (k, v) in m {
                data.append(107) // 'k'
                let kUtf8 = Data(k.utf8)
                var kLen32 = Int32(kUtf8.count).bigEndian
                withUnsafeBytes(of: &kLen32) { data.append(contentsOf: $0) }
                data.append(kUtf8)
                writeBinary(&data, v)
            }
            data.append(125) // '}'
        case .array(let a):
            data.append(91) // '['
            var count32 = Int32(a.count).bigEndian
            withUnsafeBytes(of: &count32) { data.append(contentsOf: $0) }
            for item in a {
                writeBinary(&data, item)
            }
            data.append(93) // ']'
        }
    }

    private static func loadInt32BE(_ data: Data, at offset: Int) -> Int32 {
        return data.subdata(in: offset..<(offset + 4)).withUnsafeBytes { ptr -> Int32 in
            var val: Int32 = 0
            memcpy(&val, ptr.baseAddress!, 4)
            return val
        }.bigEndian
    }

    private static func loadUInt64BE(_ data: Data, at offset: Int) -> UInt64 {
        return data.subdata(in: offset..<(offset + 8)).withUnsafeBytes { ptr -> UInt64 in
            var val: UInt64 = 0
            memcpy(&val, ptr.baseAddress!, 8)
            return val
        }.bigEndian
    }

    private static func loadUInt64LE(_ data: Data, at offset: Int) -> UInt64 {
        return data.subdata(in: offset..<(offset + 8)).withUnsafeBytes { ptr -> UInt64 in
            var val: UInt64 = 0
            memcpy(&val, ptr.baseAddress!, 8)
            return val
        }.littleEndian
    }

    public static func fromBinary(_ data: Data) -> LLSD {
        guard !data.isEmpty else { return .undefined }
        var offset = 0
        if data.count >= 2 && data[0] == 60 && data[1] == 63 { // '<?'
            for i in 0..<data.count {
                if data[i] == 10 { // '\n'
                    offset = i + 1
                    break
                }
            }
        }
        let res = readBinaryValue(data, offset: offset)
        return res.value
    }

    private struct ReadResult {
        let value: LLSD
        let offset: Int
    }

    private static func readBinaryValue(_ data: Data, offset: Int) -> ReadResult {
        guard offset < data.count else { return ReadResult(value: .undefined, offset: offset) }
        var pos = offset
        let tag = data[pos]
        pos += 1

        switch tag {
        case 33: // '!'
            return ReadResult(value: .undefined, offset: pos)
        case 49: // '1'
            return ReadResult(value: .boolean(true), offset: pos)
        case 48: // '0'
            return ReadResult(value: .boolean(false), offset: pos)
        case 105: // 'i'
            guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let be32 = loadInt32BE(data, at: pos)
            return ReadResult(value: .integer(Int64(be32)), offset: pos + 4)
        case 114: // 'r'
            guard pos + 8 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let be64 = loadUInt64BE(data, at: pos)
            let doubleVal = Double(bitPattern: be64)
            return ReadResult(value: .real(doubleVal), offset: pos + 8)
        case 115: // 's'
            guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let len32 = Int(loadInt32BE(data, at: pos))
            pos += 4
            guard len32 >= 0 && pos + len32 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let strData = data.subdata(in: pos..<pos+len32)
            let str = String(data: strData, encoding: .utf8) ?? ""
            return ReadResult(value: .string(str), offset: pos + len32)
        case 83: // 'S' (Short string)
            guard pos + 1 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let len8 = Int(data[pos])
            pos += 1
            guard pos + len8 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let strData = data.subdata(in: pos..<pos+len8)
            let str = String(data: strData, encoding: .utf8) ?? ""
            return ReadResult(value: .string(str), offset: pos + len8)
        case 117: // 'u'
            guard pos + 16 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let bytes = Array(data.subdata(in: pos..<pos+16))
            return ReadResult(value: .uuid(LLUUID(bytes: bytes)), offset: pos + 16)
        case 100: // 'd'
            guard pos + 8 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let le64 = loadUInt64LE(data, at: pos)
            let doubleVal = Double(bitPattern: le64)
            return ReadResult(value: .date(LLDate(secondsSinceEpoch: doubleVal)), offset: pos + 8)
        case 108: // 'l'
            guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let len32 = Int(loadInt32BE(data, at: pos))
            pos += 4
            guard len32 >= 0 && pos + len32 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let strData = data.subdata(in: pos..<pos+len32)
            let str = String(data: strData, encoding: .utf8) ?? ""
            return ReadResult(value: .uri(LLURI(uriString: str)), offset: pos + len32)
        case 98: // 'b'
            guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let len32 = Int(loadInt32BE(data, at: pos))
            pos += 4
            guard len32 >= 0 && pos + len32 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let binData = data.subdata(in: pos..<pos+len32)
            return ReadResult(value: .binary(binData), offset: pos + len32)
        case 123: // '{'
            guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let count = Int(loadInt32BE(data, at: pos))
            pos += 4
            guard count >= 0 else { return ReadResult(value: .undefined, offset: data.count) }
            var map = [String: LLSD]()
            for _ in 0..<count {
                guard pos < data.count else { break }
                let kTag = data[pos]
                pos += 1
                let keyStr: String
                if kTag == 107 || kTag == 115 { // 'k' or 's'
                    guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
                    let kLen = Int(loadInt32BE(data, at: pos))
                    pos += 4
                    guard kLen >= 0 && pos + kLen <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
                    keyStr = String(data: data.subdata(in: pos..<pos+kLen), encoding: .utf8) ?? ""
                    pos += kLen
                } else if kTag == 83 { // 'S'
                    guard pos + 1 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
                    let kLen = Int(data[pos])
                    pos += 1
                    guard pos + kLen <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
                    keyStr = String(data: data.subdata(in: pos..<pos+kLen), encoding: .utf8) ?? ""
                    pos += kLen
                } else {
                    return ReadResult(value: .undefined, offset: data.count)
                }

                let valRes = readBinaryValue(data, offset: pos)
                map[keyStr] = valRes.value
                pos = valRes.offset
            }
            if pos < data.count && data[pos] == 125 { // '}'
                pos += 1
            }
            return ReadResult(value: .map(map), offset: pos)
        case 91: // '['
            guard pos + 4 <= data.count else { return ReadResult(value: .undefined, offset: data.count) }
            let count = Int(loadInt32BE(data, at: pos))
            pos += 4
            guard count >= 0 else { return ReadResult(value: .undefined, offset: data.count) }
            var arr = [LLSD]()
            for _ in 0..<count {
                let valRes = readBinaryValue(data, offset: pos)
                arr.append(valRes.value)
                pos = valRes.offset
            }
            if pos < data.count && data[pos] == 93 { // ']'
                pos += 1
            }
            return ReadResult(value: .array(arr), offset: pos)
        default:
            return ReadResult(value: .undefined, offset: pos)
        }
    }

    // --- Notation ---
    public static func toNotation(_ sd: LLSD) -> String {
        switch sd {
        case .undefined:
            return "!"
        case .boolean(let b):
            return b ? "true" : "false"
        case .integer(let i):
            return "i\(i)"
        case .real(let r):
            if r.isNaN { return "rnan" }
            if r.isInfinite { return r > 0 ? "rinf" : "r-inf" }
            return "r\(r)"
        case .string(let s):
            return "'\(notationEscape(s))'"
        case .uuid(let u):
            return "u\(u.description)"
        case .date(let d):
            return "d\"\(d.description)\""
        case .uri(let u):
            return "l\"\(notationEscapeDouble(u.uriString))\""
        case .binary(let b):
            return "b64\"\(b.base64EncodedString())\""
        case .map(let m):
            let pairs = m.keys.sorted().map { "'\(notationEscape($0))':\(toNotation(m[$0]!))" }
            return "{\(pairs.joined(separator: ","))}"
        case .array(let a):
            let items = a.map { toNotation($0) }
            return "[\(items.joined(separator: ","))]"
        }
    }

    private static func notationEscape(_ s: String) -> String {
        return s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'")
    }

    private static func notationEscapeDouble(_ s: String) -> String {
        return s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
    }

    public static func fromNotation(_ text: String) -> LLSD {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if clean.isEmpty { return .undefined }
        var input = clean
        if input.hasPrefix("<?llsd/notation?>") || input.hasPrefix("<? llsd/notation ?>") {
            if let range = input.range(of: "\n") {
                input = String(input[range.upperBound...])
            }
        }
        return SwiftNotationParser(input).parse()
    }
}

private class SwiftNotationParser {
    private let text: String
    private var index: String.Index

    init(_ text: String) {
        self.text = text
        self.index = text.startIndex
    }

    func parse() -> LLSD {
        skipWs()
        return parseValue()
    }

    private func skipWs() {
        while index < text.endIndex && text[index].isWhitespace {
            index = text.index(after: index)
        }
    }

    private func peek() -> Character? {
        return index < text.endIndex ? text[index] : nil
    }

    private func peekAt(_ offset: Int) -> Character? {
        guard let idx = text.index(index, offsetBy: offset, limitedBy: text.endIndex), idx < text.endIndex else { return nil }
        return text[idx]
    }

    @discardableResult
    private func consume() -> Character {
        let c = text[index]
        index = text.index(after: index)
        return c
    }

    private func expect(_ c: Character) {
        if index < text.endIndex && text[index] == c {
            index = text.index(after: index)
        }
    }

    func parseValue() -> LLSD {
        skipWs()
        guard let c = peek() else { return .undefined }

        if c == "!" {
            consume()
            return .undefined
        }
        if c == "T" || c == "t" { return parseBoolWord(true) }
        if c == "F" || c == "f" { return parseBoolWord(false) }
        if c == "1" { consume(); return .boolean(true) }
        if c == "0" { consume(); return .boolean(false) }
        if c == "i" {
            consume()
            let numStr = parseNumberWord()
            return .integer(Int64(numStr) ?? 0)
        }
        if c == "r" {
            consume()
            let word = parseNumberWord()
            let wLower = word.lowercased()
            if wLower == "nan" { return .real(Double.nan) }
            if wLower == "inf" || wLower == "+inf" || wLower == "infinity" { return .real(Double.infinity) }
            if wLower == "-inf" || wLower == "-infinity" { return .real(-Double.infinity) }
            return .real(Double(word) ?? 0.0)
        }
        if c == "u" {
            consume()
            let uuidStr = parseUuidLiteral()
            if let u = LLUUID(string: uuidStr) {
                return .uuid(u)
            }
            return .uuid(LLUUID.null)
        }
        if c == "d" {
            consume()
            let str = parseQuotedAfterTag()
            if let d = LLDate(isoString: str) {
                return .date(d)
            }
            return .date(LLDate.null)
        }
        if c == "l" {
            consume()
            let str = parseQuotedAfterTag()
            return .uri(LLURI(uriString: str))
        }
        if c == "b" { return parseBinaryNotation() }
        if c == "s" { return parseSizedString() }
        if c == "'" { return .string(parseSingleQuoted()) }
        if c == "\"" { return .string(parseDoubleQuoted()) }
        if c == "{" { return parseMap() }
        if c == "[" { return parseArray() }

        consume()
        return .undefined
    }

    private func parseBoolWord(_ val: Bool) -> LLSD {
        let word = val ? "true" : "false"
        if let endIdx = text.index(index, offsetBy: word.count, limitedBy: text.endIndex) {
            let sub = String(text[index..<endIdx])
            if sub.lowercased() == word {
                index = endIdx
            } else {
                consume()
            }
        } else {
            consume()
        }
        return .boolean(val)
    }

    private func parseNumberWord() -> String {
        let start = index
        while index < text.endIndex {
            let c = text[index]
            if c.isWhitespace || c == "," || c == "}" || c == "]" { break }
            index = text.index(after: index)
        }
        return String(text[start..<index])
    }

    private func parseUuidLiteral() -> String {
        skipWs()
        if peek() == "\"" { return parseDoubleQuoted() }
        if peek() == "'" { return parseSingleQuoted() }
        let start = index
        let end = text.index(index, offsetBy: 36, limitedBy: text.endIndex) ?? text.endIndex
        index = end
        return String(text[start..<end])
    }

    private func parseQuotedAfterTag() -> String {
        skipWs()
        if peek() == "\"" { return parseDoubleQuoted() }
        if peek() == "'" { return parseSingleQuoted() }
        return ""
    }

    private func parseDoubleQuoted() -> String {
        expect("\"")
        var res = ""
        while index < text.endIndex && text[index] != "\"" {
            if text[index] == "\\" {
                let nextIdx = text.index(after: index)
                if nextIdx < text.endIndex {
                    index = nextIdx
                    res.append(decodeEscape(text[index]))
                }
            } else {
                res.append(text[index])
            }
            index = text.index(after: index)
        }
        if index < text.endIndex { consume() }
        return res
    }

    private func parseSingleQuoted() -> String {
        expect("'")
        var res = ""
        while index < text.endIndex && text[index] != "'" {
            if text[index] == "\\" {
                let nextIdx = text.index(after: index)
                if nextIdx < text.endIndex {
                    index = nextIdx
                    res.append(decodeEscape(text[index]))
                }
            } else {
                res.append(text[index])
            }
            index = text.index(after: index)
        }
        if index < text.endIndex { consume() }
        return res
    }

    private func decodeEscape(_ c: Character) -> Character {
        if c == "n" { return "\n" }
        if c == "t" { return "\t" }
        if c == "r" { return "\r" }
        return c
    }

    private func parseSizedString() -> LLSD {
        consume() // 's'
        if peek() == "(" {
            consume()
            let numStart = index
            while index < text.endIndex && text[index] != ")" {
                index = text.index(after: index)
            }
            let sizeStr = String(text[numStart..<index])
            let size = Int(sizeStr) ?? 0
            if index < text.endIndex { consume() } // ')'
            if index < text.endIndex && (text[index] == "\"" || text[index] == "'") { consume() }
            let end = text.index(index, offsetBy: size, limitedBy: text.endIndex) ?? text.endIndex
            let s = String(text[index..<end])
            index = end
            if index < text.endIndex && (text[index] == "\"" || text[index] == "'") { consume() }
            return .string(s)
        }
        if peek() == "\"" { return .string(parseDoubleQuoted()) }
        if peek() == "'" { return .string(parseSingleQuoted()) }
        return .string("")
    }

    private func parseBinaryNotation() -> LLSD {
        consume() // 'b'
        if peekAt(0) == "6" && peekAt(1) == "4" {
            index = text.index(index, offsetBy: 2)
            let dataStr = parseQuotedAfterTag()
            if let data = Data(base64Encoded: dataStr) {
                return .binary(data)
            }
            return .binary(Data())
        }
        if peekAt(0) == "1" && peekAt(1) == "6" {
            index = text.index(index, offsetBy: 2)
            let dataStr = parseQuotedAfterTag().filter { !$0.isWhitespace }
            var bytes = [UInt8]()
            var idx = dataStr.startIndex
            while idx < dataStr.endIndex {
                let nextIdx = dataStr.index(idx, offsetBy: 2, limitedBy: dataStr.endIndex) ?? dataStr.endIndex
                if let byte = UInt8(dataStr[idx..<nextIdx], radix: 16) {
                    bytes.append(byte)
                }
                idx = nextIdx
            }
            return .binary(Data(bytes))
        }
        if peekAt(0) == "(" {
            consume() // '('
            let numStart = index
            while index < text.endIndex && text[index] != ")" {
                index = text.index(after: index)
            }
            let sizeStr = String(text[numStart..<index])
            let size = Int(sizeStr) ?? 0
            if index < text.endIndex { consume() } // ')'
            if index < text.endIndex && (text[index] == "\"" || text[index] == "'") { consume() }
            let end = text.index(index, offsetBy: size, limitedBy: text.endIndex) ?? text.endIndex
            let bytes = Array(String(text[index..<end]).utf8)
            index = end
            if index < text.endIndex && (text[index] == "\"" || text[index] == "'") { consume() }
            return .binary(Data(bytes))
        }
        return .binary(Data())
    }

    private func parseMap() -> LLSD {
        consume() // '{'
        var map = [String: LLSD]()
        skipWs()
        while index < text.endIndex && peek() != "}" {
            skipWs()
            if peek() == "}" { break }
            var key = ""
            if let c = peek() {
                if c == "'" { key = parseSingleQuoted() }
                else if c == "\"" { key = parseDoubleQuoted() }
                else if c == "s" { key = parseSizedString().asString() }
                else { key = parseNumberWord() }
            }

            skipWs()
            if peek() == ":" { consume() }
            skipWs()
            map[key] = parseValue()
            skipWs()
            if peek() == "," { consume() }
            skipWs()
        }
        if index < text.endIndex && peek() == "}" { consume() }
        return .map(map)
    }

    private func parseArray() -> LLSD {
        consume() // '['
        var arr = [LLSD]()
        skipWs()
        while index < text.endIndex && peek() != "]" {
            skipWs()
            if peek() == "]" { break }
            arr.append(parseValue())
            skipWs()
            if peek() == "," { consume() }
            skipWs()
        }
        if index < text.endIndex && peek() == "]" { consume() }
        return .array(arr)
    }
}

private class LLSDXMLParser {
    struct TagToken {
        let name: String
        let attributes: [String: String]
        let isEnd: Bool
        let isSelfClosing: Bool
    }

    private let input: String
    private var index: String.Index
    private static let maxDepth = 256

    init(input: String) {
        self.input = input
        self.index = input.startIndex
    }

    func parse() -> LLSD {
        while index < input.endIndex {
            skipWhitespaceAndComments()
            if index >= input.endIndex { break }
            if input[index] == "<" {
                if let tag = readTagToken() {
                    if tag.isEnd { continue }
                    if tag.name.lowercased() == "llsd" {
                        if tag.isSelfClosing { return .undefined }
                        return parseValue(depth: 0)
                    } else {
                        return parseElement(tag: tag, depth: 0)
                    }
                }
            } else {
                index = input.index(after: index)
            }
        }
        return .undefined
    }

    private func parseValue(depth: Int) -> LLSD {
        guard depth <= LLSDXMLParser.maxDepth else { return .undefined }
        while index < input.endIndex {
            skipWhitespaceAndComments()
            if index >= input.endIndex { break }
            if input[index] == "<" {
                let saved = index
                if let tag = readTagToken() {
                    if tag.isEnd {
                        if tag.name.lowercased() == "llsd" { return .undefined }
                        return .undefined
                    }
                    return parseElement(tag: tag, depth: depth)
                } else {
                    index = saved
                    break
                }
            } else {
                index = input.index(after: index)
            }
        }
        return .undefined
    }

    private func parseElement(tag: TagToken, depth: Int) -> LLSD {
        guard depth <= LLSDXMLParser.maxDepth else { return .undefined }
        let name = tag.name.lowercased()

        if tag.isSelfClosing {
            switch name {
            case "undef": return .undefined
            case "boolean": return .boolean(false)
            case "integer": return .integer(0)
            case "real": return .real(0.0)
            case "string": return .string("")
            case "uuid": return .uuid(.null)
            case "date": return .date(.null)
            case "uri": return .uri(LLURI(uriString: ""))
            case "binary": return .binary(Data())
            case "map": return .map([:])
            case "array": return .array([])
            default: return .undefined
            }
        }

        switch name {
        case "undef":
            _ = readContentUntilEndTag(name)
            return .undefined
        case "boolean":
            let raw = readContentUntilEndTag(name).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            return .boolean(raw == "true" || raw == "1" || raw == "t")
        case "integer":
            let raw = readContentUntilEndTag(name).trimmingCharacters(in: .whitespacesAndNewlines)
            return .integer(Int64(raw) ?? 0)
        case "real":
            let raw = readContentUntilEndTag(name).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if raw == "nan" { return .real(Double.nan) }
            if raw == "inf" || raw == "+inf" || raw == "infinity" { return .real(Double.infinity) }
            if raw == "-inf" || raw == "-infinity" { return .real(-Double.infinity) }
            return .real(Double(raw) ?? 0.0)
        case "string":
            let raw = readContentUntilEndTag(name)
            return .string(LLSDSerialize.xmlUnescape(raw))
        case "uuid":
            let raw = readContentUntilEndTag(name).trimmingCharacters(in: .whitespacesAndNewlines)
            return .uuid(LLUUID(string: raw) ?? .null)
        case "date":
            let raw = readContentUntilEndTag(name).trimmingCharacters(in: .whitespacesAndNewlines)
            return .date(LLDate(isoString: raw) ?? .null)
        case "uri":
            let raw = readContentUntilEndTag(name).trimmingCharacters(in: .whitespacesAndNewlines)
            return .uri(LLURI(uriString: LLSDSerialize.xmlUnescape(raw)))
        case "binary":
            let raw = readContentUntilEndTag(name)
                .replacingOccurrences(of: "\n", with: "")
                .replacingOccurrences(of: "\r", with: "")
                .replacingOccurrences(of: " ", with: "")
                .replacingOccurrences(of: "\t", with: "")
            let encoding = tag.attributes["encoding"]?.lowercased()
            if encoding == "base16" {
                var bytes = [UInt8]()
                var idx = raw.startIndex
                while idx < raw.endIndex {
                    let nextIdx = raw.index(idx, offsetBy: 2, limitedBy: raw.endIndex) ?? raw.endIndex
                    if let byte = UInt8(raw[idx..<nextIdx], radix: 16) {
                        bytes.append(byte)
                    }
                    idx = nextIdx
                }
                return .binary(Data(bytes))
            }
            let data = Data(base64Encoded: raw) ?? Data()
            return .binary(data)
        case "map":
            var map = [String: LLSD]()
            while index < input.endIndex {
                skipWhitespaceAndComments()
                if index >= input.endIndex { break }
                if input[index] == "<" {
                    guard let childTag = readTagToken() else { break }
                    if childTag.isEnd {
                        if childTag.name.lowercased() == "map" {
                            return .map(map)
                        }
                        continue
                    }
                    if childTag.name.lowercased() == "key" {
                        let keyName: String
                        if childTag.isSelfClosing {
                            keyName = ""
                        } else {
                            let rawKey = readContentUntilEndTag("key")
                            keyName = LLSDSerialize.xmlUnescape(rawKey)
                        }
                        let val = parseValue(depth: depth + 1)
                        map[keyName] = val
                    }
                } else {
                    index = input.index(after: index)
                }
            }
            return .map(map)
        case "array":
            var array = [LLSD]()
            while index < input.endIndex {
                skipWhitespaceAndComments()
                if index >= input.endIndex { break }
                if input[index] == "<" {
                    guard let childTag = readTagToken() else { break }
                    if childTag.isEnd {
                        if childTag.name.lowercased() == "array" {
                            return .array(array)
                        }
                        continue
                    }
                    let childVal = parseElement(tag: childTag, depth: depth + 1)
                    array.append(childVal)
                } else {
                    index = input.index(after: index)
                }
            }
            return .array(array)
        default:
            return .undefined
        }
    }

    private func skipWhitespaceAndComments() {
        while index < input.endIndex {
            let ch = input[index]
            if ch == " " || ch == "\t" || ch == "\r" || ch == "\n" {
                index = input.index(after: index)
                continue
            }
            if ch == "<" {
                let rest = input[index...]
                if rest.hasPrefix("<!--") {
                    if let end = rest.range(of: "-->") {
                        index = end.upperBound
                        continue
                    } else {
                        index = input.endIndex
                        break
                    }
                }
                if rest.hasPrefix("<?") {
                    if let end = rest.range(of: "?>") {
                        index = end.upperBound
                        continue
                    } else {
                        index = input.endIndex
                        break
                    }
                }
            }
            break
        }
    }

    private func readTagToken() -> TagToken? {
        guard index < input.endIndex, input[index] == "<" else { return nil }
        guard let close = input[index...].firstIndex(of: ">") else { return nil }
        let tagStr = String(input[input.index(after: index)..<close]).trimmingCharacters(in: .whitespacesAndNewlines)
        index = input.index(after: close)

        if tagStr.hasPrefix("/") {
            let name = String(tagStr.dropFirst()).trimmingCharacters(in: .whitespacesAndNewlines)
            return TagToken(name: name, attributes: [:], isEnd: true, isSelfClosing: false)
        }

        var isSelfClosing = false
        var content = tagStr
        if content.hasSuffix("/") {
            isSelfClosing = true
            content = String(content.dropLast()).trimmingCharacters(in: .whitespacesAndNewlines)
        }

        let parts = content.components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }
        guard let tagName = parts.first else { return nil }

        var attrs = [String: String]()
        if parts.count > 1 {
            let attrString = content.dropFirst(tagName.count).trimmingCharacters(in: .whitespacesAndNewlines)
            let attrPairs = attrString.components(separatedBy: " ")
            for pair in attrPairs {
                let kv = pair.components(separatedBy: "=")
                if kv.count == 2 {
                    let k = kv[0].trimmingCharacters(in: .whitespacesAndNewlines)
                    let v = kv[1].trimmingCharacters(in: CharacterSet(charactersIn: "\"'\t\r\n "))
                    attrs[k] = v
                }
            }
        }

        return TagToken(name: tagName, attributes: attrs, isEnd: false, isSelfClosing: isSelfClosing)
    }

    private func readContentUntilEndTag(_ tagName: String) -> String {
        var content = ""
        let endTagLower = "</" + tagName.lowercased() + ">"
        let endTagLowerWithSpace = "</" + tagName.lowercased() + " "

        while index < input.endIndex {
            let rest = input[index...].lowercased()
            if rest.hasPrefix(endTagLower) || rest.hasPrefix(endTagLowerWithSpace) {
                if let close = input[index...].firstIndex(of: ">") {
                    index = input.index(after: close)
                }
                break
            }

            if input[index...].hasPrefix("<![CDATA[") {
                index = input.index(index, offsetBy: 9)
                if let endRange = input[index...].range(of: "]]>") {
                    content.append(contentsOf: input[index..<endRange.lowerBound])
                    index = endRange.upperBound
                } else {
                    content.append(contentsOf: input[index...])
                    index = input.endIndex
                }
                continue
            }

            if input[index...].hasPrefix("<!--") {
                if let endRange = input[index...].range(of: "-->") {
                    index = endRange.upperBound
                } else {
                    index = input.endIndex
                }
                continue
            }

            content.append(input[index])
            index = input.index(after: index)
        }
        return content
    }
}
