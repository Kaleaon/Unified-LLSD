import 'dart:convert';
import 'dart:typed_data';

import 'llsd.dart';
import 'lluuid.dart';
import 'lldate.dart';
import 'lluri.dart';

enum LLSDFormat { xml, binary, notation }

class LLSDSerialize {
  static const String binaryHeader = "<?llsd/binary?>\n";
  static const String notationHeader = "<?llsd/notation?>\n";
  static const String xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>\n';

  // --- Auto-Detection & General Parse ---
  static LLSD parse(Uint8List bytes) {
    if (bytes.isEmpty) return LLSD.undefined;
    final format = detectFormat(bytes);
    switch (format) {
      case LLSDFormat.binary:
        return fromBinary(bytes);
      case LLSDFormat.notation:
        return fromNotation(utf8.decode(bytes, allowMalformed: true));
      case LLSDFormat.xml:
        return fromXML(utf8.decode(bytes, allowMalformed: true));
    }
  }

  static LLSD parseString(String string) {
    final clean = string.trim();
    if (clean.startsWith('<? llsd/binary ?>') ||
        clean.startsWith('<?llsd/binary?>')) {
      return fromBinary(Uint8List.fromList(utf8.encode(string)));
    }
    if (clean.startsWith('<? llsd/notation ?>') ||
        clean.startsWith('<?llsd/notation?>')) {
      return fromNotation(string);
    }
    return fromXML(string);
  }

  static LLSDFormat detectFormat(Uint8List bytes) {
    if (bytes.length >= 2 && bytes[0] == 0x3c && bytes[1] == 0x3f) {
      // "<?"
      final prefix = utf8.decode(
          bytes.sublist(0, bytes.length < 64 ? bytes.length : 64),
          allowMalformed: true);
      if (prefix.contains('llsd/binary')) return LLSDFormat.binary;
      if (prefix.contains('llsd/notation')) return LLSDFormat.notation;
      if (prefix.contains('xml')) return LLSDFormat.xml;
    }
    if (bytes.isNotEmpty) {
      final tag = bytes[0];
      if (tag == 0x3c) return LLSDFormat.xml; // '<'
      if (tag == 0x21 ||
          tag == 0x31 ||
          tag == 0x30 ||
          tag == 0x69 ||
          tag == 0x72 ||
          tag == 0x73 ||
          tag == 0x53 ||
          tag == 0x75 ||
          tag == 0x64 ||
          tag == 0x6c ||
          tag == 0x62 ||
          tag == 0x7b ||
          tag == 0x5b) {
        return LLSDFormat.binary;
      }
    }
    return LLSDFormat.xml;
  }

  // --- XML ---
  static String toXML(LLSD sd, {bool withDeclaration = false}) {
    final sb = StringBuffer();
    if (withDeclaration) sb.write(xmlHeader);
    sb.write('<llsd>');
    _writeXmlElement(sb, sd);
    sb.write('</llsd>');
    return sb.toString();
  }

  static void _writeXmlElement(StringBuffer sb, LLSD sd) {
    switch (sd.type) {
      case LLSDType.undefined:
        sb.write('<undef />');
        break;
      case LLSDType.boolean:
        sb.write('<boolean>${sd.asBoolean() ? "true" : "false"}</boolean>');
        break;
      case LLSDType.integer:
        sb.write('<integer>${sd.asInt()}</integer>');
        break;
      case LLSDType.real:
        final r = sd.asReal();
        if (r.isNaN) {
          sb.write('<real>nan</real>');
        } else if (r.isInfinite) {
          sb.write('<real>${r > 0 ? "inf" : "-inf"}</real>');
        } else {
          sb.write('<real>$r</real>');
        }
        break;
      case LLSDType.string:
        final s = sd.asString();
        if (s.isEmpty) {
          sb.write('<string/>');
        } else {
          sb.write('<string>${xmlEscape(s)}</string>');
        }
        break;
      case LLSDType.uuid:
        final u = sd.asUUID();
        if (u.isNull) {
          sb.write('<uuid/>');
        } else {
          sb.write('<uuid>$u</uuid>');
        }
        break;
      case LLSDType.date:
        final d = sd.asDate();
        if (d.isNull) {
          sb.write('<date/>');
        } else {
          sb.write('<date>${d.toISOString()}</date>');
        }
        break;
      case LLSDType.uri:
        final u = sd.asURI().asString();
        if (u.isEmpty) {
          sb.write('<uri/>');
        } else {
          sb.write('<uri>${xmlEscape(u)}</uri>');
        }
        break;
      case LLSDType.binary:
        final b = sd.asBinary();
        if (b.isEmpty) {
          sb.write('<binary/>');
        } else {
          sb.write('<binary encoding="base64">${base64Encode(b)}</binary>');
        }
        break;
      case LLSDType.map:
        final map = sd.asMap();
        if (map.isEmpty) {
          sb.write('<map/>');
        } else {
          sb.write('<map>');
          map.forEach((k, v) {
            sb.write('<key>${xmlEscape(k)}</key>');
            _writeXmlElement(sb, v);
          });
          sb.write('</map>');
        }
        break;
      case LLSDType.array:
        final list = sd.asArray();
        if (list.isEmpty) {
          sb.write('<array/>');
        } else {
          sb.write('<array>');
          for (final item in list) {
            _writeXmlElement(sb, item);
          }
          sb.write('</array>');
        }
        break;
    }
  }

  static String xmlEscape(String s) {
    return s
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
  }

  static String xmlUnescape(String s) {
    var res = s;
    if (res.contains('&#')) {
      res = _decodeNumericEntities(res);
    }
    return res
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&apos;', "'")
        .replaceAll('&amp;', '&');
  }

  static String _decodeNumericEntities(String s) {
    return s.replaceAllMapped(RegExp(r'&#(x[0-9a-fA-F]+|\d+);'), (match) {
      final codeStr = match.group(1)!;
      int? codePoint;
      if (codeStr.startsWith('x') || codeStr.startsWith('X')) {
        codePoint = int.tryParse(codeStr.substring(1), radix: 16);
      } else {
        codePoint = int.tryParse(codeStr, radix: 10);
      }
      if (codePoint != null && codePoint >= 0 && codePoint <= 0x10FFFF) {
        return String.fromCharCode(codePoint);
      }
      return match.group(0)!;
    });
  }

  static LLSD fromXML(String xml) {
    final parser = _LLSDXMLParser(xml);
    return parser.parse();
  }

  // --- Binary ---
  static Uint8List toBinary(LLSD sd) {
    final builder = BytesBuilder();
    builder.add(utf8.encode(binaryHeader));
    _writeBinary(builder, sd);
    return builder.toBytes();
  }

  static void _writeBinary(BytesBuilder bb, LLSD sd) {
    final bd = ByteData(8);
    switch (sd.type) {
      case LLSDType.undefined:
        bb.addByte(33); // '!'
        break;
      case LLSDType.boolean:
        bb.addByte(sd.asBoolean() ? 49 : 48); // '1' or '0'
        break;
      case LLSDType.integer:
        bb.addByte(105); // 'i'
        bd.setInt32(0, sd.asInt(), Endian.big);
        bb.add(bd.buffer.asUint8List(0, 4));
        break;
      case LLSDType.real:
        bb.addByte(114); // 'r'
        bd.setFloat64(0, sd.asReal(), Endian.big);
        bb.add(bd.buffer.asUint8List(0, 8));
        break;
      case LLSDType.string:
        bb.addByte(115); // 's'
        final bytes = utf8.encode(sd.asString());
        bd.setUint32(0, bytes.length, Endian.big);
        bb.add(bd.buffer.asUint8List(0, 4));
        bb.add(bytes);
        break;
      case LLSDType.uuid:
        bb.addByte(117); // 'u'
        bb.add(sd.asUUID().bytes);
        break;
      case LLSDType.date:
        bb.addByte(100); // 'd'
        bd.setFloat64(0, sd.asDate().secondsSinceEpoch, Endian.little);
        bb.add(bd.buffer.asUint8List(0, 8));
        break;
      case LLSDType.uri:
        bb.addByte(108); // 'l'
        final bytes = utf8.encode(sd.asURI().asString());
        bd.setUint32(0, bytes.length, Endian.big);
        bb.add(bd.buffer.asUint8List(0, 4));
        bb.add(bytes);
        break;
      case LLSDType.binary:
        bb.addByte(98); // 'b'
        final bytes = sd.asBinary();
        bd.setUint32(0, bytes.length, Endian.big);
        bb.add(bd.buffer.asUint8List(0, 4));
        bb.add(bytes);
        break;
      case LLSDType.map:
        bb.addByte(123); // '{'
        final m = sd.asMap();
        bd.setUint32(0, m.length, Endian.big);
        bb.add(bd.buffer.asUint8List(0, 4));
        for (final entry in m.entries) {
          bb.addByte(107); // 'k'
          final keyBytes = utf8.encode(entry.key);
          bd.setUint32(0, keyBytes.length, Endian.big);
          bb.add(bd.buffer.asUint8List(0, 4));
          bb.add(keyBytes);
          _writeBinary(bb, entry.value);
        }
        bb.addByte(125); // '}'
        break;
      case LLSDType.array:
        bb.addByte(91); // '['
        final a = sd.asArray();
        bd.setUint32(0, a.length, Endian.big);
        bb.add(bd.buffer.asUint8List(0, 4));
        for (final item in a) {
          _writeBinary(bb, item);
        }
        bb.addByte(93); // ']'
        break;
    }
  }

  static LLSD fromBinary(Uint8List bytes) {
    return _BinaryParser(bytes).parse();
  }

  // --- Notation ---
  static String toNotation(LLSD sd) {
    final sb = StringBuffer();
    _writeNotation(sb, sd);
    return sb.toString();
  }

  static void _writeNotation(StringBuffer sb, LLSD sd) {
    switch (sd.type) {
      case LLSDType.undefined:
        sb.write('!');
        break;
      case LLSDType.boolean:
        sb.write(sd.asBoolean() ? 'true' : 'false');
        break;
      case LLSDType.integer:
        sb.write('i${sd.asInt()}');
        break;
      case LLSDType.real:
        final r = sd.asReal();
        if (r.isNaN) {
          sb.write('rnan');
        } else if (r.isInfinite) {
          sb.write(r > 0 ? 'rinf' : '-rinf');
        } else {
          sb.write('r$r');
        }
        break;
      case LLSDType.string:
        sb.write("'${_notationEscape(sd.asString())}'");
        break;
      case LLSDType.uuid:
        sb.write('u${sd.asUUID()}');
        break;
      case LLSDType.date:
        sb.write('d"${sd.asDate().toISOString()}"');
        break;
      case LLSDType.uri:
        sb.write('l"${_notationEscapeDouble(sd.asURI().asString())}"');
        break;
      case LLSDType.binary:
        sb.write('b64"${base64Encode(sd.asBinary())}"');
        break;
      case LLSDType.map:
        sb.write('{');
        final m = sd.asMap();
        var first = true;
        for (final entry in m.entries) {
          if (!first) sb.write(',');
          first = false;
          sb.write("'${_notationEscape(entry.key)}':");
          _writeNotation(sb, entry.value);
        }
        sb.write('}');
        break;
      case LLSDType.array:
        sb.write('[');
        final a = sd.asArray();
        for (var i = 0; i < a.length; i++) {
          if (i > 0) sb.write(',');
          _writeNotation(sb, a[i]);
        }
        sb.write(']');
        break;
    }
  }

  static String _notationEscape(String s) {
    return s.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
  }

  static String _notationEscapeDouble(String s) {
    return s.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  }

  static LLSD fromNotation(String text) {
    return _NotationParser(text).parse();
  }
}

class _BinaryParser {
  final Uint8List bytes;
  int pos = 0;
  late final ByteData view;

  _BinaryParser(this.bytes) {
    view = ByteData.sublistView(bytes);
    if (bytes.length >= 2 && bytes[0] == 60 && bytes[1] == 63) {
      // '<?' header (e.g. '<?llsd/binary?>\n' or '<? llsd/binary ?>\n')
      for (var i = 2; i + 1 < bytes.length; i++) {
        if (bytes[i] == 63 && bytes[i + 1] == 62) {
          // '?>'
          pos = i + 2;
          if (pos < bytes.length && bytes[pos] == 13) pos++; // '\r'
          if (pos < bytes.length && bytes[pos] == 10) pos++; // '\n'
          break;
        }
      }
    }
  }

  LLSD parse() {
    return _parseValue();
  }

  LLSD _parseValue() {
    if (pos >= bytes.length) return LLSD.undefined;

    final marker = bytes[pos++];
    switch (marker) {
      case 33: // '!'
        return LLSD.undefined;
      case 48: // '0'
      case 102: // 'f'
      case 70: // 'F'
        return LLSD.boolVal(false);
      case 49: // '1'
      case 116: // 't'
      case 84: // 'T'
        return LLSD.boolVal(true);
      case 105: // 'i'
        if (pos + 4 > bytes.length) return LLSD.undefined;
        final val = view.getInt32(pos, Endian.big);
        pos += 4;
        return LLSD.intVal(val);
      case 114: // 'r'
        if (pos + 8 > bytes.length) return LLSD.undefined;
        final val = view.getFloat64(pos, Endian.big);
        pos += 8;
        return LLSD.realVal(val);
      case 117: // 'u'
        if (pos + 16 > bytes.length) return LLSD.undefined;
        final uuidBytes = bytes.sublist(pos, pos + 16);
        pos += 16;
        return LLSD.uuidVal(LLUUID.fromBytes(uuidBytes));
      case 115: // 's'
        if (pos + 4 > bytes.length) return LLSD.undefined;
        final len = view.getUint32(pos, Endian.big);
        pos += 4;
        if (pos + len > bytes.length) return LLSD.undefined;
        final strBytes = bytes.sublist(pos, pos + len);
        pos += len;
        return LLSD.stringVal(utf8.decode(strBytes));
      case 83: // 'S' (Short string)
        if (pos + 1 > bytes.length) return LLSD.undefined;
        final len = bytes[pos++];
        if (pos + len > bytes.length) return LLSD.undefined;
        final strBytes = bytes.sublist(pos, pos + len);
        pos += len;
        return LLSD.stringVal(utf8.decode(strBytes));
      case 100: // 'd'
        if (pos + 8 > bytes.length) return LLSD.undefined;
        final seconds = view.getFloat64(pos, Endian.little);
        pos += 8;
        return LLSD.dateVal(LLDate(seconds));
      case 108: // 'l'
        if (pos + 4 > bytes.length) return LLSD.undefined;
        final len = view.getUint32(pos, Endian.big);
        pos += 4;
        if (pos + len > bytes.length) return LLSD.undefined;
        final uriBytes = bytes.sublist(pos, pos + len);
        pos += len;
        return LLSD.uriVal(LLURI(utf8.decode(uriBytes)));
      case 98: // 'b'
        if (pos + 4 > bytes.length) return LLSD.undefined;
        final len = view.getUint32(pos, Endian.big);
        pos += 4;
        if (pos + len > bytes.length) return LLSD.undefined;
        final binBytes = bytes.sublist(pos, pos + len);
        pos += len;
        return LLSD.binaryVal(binBytes);
      case 123: // '{'
        if (pos + 4 > bytes.length) return LLSD.undefined;
        final count = view.getUint32(pos, Endian.big);
        pos += 4;
        final map = <String, LLSD>{};
        for (var i = 0; i < count; i++) {
          if (pos >= bytes.length) break;
          final keyTag = bytes[pos];
          String key;
          if (keyTag == 83) {
            // 'S' short string key
            pos++;
            if (pos + 1 > bytes.length) break;
            final keyLen = bytes[pos++];
            if (pos + keyLen > bytes.length) break;
            key = utf8.decode(bytes.sublist(pos, pos + keyLen));
            pos += keyLen;
          } else {
            if (keyTag == 107 || keyTag == 115) pos++; // 'k' or 's'
            if (pos + 4 > bytes.length) break;
            final keyLen = view.getUint32(pos, Endian.big);
            pos += 4;
            if (pos + keyLen > bytes.length) break;
            key = utf8.decode(bytes.sublist(pos, pos + keyLen));
            pos += keyLen;
          }
          final val = _parseValue();
          map[key] = val;
        }
        if (pos < bytes.length && bytes[pos] == 125) pos++; // '}'
        return LLSD.mapVal(map);
      case 91: // '['
        if (pos + 4 > bytes.length) return LLSD.undefined;
        final count = view.getUint32(pos, Endian.big);
        pos += 4;
        final list = <LLSD>[];
        for (var i = 0; i < count; i++) {
          if (pos >= bytes.length) break;
          list.add(_parseValue());
        }
        if (pos < bytes.length && bytes[pos] == 93) pos++; // ']'
        return LLSD.arrayVal(list);
      default:
        return LLSD.undefined;
    }
  }
}

class _NotationParser {
  final String source;
  int pos = 0;

  _NotationParser(this.source);

  void _skipWhitespaceAndComments() {
    while (pos < source.length) {
      final ch = source.codeUnitAt(pos);
      if (ch <= 32 || ch == 44) {
        // whitespace or comma
        pos++;
        continue;
      }
      if (source.startsWith('<?', pos)) {
        final end = source.indexOf('?>', pos);
        if (end != -1) {
          pos = end + 2;
          continue;
        }
      }
      break;
    }
  }

  LLSD parse() {
    _skipWhitespaceAndComments();
    if (pos >= source.length) return LLSD.undefined;
    return _parseValue();
  }

  LLSD _parseValue() {
    _skipWhitespaceAndComments();
    if (pos >= source.length) return LLSD.undefined;

    final ch = source[pos];

    if (ch == '!') {
      pos++;
      return LLSD.undefined;
    }

    if (ch == '1') {
      pos++;
      return LLSD.boolVal(true);
    }
    if (ch == '0') {
      pos++;
      return LLSD.boolVal(false);
    }

    if (ch == 't' || ch == 'T') {
      if (pos + 4 <= source.length &&
          source.substring(pos, pos + 4).toLowerCase() == 'true') {
        pos += 4;
      } else {
        pos++;
      }
      return LLSD.boolVal(true);
    }
    if (ch == 'f' || ch == 'F') {
      if (pos + 5 <= source.length &&
          source.substring(pos, pos + 5).toLowerCase() == 'false') {
        pos += 5;
      } else {
        pos++;
      }
      return LLSD.boolVal(false);
    }

    if (ch == 'i') {
      pos++;
      final start = pos;
      if (pos < source.length && (source[pos] == '-' || source[pos] == '+')) {
        pos++;
      }
      while (pos < source.length && _isDigit(source[pos])) pos++;
      final numStr = source.substring(start, pos);
      return LLSD.intVal(int.tryParse(numStr) ?? 0);
    }

    if (ch == 'r') {
      pos++;
      final restLower = source.substring(pos).toLowerCase();
      if (restLower.startsWith('nan')) {
        pos += 3;
        return LLSD.realVal(double.nan);
      }
      if (restLower.startsWith('+inf')) {
        pos += 4;
        return LLSD.realVal(double.infinity);
      }
      if (restLower.startsWith('inf')) {
        pos += 3;
        return LLSD.realVal(double.infinity);
      }
      if (restLower.startsWith('-inf')) {
        pos += 4;
        return LLSD.realVal(double.negativeInfinity);
      }
      final start = pos;
      if (pos < source.length && (source[pos] == '-' || source[pos] == '+')) {
        pos++;
      }
      while (pos < source.length &&
          (_isDigit(source[pos]) ||
              source[pos] == '.' ||
              source[pos] == 'e' ||
              source[pos] == 'E' ||
              source[pos] == '+' ||
              source[pos] == '-')) {
        pos++;
      }
      final numStr = source.substring(start, pos);
      return LLSD.realVal(double.tryParse(numStr) ?? 0.0);
    }

    if (source.startsWith('-rinf', pos)) {
      pos += 5;
      return LLSD.realVal(double.negativeInfinity);
    }

    if (ch == 'u') {
      pos++;
      _skipWhitespaceAndComments();
      if (pos < source.length && (source[pos] == '"' || source[pos] == "'")) {
        final uuidStr = _parseQuotedString(source[pos]);
        return LLSD.uuidVal(LLUUID.fromString(uuidStr));
      }
      if (pos + 36 <= source.length) {
        final uuidStr = source.substring(pos, pos + 36);
        pos += 36;
        return LLSD.uuidVal(LLUUID.fromString(uuidStr));
      }
    }

    if (ch == 'd') {
      pos++;
      _skipWhitespaceAndComments();
      if (pos < source.length && (source[pos] == '"' || source[pos] == "'")) {
        final str = _parseQuotedString(source[pos]);
        return LLSD.dateVal(LLDate.fromISOString(str));
      }
    }

    if (ch == 'l') {
      pos++;
      _skipWhitespaceAndComments();
      if (pos < source.length && (source[pos] == '"' || source[pos] == "'")) {
        final str = _parseQuotedString(source[pos]);
        return LLSD.uriVal(LLURI(str));
      }
    }

    if (ch == 'b') {
      if (source.startsWith('b64', pos)) {
        pos += 3;
        _skipWhitespaceAndComments();
        if (pos < source.length && (source[pos] == '"' || source[pos] == "'")) {
          final str = _parseQuotedString(source[pos]);
          try {
            return LLSD.binaryVal(base64Decode(str));
          } catch (_) {
            return LLSD.binaryVal(Uint8List(0));
          }
        }
      } else if (source.startsWith('b16', pos)) {
        pos += 3;
        _skipWhitespaceAndComments();
        if (pos < source.length && (source[pos] == '"' || source[pos] == "'")) {
          final str = _parseQuotedString(source[pos]);
          try {
            final bytes = Uint8List(str.length ~/ 2);
            for (var i = 0; i < bytes.length; i++) {
              bytes[i] = int.parse(str.substring(i * 2, i * 2 + 2), radix: 16);
            }
            return LLSD.binaryVal(bytes);
          } catch (_) {
            return LLSD.binaryVal(Uint8List(0));
          }
        }
      } else if (source.startsWith('b(', pos)) {
        pos += 2;
        final closeParen = source.indexOf(')', pos);
        if (closeParen != -1) {
          final len = int.tryParse(source.substring(pos, closeParen)) ?? 0;
          pos = closeParen + 1;
          if (pos < source.length &&
              (source[pos] == '"' || source[pos] == "'")) {
            pos++;
            final end = (pos + len <= source.length) ? pos + len : source.length;
            final bytes = Uint8List(end - pos);
            for (var i = 0; i < bytes.length; i++) {
              bytes[i] = source.codeUnitAt(pos + i);
            }
            pos = end;
            if (pos < source.length &&
                (source[pos] == '"' || source[pos] == "'")) {
              pos++;
            }
            return LLSD.binaryVal(bytes);
          }
        }
      }
    }

    if (ch == "'" || ch == '"') {
      final str = _parseQuotedString(ch);
      return LLSD.stringVal(str);
    }

    if (ch == 's') {
      pos++;
      if (pos < source.length && source[pos] == '(') {
        final closeParen = source.indexOf(')', pos);
        if (closeParen != -1) {
          final len = int.tryParse(source.substring(pos + 1, closeParen)) ?? 0;
          pos = closeParen + 1;
          if (pos < source.length &&
              (source[pos] == '"' || source[pos] == "'")) {
            pos++;
            final strBytes = utf8.encode(source.substring(pos));
            final resStr = utf8.decode(strBytes.sublist(0, len));
            pos += len + 1;
            return LLSD.stringVal(resStr);
          }
        }
      }
      _skipWhitespaceAndComments();
      if (pos < source.length && (source[pos] == '"' || source[pos] == "'")) {
        final str = _parseQuotedString(source[pos]);
        return LLSD.stringVal(str);
      }
    }

    if (ch == '{') {
      pos++; // '{'
      final map = <String, LLSD>{};
      while (pos < source.length) {
        _skipWhitespaceAndComments();
        if (pos < source.length && source[pos] == '}') {
          pos++;
          break;
        }
        final keyStr = _parseKey();
        if (keyStr == null) break;
        _skipWhitespaceAndComments();
        if (pos < source.length && source[pos] == ':') pos++;
        final val = _parseValue();
        map[keyStr] = val;
      }
      return LLSD.mapVal(map);
    }

    if (ch == '[') {
      pos++; // '['
      final list = <LLSD>[];
      while (pos < source.length) {
        _skipWhitespaceAndComments();
        if (pos < source.length && source[pos] == ']') {
          pos++;
          break;
        }
        final val = _parseValue();
        list.add(val);
      }
      return LLSD.arrayVal(list);
    }

    return LLSD.undefined;
  }

  String? _parseKey() {
    _skipWhitespaceAndComments();
    if (pos >= source.length) return null;
    final ch = source[pos];
    if (ch == "'" || ch == '"') {
      return _parseQuotedString(ch);
    }
    final start = pos;
    while (pos < source.length) {
      final c = source[pos];
      if (c == ':' || c == '}' || source.codeUnitAt(pos) <= 32) break;
      pos++;
    }
    return source.substring(start, pos);
  }

  String _parseQuotedString(String quote) {
    pos++; // consume open quote
    final sb = StringBuffer();
    while (pos < source.length) {
      final ch = source[pos++];
      if (ch == quote) break;
      if (ch == '\\' && pos < source.length) {
        final next = source[pos++];
        if (next == 'n') {
          sb.write('\n');
        } else if (next == 'r') {
          sb.write('\r');
        } else if (next == 't') {
          sb.write('\t');
        } else {
          sb.write(next);
        }
      } else {
        sb.write(ch);
      }
    }
    return sb.toString();
  }

  bool _isDigit(String char) {
    final code = char.codeUnitAt(0);
    return code >= 48 && code <= 57;
  }
}

class _TagToken {
  final String name;
  final Map<String, String> attributes;
  final bool isEnd;
  final bool isSelfClosing;

  _TagToken(this.name, this.attributes, this.isEnd, this.isSelfClosing);
}

class _LLSDXMLParser {
  final String input;
  int pos = 0;
  static const int maxDepth = 256;

  _LLSDXMLParser(this.input);

  LLSD parse() {
    while (pos < input.length) {
      _skipWhitespaceAndComments();
      if (pos >= input.length) break;
      if (input[pos] == '<') {
        final tag = _readTagToken();
        if (tag != null) {
          if (tag.isEnd) continue;
          if (tag.name.toLowerCase() == 'llsd') {
            if (tag.isSelfClosing) return LLSD.undefined;
            return _parseValue(0);
          } else {
            return _parseElement(tag, 0);
          }
        }
      } else {
        pos++;
      }
    }
    return LLSD.undefined;
  }

  LLSD _parseValue(int depth) {
    if (depth > maxDepth) return LLSD.undefined;
    while (pos < input.length) {
      _skipWhitespaceAndComments();
      if (pos >= input.length) break;
      if (input[pos] == '<') {
        final saved = pos;
        final tag = _readTagToken();
        if (tag != null) {
          if (tag.isEnd) {
            if (tag.name.toLowerCase() == 'llsd') return LLSD.undefined;
            return LLSD.undefined;
          }
          return _parseElement(tag, depth);
        } else {
          pos = saved;
          break;
        }
      } else {
        pos++;
      }
    }
    return LLSD.undefined;
  }

  LLSD _parseElement(_TagToken tag, int depth) {
    if (depth > maxDepth) return LLSD.undefined;
    final name = tag.name.toLowerCase();

    if (tag.isSelfClosing) {
      switch (name) {
        case 'undef': return LLSD.undefined;
        case 'boolean': return LLSD.boolVal(false);
        case 'integer': return LLSD.intVal(0);
        case 'real': return LLSD.realVal(0.0);
        case 'string': return LLSD.stringVal('');
        case 'uuid': return LLSD.uuidVal(LLUUID.nullUuid);
        case 'date': return LLSD.dateVal(LLDate.nullDate);
        case 'uri': return LLSD.uriVal(LLURI(''));
        case 'binary': return LLSD.binaryVal(Uint8List(0));
        case 'map': return LLSD.mapVal({});
        case 'array': return LLSD.arrayVal([]);
        default: return LLSD.undefined;
      }
    }

    switch (name) {
      case 'undef':
        _readContentUntilEndTag(name);
        return LLSD.undefined;
      case 'boolean':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        final raw = content.trim().toLowerCase();
        return LLSD.boolVal(raw == 'true' || raw == '1' || raw == 't');
      case 'integer':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        final raw = content.trim();
        if (raw.isEmpty) return LLSD.intVal(0);
        final parsed = int.tryParse(raw);
        return parsed != null ? LLSD.intVal(parsed) : LLSD.undefined;
      case 'real':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        final raw = content.trim().toLowerCase();
        if (raw == 'nan') return LLSD.realVal(double.nan);
        if (raw == 'inf' || raw == '+inf' || raw == 'infinity') {
          return LLSD.realVal(double.infinity);
        }
        if (raw == '-inf' || raw == '-infinity') {
          return LLSD.realVal(double.negativeInfinity);
        }
        return LLSD.realVal(double.tryParse(raw) ?? 0.0);
      case 'string':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        return LLSD.stringVal(LLSDSerialize.xmlUnescape(content));
      case 'uuid':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        final raw = content.trim();
        return LLSD.uuidVal(
            raw.isEmpty ? LLUUID.nullUuid : LLUUID.fromString(raw));
      case 'date':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        return LLSD.dateVal(LLDate.fromISOString(content.trim()));
      case 'uri':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        return LLSD.uriVal(LLURI(LLSDSerialize.xmlUnescape(content.trim())));
      case 'binary':
        final content = _readContentUntilEndTag(name);
        if (content == null) return LLSD.undefined;
        final raw = content
            .replaceAll('\n', '')
            .replaceAll('\r', '')
            .replaceAll(' ', '')
            .replaceAll('\t', '');
        final encoding = tag.attributes['encoding']?.toLowerCase();
        if (encoding == 'base16') {
          try {
            final bytes = Uint8List(raw.length ~/ 2);
            for (var i = 0; i < bytes.length; i++) {
              bytes[i] = int.parse(raw.substring(i * 2, i * 2 + 2), radix: 16);
            }
            return LLSD.binaryVal(bytes);
          } catch (_) {
            return LLSD.binaryVal(Uint8List(0));
          }
        }
        try {
          return LLSD.binaryVal(raw.isEmpty ? Uint8List(0) : base64Decode(raw));
        } catch (_) {
          return LLSD.binaryVal(Uint8List(0));
        }
      case 'map':
        final map = <String, LLSD>{};
        while (pos < input.length) {
          _skipWhitespaceAndComments();
          if (pos >= input.length) break;
          if (input[pos] == '<') {
            final childTag = _readTagToken();
            if (childTag != null) {
              if (childTag.isEnd) {
                if (childTag.name.toLowerCase() == 'map') {
                  return LLSD.mapVal(map);
                }
                continue;
              }
              if (childTag.name.toLowerCase() == 'key') {
                final String keyName;
                if (childTag.isSelfClosing) {
                  keyName = '';
                } else {
                  final rawKey = _readContentUntilEndTag('key');
                  if (rawKey == null) break;
                  keyName = LLSDSerialize.xmlUnescape(rawKey);
                }
                final val = _parseValue(depth + 1);
                map[keyName] = val;
              }
            }
          } else {
            pos++;
          }
        }
        return LLSD.mapVal(map);
      case 'array':
        final array = <LLSD>[];
        while (pos < input.length) {
          _skipWhitespaceAndComments();
          if (pos >= input.length) break;
          if (input[pos] == '<') {
            final childTag = _readTagToken();
            if (childTag != null) {
              if (childTag.isEnd) {
                if (childTag.name.toLowerCase() == 'array') {
                  return LLSD.arrayVal(array);
                }
                continue;
              }
              final childVal = _parseElement(childTag, depth + 1);
              array.add(childVal);
            }
          } else {
            pos++;
          }
        }
        return LLSD.arrayVal(array);
      default:
        return LLSD.undefined;
    }
  }

  void _skipWhitespaceAndComments() {
    while (pos < input.length) {
      final ch = input[pos];
      if (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n') {
        pos++;
        continue;
      }
      if (ch == '<') {
        final rest = input.substring(pos);
        if (rest.startsWith('<!--')) {
          final endIdx = input.indexOf('-->', pos);
          if (endIdx != -1) {
            pos = endIdx + 3;
            continue;
          } else {
            pos = input.length;
            break;
          }
        }
        if (rest.startsWith('<?')) {
          final endIdx = input.indexOf('?>', pos);
          if (endIdx != -1) {
            pos = endIdx + 2;
            continue;
          } else {
            pos = input.length;
            break;
          }
        }
      }
      break;
    }
  }

  _TagToken? _readTagToken() {
    if (pos >= input.length || input[pos] != '<') return null;
    final closeIdx = input.indexOf('>', pos);
    if (closeIdx == -1) return null;
    final tagContent = input.substring(pos + 1, closeIdx).trim();
    pos = closeIdx + 1;

    if (tagContent.startsWith('/')) {
      final name = tagContent.substring(1).trim();
      return _TagToken(name, {}, true, false);
    }

    var isSelfClosing = false;
    var content = tagContent;
    if (content.endsWith('/')) {
      isSelfClosing = true;
      content = content.substring(0, content.length - 1).trim();
    }

    final spaceIdx = content.indexOf(RegExp(r'\s'));
    final tagName = spaceIdx == -1 ? content : content.substring(0, spaceIdx);

    final attrs = <String, String>{};
    if (spaceIdx != -1) {
      final attrStr = content.substring(spaceIdx).trim();
      final attrMatches = RegExp('(\\w+)=["\']([^"\']*)["\']').allMatches(attrStr);
      for (final m in attrMatches) {
        attrs[m.group(1)!] = m.group(2)!;
      }
    }

    return _TagToken(tagName, attrs, false, isSelfClosing);
  }

  String? _readContentUntilEndTag(String tagName) {
    final endTagLower = '</${tagName.toLowerCase()}>';
    final endTagLowerSpace = '</${tagName.toLowerCase()} ';

    final sb = StringBuffer();
    while (pos < input.length) {
      final restLower = input.substring(pos).toLowerCase();
      if (restLower.startsWith(endTagLower) || restLower.startsWith(endTagLowerSpace)) {
        final closeIdx = input.indexOf('>', pos);
        if (closeIdx != -1) {
          pos = closeIdx + 1;
          return sb.toString();
        } else {
          pos = input.length;
          return null;
        }
      }

      if (input.substring(pos).startsWith('<![CDATA[')) {
        pos += 9;
        final cdataEnd = input.indexOf(']]>', pos);
        if (cdataEnd != -1) {
          sb.write(input.substring(pos, cdataEnd));
          pos = cdataEnd + 3;
        } else {
          sb.write(input.substring(pos));
          pos = input.length;
        }
        continue;
      }

      if (input.substring(pos).startsWith('<!--')) {
        final commentEnd = input.indexOf('-->', pos);
        if (commentEnd != -1) {
          pos = commentEnd + 3;
        } else {
          pos = input.length;
        }
        continue;
      }

      sb.write(input[pos]);
      pos++;
    }
    return null;
  }
}
