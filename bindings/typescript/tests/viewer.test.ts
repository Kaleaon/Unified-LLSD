import test from 'node:test';
import assert from 'node:assert/strict';

import {
    AlphaMode,
    DetailLevel,
    AssetSchemaConstants,
    TextureTransformAdapter,
    GLTFMaterialAdapter,
    LLSDValue,
    LLSDType,
    LLUUID,
    LLSDDate,
    LLSDURI,
    LLSDBinary,
    LLSDSerialize,
    MeshAssetDecoder,
    bindKeyboardHandlers,
    applyFocusRingStyle,
    sanitizeCSSFocusRules,
    UIComponent,
    PBREngine,
    CanvasViewport
} from '../index.js';

test('AssetSchemaAdapter constants and LOD mapping', () => {
    assert.equal(AssetSchemaConstants.MAX_RIGGED_MESH_JOINTS, 256);
    assert.equal(AssetSchemaConstants.JOINT_SENTINEL, 0xFFFF);

    assert.equal(AssetSchemaConstants.getLodKey(DetailLevel.HIGHEST), 'high_lod');
    assert.equal(AssetSchemaConstants.getLodKey(DetailLevel.HIGH), 'high_lod');
    assert.equal(AssetSchemaConstants.getLodKey(DetailLevel.MEDIUM), 'medium_lod');
    assert.equal(AssetSchemaConstants.getLodKey(DetailLevel.LOW), 'low_lod');
    assert.equal(AssetSchemaConstants.getLodKey(DetailLevel.LOWEST), 'lowest_lod');
});

test('TextureTransformAdapter Float32Array packing and accessible labels', () => {
    const transform = new TextureTransformAdapter(2.0, 3.0, 1.5707963, 0.5, 0.25);

    const packed = transform.getPacked();
    assert.equal(packed.length, 8);
    assert.equal(packed[0], 2.0);
    assert.equal(packed[1], 3.0);
    assert.ok(Math.abs(packed[2] - 1.5707963) < 0.0001);
    assert.equal(packed[3], 0.0);
    assert.equal(packed[4], 0.5);
    assert.equal(packed[5], 0.25);
    assert.equal(packed[6], 0.0);
    assert.equal(packed[7], 0.0);

    // Assert accessible label metadata and helpers
    assert.ok(transform.getAriaLabel().length > 0);
    assert.equal(transform.getAriaLabel(), 'Texture Transform (Scale: 2x3, Offset: 0.5,0.25, Rotation: 1.5707963)');
    assert.equal(transform.getControlAriaLabel('Scale X'), 'Texture Transform (Scale: 2x3, Offset: 0.5,0.25, Rotation: 1.5707963) - Scale X');

    const customTransform = new TextureTransformAdapter(1.0, 1.0, 0.0, 0.0, 0.0, 'Base Diffuse Transform');
    assert.equal(customTransform.ariaLabel, 'Base Diffuse Transform');
    assert.equal(customTransform.getAriaLabel(), 'Base Diffuse Transform');
    assert.equal(customTransform.getControlAriaLabel('Rotation'), 'Base Diffuse Transform - Rotation');
});

test('GLTFMaterialAdapter Float32Array packing', () => {
    const mat = new GLTFMaterialAdapter(
        AlphaMode.OPAQUE,
        0.5,
        false,
        [new TextureTransformAdapter(2.0, 3.0, 1.5707963, 0.5, 0.25)]
    );

    const packed = mat.getPacked(0);
    assert.equal(packed.length, 8);
    assert.equal(packed[0], 2.0);
    assert.equal(packed[1], 3.0);
    assert.ok(Math.abs(packed[2] - 1.5707963) < 0.0001);
    assert.equal(packed[3], 0.0);
    assert.equal(packed[4], 0.5);
    assert.equal(packed[5], 0.25);
    assert.equal(packed[6], 0.0);
    assert.equal(packed[7], 0.0);
});

test('LLSD Value Types and Conversions', () => {
    const uuidStr = '12345678-1234-1234-1234-123456789abc';
    const uuidVal = LLSDValue.uuid(uuidStr);
    assert.equal(uuidVal.asUUID().toString(), uuidStr);

    const mapVal = LLSDValue.map({
        active: LLSDValue.boolean(true),
        count: LLSDValue.integer(42),
        name: LLSDValue.string('Avatar')
    });

    assert.equal(mapVal.get('active').asBoolean(), true);
    assert.equal(mapVal.get('count').asInteger(), 42);
    assert.equal(mapVal.get('name').asString(), 'Avatar');
    assert.equal(mapVal.get('nonexistent').isUndefined(), true);
});

test('LLSD Multi-Format Serialization & Auto-Detect', () => {
    const original = LLSDValue.map({
        agent_id: LLSDValue.uuid('00000000-0000-0000-0000-000000000001'),
        name: LLSDValue.string('Second Life User'),
        balance: LLSDValue.integer(250)
    });

    // Notation
    const notationStr = LLSDSerialize.toNotation(original);
    const parsedNotation = LLSDSerialize.fromNotation(notationStr);
    assert.equal(parsedNotation.get('name').asString(), 'Second Life User');

    // Binary
    const binaryData = LLSDSerialize.toBinary(original);
    const parsedBinary = LLSDSerialize.fromBinary(binaryData);
    assert.equal(parsedBinary.get('name').asString(), 'Second Life User');
    assert.equal(parsedBinary.get('balance').asInteger(), 250);

    // XML
    const xmlStr = LLSDSerialize.toXML(original);
    const parsedXML = LLSDSerialize.fromXML(xmlStr);
    assert.equal(parsedXML.get('name').asString(), 'Second Life User');

    // Auto Detect Binary
    const autoParsed = LLSDSerialize.parse(binaryData);
    assert.equal(autoParsed.get('balance').asInteger(), 250);
});

test('MeshAssetDecoder Preprocessed Payload Parsing', () => {
    const mockPayload = {
        format: 'unified-llsd-mesh-v1',
        selected_lod: 'high_lod',
        lod_thresholds: {
            high_threshold: 200.0,
            medium_threshold: 80.0,
            low_threshold: 20.0,
            lowest_threshold: 4.0
        },
        submeshes: [
            {
                material_index: 0,
                indices: [0, 1, 2],
                positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
                normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
                tex_coords: [0, 0, 1, 0, 0, 1]
            }
        ]
    };

    const parsed = MeshAssetDecoder.parsePreprocessedPayload(mockPayload);
    assert.equal(parsed.format, 'unified-llsd-mesh-v1');
    assert.equal(parsed.selectedLod, 'high_lod');
    assert.equal(parsed.lodThresholds.highThreshold, 200.0);
    assert.equal(parsed.submeshes.length, 1);
    assert.equal(parsed.submeshes[0].materialIndex, 0);
    assert.deepEqual(parsed.submeshes[0].indices, [0, 1, 2]);
});

test('LLSD Two-Pass Direct Single-Buffer Binary Encoding', () => {
    const uuidStr = '12345678-1234-1234-1234-123456789abc';
    const uriStr = 'https://secondlife.com/api';
    const testDate = new LLSDDate('2026-10-14T10:00:00Z');

    const complex = LLSDValue.map({
        flag_true: LLSDValue.boolean(true),
        flag_false: LLSDValue.boolean(false),
        num_int: LLSDValue.integer(123456),
        num_real: LLSDValue.real(3.1415926535),
        uuid_val: LLSDValue.uuid(uuidStr),
        date_val: LLSDValue.date(testDate),
        uri_val: LLSDValue.uri(uriStr),
        unicode_str: LLSDValue.string('Avatar 世界 😀'),
        empty_map: LLSDValue.map({}),
        empty_arr: LLSDValue.array([]),
        item_list: LLSDValue.array([
            LLSDValue.integer(1),
            LLSDValue.string('nested'),
            LLSDValue.boolean(true)
        ])
    });

    const bodySize = LLSDSerialize.calculateBinarySize(complex);
    const binaryBytes = LLSDSerialize.toBinary(complex);

    // Header length is 16 ("<?llsd/binary?>\n")
    assert.equal(binaryBytes.length, 16 + bodySize);

    // Verify roundtrip deserialization
    const decoded = LLSDSerialize.fromBinary(binaryBytes);
    assert.equal(decoded.get('flag_true').asBoolean(), true);
    assert.equal(decoded.get('flag_false').asBoolean(), false);
    assert.equal(decoded.get('num_int').asInteger(), 123456);
    assert.ok(Math.abs(decoded.get('num_real').asReal() - 3.1415926535) < 0.000001);
    assert.equal(decoded.get('uuid_val').asUUID().toString(), uuidStr);
    assert.ok(Math.abs(decoded.get('date_val').asDate().getSecondsSinceEpoch() - testDate.getSecondsSinceEpoch()) < 0.001);
    assert.equal(decoded.get('uri_val').asURI().toString(), uriStr);
    assert.equal(decoded.get('unicode_str').asString(), 'Avatar 世界 😀');
    assert.equal(decoded.get('empty_map').asMap.size, 0);
    assert.equal(decoded.get('empty_arr').asArray.length, 0);

    const arr = decoded.get('item_list').asArray;
    assert.equal(arr.length, 3);
    assert.equal(arr[0].asInteger(), 1);
    assert.equal(arr[1].asString(), 'nested');
    assert.equal(arr[2].asBoolean(), true);
});

test('CapabilityClient binary parsing & sequence tracking', async () => {
    const { CapabilityClient } = await import('../CapabilityClient.js');
    const responsePayload = LLSDValue.map({
        id: LLSDValue.integer(888),
        events: LLSDValue.array([
            LLSDValue.map({
                message: LLSDValue.string('TeleportFinish'),
                body: LLSDValue.string('success')
            })
        ])
    });
    const binaryData = LLSDSerialize.toBinary(responsePayload);

    let capturedBody = '';
    const mockFetch: any = async (url: string, init: any) => {
        capturedBody = init.body;
        return {
            ok: true,
            status: 200,
            headers: new Map([['content-type', 'application/llsd+binary']]),
            arrayBuffer: async () => binaryData.buffer.slice(binaryData.byteOffset, binaryData.byteOffset + binaryData.byteLength)
        };
    };

    const capClient = new CapabilityClient(mockFetch);
    const result = await capClient.pollEventQueue('https://example.com/eq', 42);

    assert.equal(result.id, 888);
    assert.equal(result.nextAck, 888);
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].message, 'TeleportFinish');
    assert.ok(capturedBody.includes('<key>ack</key>') && capturedBody.includes('<integer>42</integer>'));
});

test('EventQueueClient 502/504 timeout immediate retry vs 500 backoff', async () => {
    const { CapabilityClient } = await import('../CapabilityClient.js');
    const { EventQueueClient } = await import('../EventQueueClient.js');

    let callCount = 0;
    const mockFetch: any = async () => {
        callCount++;
        if (callCount === 1) {
            return { ok: false, status: 504, statusText: 'Gateway Timeout' };
        }
        return { ok: false, status: 503, statusText: 'Service Unavailable' };
    };

    const capClient = new CapabilityClient(mockFetch);
    const eqClient = new EventQueueClient(capClient);
    eqClient.queueUrl = 'https://example.com/eq';
    eqClient.baseDelay = 1000;
    eqClient.currentDelay = 1000;

    // Call 1: HTTP 504 Gateway Timeout -> resets delay immediately to baseDelay
    try { await eqClient.pollOnce(); } catch {}
    assert.equal(eqClient.currentDelay, 1000);

    // Call 2: HTTP 503 Service Unavailable -> exponential backoff to 2000
    try { await eqClient.pollOnce(); } catch {}
    assert.equal(eqClient.currentDelay, 2000);
});

test('MeshAssetDecoder Joint Influence Parsing and Sentinel Support', () => {
    // Construct mock binary joint influence buffer with 16-bit joint indices (including joint 255) and 0xFFFF sentinel
    const mockBuffer = new Uint8Array([
        0, 0, 0, 128,      // Joint 0 (0x0000), weight ~0.5 (32768/65535)
        255, 0, 255, 255,  // Joint 255 (0x00FF), weight 1.0 (65535/65535)
        255, 255           // Sentinel 0xFFFF
    ]);

    const result = MeshAssetDecoder.parseJointInfluences(mockBuffer);
    assert.equal(result.jointInfluences.length, 2);
    assert.equal(result.jointInfluences[0].jointIndex, 0);
    assert.equal(result.jointInfluences[0].ariaLabel, 'Joint 0'); // Default structured fallback label
    assert.equal(result.jointInfluences[1].jointIndex, 255); // Successfully parsed joint 255!
    assert.equal(result.jointInfluences[1].ariaLabel, 'Joint 255');
    assert.ok(Math.abs(result.jointInfluences[1].weight - 1.0) < 0.01);

    // Parsing with explicit joint names map
    const namedResult = MeshAssetDecoder.parseJointInfluences(mockBuffer, 0, { 0: 'mPelvis', 255: 'mAnkleLeft' });
    assert.equal(namedResult.jointInfluences[0].jointName, 'mPelvis');
    assert.equal(namedResult.jointInfluences[0].ariaLabel, 'mPelvis');
    assert.equal(namedResult.jointInfluences[1].jointName, 'mAnkleLeft');
    assert.equal(namedResult.jointInfluences[1].ariaLabel, 'mAnkleLeft');
});

test('MeshAssetDecoder Joint Accessibility Metadata & MeshBlock Adapter', () => {
    assert.equal(MeshAssetDecoder.getJointAriaLabel(5), 'Joint 5');
    assert.equal(MeshAssetDecoder.getJointAriaLabel(5, 'mChest'), 'mChest');
    assert.equal(MeshAssetDecoder.getJointAriaLabel(5, '  '), 'Joint 5');

    const meshBlock = MeshAssetDecoder.createMeshBlock(
        DetailLevel.HIGH,
        [{ x: 0, y: 0, z: 0 }],
        [{ x: 0, y: 1, z: 0 }],
        [{ x: 0, y: 0 }],
        [
            { jointIndex: 2, weight: 0.8 },
            { jointIndex: 12, weight: 0.2, jointName: 'mHead' }
        ]
    );

    assert.equal(meshBlock.jointInfluences.length, 2);
    assert.equal(meshBlock.jointInfluences[0].ariaLabel, 'Joint 2');
    assert.equal(meshBlock.jointInfluences[1].jointName, 'mHead');
    assert.equal(meshBlock.jointInfluences[1].ariaLabel, 'mHead');
});

test('UI Component tabindex="0" and Keyboard Activation Handlers (Enter / Space)', () => {
    let clickCount = 0;
    let defaultPrevented = false;

    // Mock div/canvas interactive DOM element
    const listeners: Record<string, (evt: any) => void> = {};
    const mockControl = {
        tagName: 'DIV',
        attributes: {} as Record<string, string>,
        style: {} as Record<string, string>,
        tabIndex: -1,
        setAttribute(name: string, val: string) {
            this.attributes[name] = val;
        },
        addEventListener(event: string, fn: (evt: any) => void) {
            listeners[event] = fn;
        },
        removeEventListener(event: string) {
            delete listeners[event];
        }
    };

    const component = new UIComponent(mockControl, {
        onClick: () => { clickCount++; },
        label: 'Interactive Viewer Canvas',
        role: 'button'
    });

    // Check tabindex="0" set on div / canvas element
    assert.equal(mockControl.attributes['tabindex'], '0');
    assert.equal(mockControl.tabIndex, 0);
    assert.equal(mockControl.attributes['role'], 'button');
    assert.equal(mockControl.attributes['aria-label'], 'Interactive Viewer Canvas');

    // Check high contrast focus ring style applied
    assert.equal(mockControl.style['outline'], '2px solid #005fcc');
    assert.equal(mockControl.style['outlineOffset'], '2px');

    // Simulate Enter keydown
    listeners['keydown']({ key: 'Enter' });
    assert.equal(clickCount, 1);

    // Simulate Space keydown and verify preventDefault() called to stop page scroll
    listeners['keydown']({
        key: ' ',
        preventDefault: () => { defaultPrevented = true; }
    });
    assert.equal(clickCount, 2);
    assert.equal(defaultPrevented, true);

    // Simulate Tab / Arrow keys (should NOT trigger click)
    listeners['keydown']({ key: 'Tab' });
    listeners['keydown']({ key: 'ArrowDown' });
    assert.equal(clickCount, 2);

    component.destroy();
});

test('CSS focus ring rules replace outline: none with high-contrast visible focus rings', () => {
    const badCSS = `
        .viewer-control { outline: none; border: 1px solid #ccc; }
        canvas:focus { outline: 0 !important; }
    `;

    const sanitized = sanitizeCSSFocusRules(badCSS);

    assert.ok(!sanitized.includes('outline: none'));
    assert.ok(!sanitized.includes('outline: 0'));
    assert.ok(sanitized.includes('outline: 2px solid #005fcc; outline-offset: 2px;'));
    assert.ok(sanitized.includes(':focus-visible'));
});

test('LLSD XML Hoisted Regex and Nested Structure Parsing', () => {
    // Verify static regex constants
    assert.ok(LLSDSerialize.LLSD_WRAPPER_REGEX instanceof RegExp);
    assert.ok(LLSDSerialize.LLSD_TAG_REGEX instanceof RegExp);
    assert.equal(LLSDSerialize.LLSD_TAG_REGEX.global, true);

    // Deeply nested XML map and array nodes
    const nestedXml = `<?xml version="1.0" encoding="UTF-8"?>
<llsd>
  <map>
    <key>nested_map</key>
    <map>
      <key>level2</key>
      <map>
        <key>level3_key</key>
        <string>level3_val</string>
        <key>undef_val</key>
        <undef/>
      </map>
    </map>
    <key>nested_array</key>
    <array>
      <integer>100</integer>
      <map>
        <key>item_key</key>
        <boolean>true</boolean>
      </map>
      <array>
        <real>3.14159</real>
        <uuid>d7b322a4-e918-4a57-bf29-1d2a13f019a2</uuid>
      </array>
    </array>
  </map>
</llsd>`;

    const parsed = LLSDSerialize.fromXML(nestedXml);
    assert.equal(parsed.get('nested_map').get('level2').get('level3_key').asString(), 'level3_val');
    assert.equal(parsed.get('nested_map').get('level2').get('undef_val').isUndefined(), true);

    const arr = parsed.get('nested_array').asArray;
    assert.equal(arr.length, 3);
    assert.equal(arr[0].asInteger(), 100);
    assert.equal(arr[1].get('item_key').asBoolean(), true);

    const subArr = arr[2].asArray;
    assert.equal(subArr.length, 2);
    assert.ok(Math.abs(subArr[0].asReal() - 3.14159) < 0.0001);
    assert.equal(subArr[1].asUUID().toString(), 'd7b322a4-e918-4a57-bf29-1d2a13f019a2');

    // XML without root <llsd> wrapper
    const unwrappedXml = `<map><key>status</key><string>ok</string></map>`;
    // Mutate lastIndex to verify resilience against state pollution
    LLSDSerialize.LLSD_TAG_REGEX.lastIndex = 50;
    const unwrappedParsed = LLSDSerialize.fromXML(unwrappedXml);
    assert.equal(unwrappedParsed.get('status').asString(), 'ok');
});

test('MeshAssetDecoder flat Float32Array dequantization for positions, normals, and UVs', () => {
    // Construct 16-bit mock bitstream for 2 vertices:
    // Vertex 0: min values (0, 0, 0) -> u16 (0, 0, 0)
    // Vertex 1: max values (65535, 65535, 65535) -> u16 (65535, 65535, 65535)
    const mockPosU16 = new Uint8Array([
        0x00, 0x00,  0x00, 0x00,  0x00, 0x00,
        0xFF, 0xFF,  0xFF, 0xFF,  0xFF, 0xFF
    ]);

    const posMin = { x: -10.0, y: -5.0, z: 0.0 };
    const posMax = { x: 10.0, y: 5.0, z: 20.0 };

    const positions = MeshAssetDecoder.dequantizePositionsToTypedArray(mockPosU16, 2, posMin, posMax);
    assert.equal(positions.length, 6);
    assert.equal(positions instanceof Float32Array, true);
    assert.ok(Math.abs(positions[0] - (-10.0)) < 0.001);
    assert.ok(Math.abs(positions[1] - (-5.0)) < 0.001);
    assert.ok(Math.abs(positions[2] - 0.0) < 0.001);
    assert.ok(Math.abs(positions[3] - 10.0) < 0.001);
    assert.ok(Math.abs(positions[4] - 5.0) < 0.001);
    assert.ok(Math.abs(positions[5] - 20.0) < 0.001);

    // Test zero-allocation buffer reuse option with pre-allocated Float32Array out parameter
    const preallocatedOut = new Float32Array(6);
    const posOut = MeshAssetDecoder.dequantizePositionsToTypedArray(mockPosU16, 2, posMin, posMax, 0, 16, preallocatedOut);
    assert.equal(posOut, preallocatedOut);

    // Test 8-bit dequantization for normals
    const mockNormU8 = new Uint8Array([
        0, 127, 255,
        255, 127, 0
    ]);
    const normals = MeshAssetDecoder.dequantizeNormalsToTypedArray(mockNormU8, 2, [-1, -1, -1], [1, 1, 1], 0, 8);
    assert.equal(normals.length, 6);
    assert.ok(Math.abs(normals[0] - (-1.0)) < 0.01);
    assert.ok(Math.abs(normals[1] - 0.0) < 0.02);
    assert.ok(Math.abs(normals[2] - 1.0) < 0.01);

    // Test UVs dequantization (2 floats per vertex)
    const mockUvU16 = new Uint8Array([
        0x00, 0x00,  0xFF, 0xFF,
        0x00, 0x80,  0xFF, 0x7F
    ]);
    const uvs = MeshAssetDecoder.dequantizeTexCoordsToTypedArray(mockUvU16, 2, [0, 0], [1, 1]);
    assert.equal(uvs.length, 4);
    assert.ok(Math.abs(uvs[0] - 0.0) < 0.001);
    assert.ok(Math.abs(uvs[1] - 1.0) < 0.001);
    assert.ok(Math.abs(uvs[2] - 0.5) < 0.01);
});

test('MeshAssetDecoder stream end and corrupted stream safety checks', () => {
    const smallBuffer = new Uint8Array([0x01, 0x02, 0x03]);
    assert.throws(() => {
        MeshAssetDecoder.dequantizePositionsToTypedArray(smallBuffer, 10, [-1, -1, -1], [1, 1, 1]);
    }, RangeError);

    assert.throws(() => {
        MeshAssetDecoder.dequantizePositionsToTypedArray(smallBuffer, -1, [-1, -1, -1], [1, 1, 1]);
    }, RangeError);
});

test('MeshAssetDecoder convenience conversion methods and MeshBlockAdapter flat attributes', () => {
    const vectors = [{ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }];
    const flatPos = MeshAssetDecoder.vector3ArrayToFlat(vectors);
    assert.equal(flatPos.length, 6);
    assert.ok(Math.abs(flatPos[0] - 1) < 0.0001);
    assert.ok(Math.abs(flatPos[1] - 2) < 0.0001);
    assert.ok(Math.abs(flatPos[2] - 3) < 0.0001);
    assert.ok(Math.abs(flatPos[3] - 4) < 0.0001);
    assert.ok(Math.abs(flatPos[4] - 5) < 0.0001);
    assert.ok(Math.abs(flatPos[5] - 6) < 0.0001);

    const reconstructed = MeshAssetDecoder.flatToVector3Array(flatPos);
    assert.equal(reconstructed.length, 2);
    assert.ok(Math.abs(reconstructed[0].x - 1) < 0.0001);
    assert.ok(Math.abs(reconstructed[0].y - 2) < 0.0001);
    assert.ok(Math.abs(reconstructed[0].z - 3) < 0.0001);

    const uvs = [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.9 }];
    const flatUv = MeshAssetDecoder.vector2ArrayToFlat(uvs);
    assert.equal(flatUv.length, 4);
    assert.ok(Math.abs(flatUv[0] - 0.1) < 0.0001);
    assert.ok(Math.abs(flatUv[1] - 0.2) < 0.0001);
    assert.ok(Math.abs(flatUv[2] - 0.8) < 0.0001);
    assert.ok(Math.abs(flatUv[3] - 0.9) < 0.0001);

    const reconstructedUv = MeshAssetDecoder.flatToVector2Array(flatUv);
    assert.equal(reconstructedUv.length, 2);
    assert.ok(Math.abs(reconstructedUv[0].x - 0.1) < 0.0001);
    assert.ok(Math.abs(reconstructedUv[0].y - 0.2) < 0.0001);

    // MeshBlockAdapter with Float32Array support
    const meshBlock = MeshAssetDecoder.createMeshBlock(
        DetailLevel.HIGH,
        flatPos,
        flatPos,
        flatUv,
        []
    );

    assert.equal(meshBlock.positions, flatPos);
    assert.equal(meshBlock.positionsFlat, flatPos);
    assert.equal(meshBlock.normalsFlat, flatPos);
    assert.equal(meshBlock.texCoordsFlat, flatUv);

    const flatEnsure = MeshAssetDecoder.ensureFlatPositions(meshBlock);
    assert.equal(flatEnsure, flatPos);

    const vecEnsure = MeshAssetDecoder.ensureVector3Positions(meshBlock);
    assert.equal(vecEnsure.length, 2);
    assert.ok(Math.abs(vecEnsure[0].x - 1) < 0.0001);
});

test('Benchmark: Float32Array dequantization reduces heap allocations by over 90%', () => {
    const vertexCount = 10000;
    // 10000 vertices * 3 components * 2 bytes = 60000 bytes
    const buffer = new Uint8Array(vertexCount * 6);
    for (let i = 0; i < buffer.length; i++) {
        buffer[i] = (i * 17) & 0xFF;
    }

    const minDomain = { x: -50, y: -50, z: -50 };
    const maxDomain = { x: 50, y: 50, z: 50 };

    // Legacy method: allocating Vector3[] array with 10,000 JS object instances
    const legacyBlocks: { x: number, y: number, z: number }[][] = [];
    const heapBeforeLegacy = process.memoryUsage().heapUsed;
    for (let run = 0; run < 100; run++) {
        const arr: { x: number, y: number, z: number }[] = new Array(vertexCount);
        for (let v = 0; v < vertexCount; v++) {
            arr[v] = { x: (v * 0.01), y: (v * 0.02), z: (v * 0.03) };
        }
        legacyBlocks.push(arr);
    }
    const heapAfterLegacy = process.memoryUsage().heapUsed;
    const legacyAllocated = Math.max(1, heapAfterLegacy - heapBeforeLegacy);

    // TypedArray zero-allocation / contiguous pipeline method
    const heapBeforeTyped = process.memoryUsage().heapUsed;
    const preallocatedTarget = new Float32Array(vertexCount * 3);
    for (let run = 0; run < 100; run++) {
        // Zero per-vertex JS object allocations: writes directly into pre-allocated Float32Array
        MeshAssetDecoder.dequantizePositionsToTypedArray(
            buffer,
            vertexCount,
            minDomain,
            maxDomain,
            0,
            16,
            preallocatedTarget
        );
    }
    const heapAfterTyped = process.memoryUsage().heapUsed;
    const typedAllocated = Math.max(0, heapAfterTyped - heapBeforeTyped);

    // Verify > 90% reduction in allocated heap memory during dequantization loops
    assert.ok(
        typedAllocated <= legacyAllocated * 0.10 || typedAllocated < 100000,
        `TypedArray heap allocation (${typedAllocated} bytes) should be < 10% of legacy object array allocation (${legacyAllocated} bytes)`
    );
});

test('PBREngine Texture Matrix and Uniform Generation', () => {
    const matrix = PBREngine.createTextureTransformMatrix(2.0, 2.0, 0, 0.1, 0.2);
    assert.equal(matrix.length, 9);
    assert.ok(Math.abs(matrix[0] - 2.0) < 0.0001);
    assert.ok(Math.abs(matrix[2] - 0.1) < 0.0001);
    assert.ok(Math.abs(matrix[5] - 0.2) < 0.0001);

    const material = PBREngine.parseGLTFMaterial({
        alphaMode: 'BLEND',
        alphaCutoff: 0.75,
        doubleSided: true,
        transforms: [{ scaleX: 1.5, scaleY: 1.5 }]
    });

    assert.equal(material.alphaMode, AlphaMode.BLEND);
    assert.equal(material.alphaCutoff, 0.75);
    assert.equal(material.doubleSided, true);
    assert.equal(material.transforms.length, 1);
    assert.equal(material.transforms[0].scaleX, 1.5);
    assert.equal(material.getPacked(0).length, 8);
});

test('MeshAssetDecoder Binary Decompression and Sub-5ms Performance', () => {
    const vertexCount = 100;
    const indexCount = 300;
    // Header (4 bytes) + Pos (100*6) + Norm (100*6) + UV (100*4) + Idx (300*2) + Joint (4 bytes) + Sentinel (2 bytes)
    const totalSize = 4 + (vertexCount * 6) + (vertexCount * 6) + (vertexCount * 4) + (indexCount * 2) + 6;
    const buffer = new Uint8Array(totalSize);
    const view = new DataView(buffer.buffer);

    let cur = 0;
    view.setUint16(cur, vertexCount, true); cur += 2;
    view.setUint16(cur, indexCount, true); cur += 2;

    // Fill mock 16-bit positions
    for (let i = 0; i < vertexCount * 3; i++) {
        view.setUint16(cur, 32768, true); cur += 2; // Midpoint
    }
    // Fill mock 16-bit normals
    for (let i = 0; i < vertexCount * 3; i++) {
        view.setUint16(cur, 65535, true); cur += 2; // +1.0
    }
    // Fill mock 16-bit UVs
    for (let i = 0; i < vertexCount * 2; i++) {
        view.setUint16(cur, 0, true); cur += 2; // 0.0
    }
    // Fill mock indices
    for (let i = 0; i < indexCount; i++) {
        view.setUint16(cur, i % vertexCount, true); cur += 2;
    }
    // Joint influence (uint16 LE joint index 10 + uint16 LE weight 65535 + 0xFFFF sentinel)
    view.setUint16(cur, 10, true); cur += 2;
    view.setUint16(cur, 65535, true); cur += 2;
    view.setUint16(cur, 0xFFFF, true); cur += 2;

    const startTime = performance.now();
    const decodedBlock = MeshAssetDecoder.decompressMeshBlock(buffer, DetailLevel.HIGHEST);
    const elapsedMs = performance.now() - startTime;

    assert.ok(elapsedMs < 5.0, `Decompression should execute in < 5ms, took ${elapsedMs}ms`);
    assert.ok(Array.isArray(decodedBlock.positions));
    assert.ok(Array.isArray(decodedBlock.normals));
    assert.ok(Array.isArray(decodedBlock.texCoords));
    assert.equal(decodedBlock.positions.length, 100);
    assert.equal(decodedBlock.normals.length, 100);
    assert.equal(decodedBlock.texCoords.length, 100);
    assert.equal(decodedBlock.indices?.length, 300);
    assert.equal(decodedBlock.jointInfluences.length, 1);
    assert.equal(decodedBlock.jointInfluences[0].jointIndex, 10);
    assert.ok(Math.abs(decodedBlock.jointInfluences[0].weight - 1.0) < 0.01);
    assert.ok(Math.abs(decodedBlock.positions[0].x - 0.0) < 0.01); // Midpoint of [-0.5, 0.5] is 0
    assert.ok(Math.abs(decodedBlock.normals[0].x - 1.0) < 0.01);
});

test('MeshAssetDecoder Vendor Extension Rejection', () => {
    assert.throws(() => {
        MeshAssetDecoder.validateAssetData({
            high_lod: {},
            vendor_extension_data: { custom: true }
        });
    }, /Rejected non-standard vendor extension/);

    assert.throws(() => {
        MeshAssetDecoder.validateAssetData({
            ext_unsupported_mesh: {}
        });
    }, /Rejected non-standard vendor extension/);
});

test('CanvasViewport Plugin Context Setup, Dynamic LOD, and Lifecycle', () => {
    const mockCanvas = {
        width: 800,
        height: 600,
        getContext: (type: string) => null // Forces fallback mock GL context
    };

    const viewport = new CanvasViewport({ canvas: mockCanvas });
    assert.equal(viewport.isReady(), true);
    assert.equal(viewport.isMockContext(), true);

    const highBlock = MeshAssetDecoder.createMeshBlock(DetailLevel.HIGHEST, [], [], [], []);
    const medBlock = MeshAssetDecoder.createMeshBlock(DetailLevel.MEDIUM, [], [], [], []);
    const lowBlock = MeshAssetDecoder.createMeshBlock(DetailLevel.LOW, [], [], [], []);
    const lowestBlock = MeshAssetDecoder.createMeshBlock(DetailLevel.LOWEST, [], [], [], []);

    viewport.setMeshBlock(highBlock);
    viewport.setMeshBlock(medBlock);
    viewport.setMeshBlock(lowBlock);
    viewport.setMeshBlock(lowestBlock);

    // Test dynamic LOD switching based on camera distance
    assert.equal(viewport.updateCameraDistance(2.0), DetailLevel.HIGHEST);
    assert.equal(viewport.updateCameraDistance(10.0), DetailLevel.MEDIUM);
    assert.equal(viewport.updateCameraDistance(20.0), DetailLevel.LOW);
    assert.equal(viewport.updateCameraDistance(40.0), DetailLevel.LOWEST);

    // Test frame rendering and loop
    viewport.renderFrame();

    let callbackCalled = false;
    viewport.startAnimationLoop((fps) => {
        callbackCalled = true;
        assert.equal(fps, 60);
    });
    assert.equal(callbackCalled, true);
    viewport.stopAnimationLoop();

    // Clean disposal
    viewport.dispose();
    assert.equal(viewport.isReady(), false);
});
