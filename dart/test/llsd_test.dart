import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:test/test.dart';
import '../lib/unified_llsd.dart';

Directory? _findVectorsDir() {
  final candidates = [
    '../resources/llsd-conformance/vectors',
    'resources/llsd-conformance/vectors',
    '../../resources/llsd-conformance/vectors',
    '../../Linkpoint/legacy/Linkpoint/src/test/resources/llsd-conformance/vectors',
    '../Linkpoint/legacy/Linkpoint/src/test/resources/llsd-conformance/vectors',
    '/app/Linkpoint/legacy/Linkpoint/src/test/resources/llsd-conformance/vectors',
  ];
  for (final path in candidates) {
    final dir = Directory(path);
    if (dir.existsSync()) return dir;
  }
  try {
    final scriptDir = File(Platform.script.toFilePath()).parent;
    final relativeToScript = [
      Directory('${scriptDir.path}/../resources/llsd-conformance/vectors'),
      Directory('${scriptDir.parent.path}/resources/llsd-conformance/vectors'),
      Directory('${scriptDir.parent.parent.path}/resources/llsd-conformance/vectors'),
    ];
    for (final dir in relativeToScript) {
      if (dir.existsSync()) return dir;
    }
  } catch (_) {}
  return null;
}

void main() {
  group('Unified-LLSD Core Library Unit Tests', () {
    test('64-bit integer handling', () {
      const bigInt = 9223372036854775807;
      final sd = LLSD.intVal(bigInt);
      expect(sd.asInt(), equals(bigInt));
    });

    test('Binary date LE endianness', () {
      final sd = LLSD.dateVal(LLDate(123456789.0));
      final bin = LLSDSerialize.toBinary(sd);
      final back = LLSDSerialize.fromBinary(bin);
      expect(back.asDate().secondsSinceEpoch, closeTo(123456789.0, 0.001));
    });

    test('Notation roundtrip integer', () {
      final sd = LLSD.intVal(42);
      final notation = LLSDSerialize.toNotation(sd);
      expect(notation, equals('i42'));
      final back = LLSDSerialize.fromNotation(notation);
      expect(back.asInt(), equals(42));
    });

    test('Binary Short String S tag parsing', () {
      // Tag 'S' (83) + 1-byte length 5 + "hello"
      final bytes = Uint8List.fromList([83, 5, ...utf8.encode('hello')]);
      final parsed = LLSDSerialize.fromBinary(bytes);
      expect(parsed.asString(), equals('hello'));
    });

    test('XML empty tag variants', () {
      const xml =
          '<llsd><map><key>u</key><undef/><key>s</key><string/><key>uuid</key><uuid/><key>m</key><map/><key>a</key><array/></map></llsd>';
      final parsed = LLSDSerialize.fromXML(xml);

      expect(parsed['u'].isUndefined, isTrue);
      expect(parsed['s'].asString(), equals(''));
      expect(parsed['uuid'].asUUID().isNull, isTrue);
      expect(parsed['m'].length, equals(0));
      expect(parsed['a'].length, equals(0));
    });

    test('Auto-detect parse method', () {
      final sd = LLSD.mapVal({'test': LLSD.intVal(123)});

      final xml = LLSDSerialize.toXML(sd, withDeclaration: true);
      final parsedXml = LLSDSerialize.parseString(xml);
      expect(parsedXml['test'].asInt(), equals(123));

      final bin = LLSDSerialize.toBinary(sd);
      final parsedBin = LLSDSerialize.parse(bin);
      expect(parsedBin['test'].asInt(), equals(123));

      final notation =
          '${LLSDSerialize.notationHeader}${LLSDSerialize.toNotation(sd)}';
      final parsedNotation = LLSDSerialize.parseString(notation);
      expect(parsedNotation['test'].asInt(), equals(123));
    });
  });

  test('Binary roundtrip all types', () {
    final uuid = LLUUID.fromString('d7be0172-11c5-4927-a0d4-123456789abc');
    final date = LLDate(1700000000);
    final uri = LLURI('http://example.com/api');
    final blob = Uint8List.fromList([1, 2, 3, 255, 0, 128]);

    final innerMap = {
      'uuid_key': LLSD.uuidVal(uuid),
      'uri_key': LLSD.uriVal(uri),
      'blob_key': LLSD.binaryVal(blob),
      'str_key': LLSD.stringVal('Hello World')
    };

    final arr = [
      LLSD.undefined,
      LLSD.boolVal(true),
      LLSD.boolVal(false),
      LLSD.intVal(100),
      LLSD.realVal(3.14159),
      LLSD.mapVal(innerMap)
    ];

    final rootMap = {
      'array_val': LLSD.arrayVal(arr),
      'date_val': LLSD.dateVal(date),
      'name': LLSD.stringVal('Grid Capability')
    };

    final root = LLSD.mapVal(rootMap);
    final bin = LLSDSerialize.toBinary(root);
    final back = LLSDSerialize.fromBinary(bin);

    expect(back['name'].asString(), equals('Grid Capability'));
    expect(back['date_val'].asDate().secondsSinceEpoch, closeTo(1700000000.0, 0.001));

    final backArr = back['array_val'];
    expect(backArr[0].isUndefined, isTrue);
    expect(backArr[1].asBoolean(), isTrue);
    expect(backArr[2].asBoolean(), isFalse);
    expect(backArr[3].asInt(), equals(100));
    expect(backArr[4].asReal(), closeTo(3.14159, 0.0001));

    final backInnerMap = backArr[5];
    expect(backInnerMap['uuid_key'].asUUID().toString(), equals('d7be0172-11c5-4927-a0d4-123456789abc'));
    expect(backInnerMap['uri_key'].asURI().asString(), equals('http://example.com/api'));
    expect(backInnerMap['blob_key'].asBinary(), equals(blob));
    expect(backInnerMap['str_key'].asString(), equals('Hello World'));
  });

  test('Notation roundtrip all types', () {
    final uuid = LLUUID.fromString('d7be0172-11c5-4927-a0d4-123456789abc');
    final date = LLDate.fromISOString('2023-05-01T12:00:00.000Z');
    final uri = LLURI('http://secondlife.com');
    final blob = Uint8List.fromList([10, 20, 30]);

    final map = {
      'u': LLSD.uuidVal(uuid),
      'd': LLSD.dateVal(date),
      'l': LLSD.uriVal(uri),
      'b': LLSD.binaryVal(blob),
      's': LLSD.stringVal('test string'),
      'arr': LLSD.arrayVal([LLSD.intVal(1), LLSD.stringVal('item2')])
    };

    final root = LLSD.mapVal(map);
    final notation = LLSDSerialize.toNotation(root);
    final back = LLSDSerialize.fromNotation(notation);

    expect(back['u'].asUUID().toString(), equals('d7be0172-11c5-4927-a0d4-123456789abc'));
    expect(back['l'].asURI().asString(), equals('http://secondlife.com'));
    expect(back['b'].asBinary(), equals(blob));
    expect(back['s'].asString(), equals('test string'));
    expect(back['arr'][0].asInt(), equals(1));
    expect(back['arr'][1].asString(), equals('item2'));
  });

  test('XML roundtrip all types', () {
    final uuid = LLUUID.fromString('d7be0172-11c5-4927-a0d4-123456789abc');
    final date = LLDate.fromISOString('2023-05-01T12:00:00.000Z');
    final uri = LLURI('http://secondlife.com');
    final blob = Uint8List.fromList([10, 20, 30]);

    final map = {
      'u': LLSD.uuidVal(uuid),
      'd': LLSD.dateVal(date),
      'l': LLSD.uriVal(uri),
      'b': LLSD.binaryVal(blob),
      's': LLSD.stringVal('xml string & <tag>'),
      'i': LLSD.intVal(12345),
      'r': LLSD.realVal(2.718),
      'bool': LLSD.boolVal(true),
      'undef': LLSD.undefined
    };

    final root = LLSD.mapVal(map);
    final xml = LLSDSerialize.toXML(root, withDeclaration: true);
    final back = LLSDSerialize.fromXML(xml);

    expect(back['u'].asUUID().toString(), equals('d7be0172-11c5-4927-a0d4-123456789abc'));
    expect(back['l'].asURI().asString(), equals('http://secondlife.com'));
    expect(back['b'].asBinary(), equals(blob));
    expect(back['s'].asString(), equals('xml string & <tag>'));
    expect(back['i'].asInt(), equals(12345));
    expect(back['r'].asReal(), closeTo(2.718, 0.001));
    expect(back['bool'].asBoolean(), isTrue);
    expect(back['undef'].isUndefined, isTrue);
  });

  test('XML scalar and special values', () {
    final undefVal = LLSDSerialize.fromXML('<llsd><undef/></llsd>');
    expect(undefVal.isUndefined, isTrue);

    final emptyStr1 = LLSDSerialize.fromXML('<llsd><string/></llsd>');
    expect(emptyStr1.asString(), equals(''));

    final emptyStr2 = LLSDSerialize.fromXML('<llsd><string></string></llsd>');
    expect(emptyStr2.asString(), equals(''));

    final escXml = '<llsd><string>a &amp; b &lt; c &gt; &quot; d &apos; e &#39; f</string></llsd>';
    final parsedEsc = LLSDSerialize.fromXML(escXml);
    expect(parsedEsc.asString(), equals("a & b < c > \" d ' e ' f"));

    final serializedEsc = LLSDSerialize.toXML(parsedEsc);
    expect(serializedEsc, contains('a &amp; b &lt; c &gt; &quot; d &apos; e &apos; f'));

    const uuidStr = 'd7be4a36-22a7-47b1-9f22-921c17242e20';
    final parsedUuid = LLSDSerialize.fromXML('<llsd><uuid>$uuidStr</uuid></llsd>');
    expect(parsedUuid.asUUID().toString(), equals(uuidStr));

    const dateStr = '2023-05-15T12:00:00.000Z';
    final parsedDate = LLSDSerialize.fromXML('<llsd><date>$dateStr</date></llsd>');
    expect(parsedDate.asDate().toISOString(), equals(dateStr));

    final parsedBin = LLSDSerialize.fromXML('<llsd><binary encoding="base64">SGVsbG8gV29ybGQ=</binary></llsd>');
    expect(String.fromCharCodes(parsedBin.asBinary()), equals('Hello World'));
  });

  test('XML nested containers roundtrip', () {
    final sd = LLSD.mapVal({
      'int': LLSD.intVal(100),
      'bool': LLSD.boolVal(true),
      'str': LLSD.stringVal('<test>'),
      'arr': LLSD.arrayVal([LLSD.intVal(1), LLSD.stringVal('two'), LLSD.boolVal(false)])
    });

    final xml = LLSDSerialize.toXML(sd, withDeclaration: true);
    expect(xml, startsWith(LLSDSerialize.xmlHeader));
    expect(xml, contains('<key>int</key><integer>100</integer>'));
    expect(xml, contains('<key>str</key><string>&lt;test&gt;</string>'));

    final back = LLSDSerialize.fromXML(xml);
    expect(back['int'].asInt(), equals(100));
    expect(back['bool'].asBoolean(), isTrue);
    expect(back['str'].asString(), equals('<test>'));
    expect(back['arr'][0].asInt(), equals(1));
    expect(back['arr'][1].asString(), equals('two'));
    expect(back['arr'][2].asBoolean(), isFalse);
  });

  test('Notation roundtrip nested containers', () {
    final nestedMap = LLSD.mapVal({
      'a': LLSD.intVal(100),
      'b': LLSD.stringVal('hello world'),
      'c': LLSD.arrayVal([LLSD.intVal(1), LLSD.intVal(2), LLSD.boolVal(true)]),
    });
    final outerMap = LLSD.mapVal({
      'inner': nestedMap,
      'flag': LLSD.boolVal(false),
      'list': LLSD.arrayVal([
        LLSD.stringVal('item1'),
        LLSD.mapVal({'key': LLSD.stringVal('value')})
      ]),
    });

    final notation = LLSDSerialize.toNotation(outerMap);
    final parsed = LLSDSerialize.fromNotation(notation);

    expect(parsed['inner']['a'].asInt(), equals(100));
    expect(parsed['inner']['b'].asString(), equals('hello world'));
    expect(parsed['inner']['c'][0].asInt(), equals(1));
    expect(parsed['inner']['c'][2].asBoolean(), isTrue);
    expect(parsed['flag'].asBoolean(), isFalse);
    expect(parsed['list'][0].asString(), equals('item1'));
    expect(parsed['list'][1]['key'].asString(), equals('value'));
  });

  test('Notation roundtrip reals and escapes', () {
    final posReal = LLSD.realVal(3.14159);
    final posParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(posReal));
    expect(posParsed.asReal(), closeTo(3.14159, 0.00001));

    final nanVal = LLSD.realVal(double.nan);
    final nanParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(nanVal));
    expect(nanParsed.asReal().isNaN, isTrue);

    final infVal = LLSD.realVal(double.infinity);
    final infParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(infVal));
    expect(infParsed.asReal().isInfinite && infParsed.asReal() > 0, isTrue);

    final escapedStr = LLSD.stringVal("Line1\nLine2\t'escaped\\quote'");
    final strNotation = LLSDSerialize.toNotation(escapedStr);
    final strParsed = LLSDSerialize.fromNotation(strNotation);
    expect(strParsed.asString(), equals("Line1\nLine2\t'escaped\\quote'"));
  });

  test('Notation typed scalars', () {
    final uuidVal = LLUUID.fromString('d7b9a528-1b2c-4e3f-a5a6-7b8c9d0e1f2a');
    final uuidSD = LLSD.uuidVal(uuidVal);
    final uuidParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(uuidSD));
    expect(uuidParsed.asUUID(), equals(uuidVal));

    final dateVal = LLDate(1672531199.0);
    final dateSD = LLSD.dateVal(dateVal);
    final dateParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(dateSD));
    expect(dateParsed.asDate().secondsSinceEpoch, closeTo(1672531199.0, 0.001));

    final uriVal = LLURI('https://secondlife.com/api/test');
    final uriSD = LLSD.uriVal(uriVal);
    final uriParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(uriSD));
    expect(uriParsed.asURI().asString(), equals('https://secondlife.com/api/test'));

    final binVal = Uint8List.fromList([0x01, 0x02, 0x03, 0xFF, 0x00, 0xAB]);
    final binSD = LLSD.binaryVal(binVal);
    final binParsed = LLSDSerialize.fromNotation(LLSDSerialize.toNotation(binSD));
    expect(binParsed.asBinary(), equals(binVal));

    final undefParsed = LLSDSerialize.fromNotation('!');
    expect(undefParsed.isUndefined, isTrue);
  });

  group('XML deserialization', () {
    test('XML integer tag parsing', () {
      final pos = LLSDSerialize.fromXML('<llsd><integer>12345</integer></llsd>');
      expect(pos.asInt(), equals(12345));

      final neg = LLSDSerialize.fromXML('<integer>-42</integer>');
      expect(neg.asInt(), equals(-42));

      final zero = LLSDSerialize.fromXML('<integer>0</integer>');
      expect(zero.asInt(), equals(0));
    });

    test('XML string tag parsing', () {
      final str = LLSDSerialize.fromXML('<llsd><string>hello world</string></llsd>');
      expect(str.asString(), equals('hello world'));

      final emptyStr = LLSDSerialize.fromXML('<string></string>');
      expect(emptyStr.asString(), equals(''));
    });

    test('XML boolean tag parsing', () {
      final t1 = LLSDSerialize.fromXML('<llsd><boolean>true</boolean></llsd>');
      expect(t1.asBoolean(), isTrue);

      final t2 = LLSDSerialize.fromXML('<boolean>1</boolean>');
      expect(t2.asBoolean(), isTrue);

      final f1 = LLSDSerialize.fromXML('<llsd><boolean>false</boolean></llsd>');
      expect(f1.asBoolean(), isFalse);

      final f2 = LLSDSerialize.fromXML('<boolean>0</boolean>');
      expect(f2.asBoolean(), isFalse);
    });

    test('XML malformed tag handling preserves undefined semantics', () {
      expect(LLSDSerialize.fromXML(''), equals(LLSD.undefined));
      expect(LLSDSerialize.fromXML('<integer>abc</integer>'), equals(LLSD.undefined));
      expect(LLSDSerialize.fromXML('<integer>123'), equals(LLSD.undefined));
      expect(LLSDSerialize.fromXML('<string>unclosed'), equals(LLSD.undefined));
      expect(LLSDSerialize.fromXML('<boolean>unclosed'), equals(LLSD.undefined));
    });
  });

  group(
      'Canonical 31 LLSD Test Vectors Conformance Suite (XML, Binary, Notation)',
      () {
    final vectorsDir = _findVectorsDir();

    test('Test vector directory exists and contains exactly 31 vectors', () {
      expect(vectorsDir, isNotNull,
          reason: 'Vectors directory must be located');
      final subdirs = vectorsDir!
          .listSync()
          .whereType<Directory>()
          .where(
              (d) => !d.path.split(Platform.pathSeparator).last.startsWith('.'))
          .toList();
      expect(subdirs.length, equals(31),
          reason: 'Expected 31 canonical test vectors');
    });

    if (vectorsDir != null) {
      final subdirs = vectorsDir
          .listSync()
          .whereType<Directory>()
          .where(
              (d) => !d.path.split(Platform.pathSeparator).last.startsWith('.'))
          .toList()
        ..sort((a, b) => a.path.compareTo(b.path));

      for (final fixtureDir in subdirs) {
        final fixtureName = fixtureDir.path.split(Platform.pathSeparator).last;

        test('Vector [$fixtureName] - XML, Binary & Notation conformance', () {
          final xmlFile = File('${fixtureDir.path}/value.xml');
          final binFile = File('${fixtureDir.path}/value.bin');

          expect(xmlFile.existsSync(), isTrue,
              reason: 'value.xml must exist for $fixtureName');
          expect(binFile.existsSync(), isTrue,
              reason: 'value.bin must exist for $fixtureName');

          final xmlString = xmlFile.readAsStringSync();
          final binBytes = binFile.readAsBytesSync();

          final fromXml = LLSDSerialize.fromXML(xmlString);
          final fromBin = LLSDSerialize.fromBinary(binBytes);

          expect(fromXml, equals(fromBin),
              reason: 'XML <-> BIN tree mismatch for $fixtureName');

          // Round-trip checks
          final reXml = LLSDSerialize.toXML(fromXml);
          final reBin = LLSDSerialize.toBinary(fromXml);
          final notationStr = LLSDSerialize.toNotation(fromXml);

          final reFromXml = LLSDSerialize.fromXML(reXml);
          final reFromBin = LLSDSerialize.fromBinary(reBin);
          final reFromNotation = LLSDSerialize.fromNotation(notationStr);

          expect(reFromXml, equals(fromXml),
              reason: 'XML round-trip mismatch for $fixtureName');
          expect(reFromBin, equals(fromXml),
              reason: 'BIN round-trip mismatch for $fixtureName');
          expect(reFromNotation, equals(fromXml),
              reason: 'Notation round-trip mismatch for $fixtureName');
        });
      }
    }
  });
}
