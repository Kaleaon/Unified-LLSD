import test from 'node:test';
import assert from 'node:assert/strict';

import {
    AlphaMode,
    DetailLevel,
    AssetSchemaConstants,
    TextureTransformAdapter,
    GLTFMaterialAdapter,
    GLTFMaterialFB,
    MeshBlockFB,
    LLSD,
    LLSDValue,
    LLSDType,
    LLUUID,
    LLSDDate,
    LLSDURI,
    LLSDBinary,
    LLSDSerialize,
    MeshAssetDecoder,
    PBREngine,
    CanvasViewport
} from '../index.js';

test('AssetSchemaAdapter constants, FlatBuffers exports, and LOD mapping', () => {
    assert.equal(AssetSchemaConstants.MAX_RIGGED_MESH_JOINTS, 256);
    assert.equal(AssetSchemaConstants.JOINT_SENTINEL, 0xFFFF);
    assert.equal(typeof GLTFMaterialFB, 'function');
    assert.equal(typeof MeshBlockFB, 'function');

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
    assert.equal(LLSDValue, LLSD);
    assert.equal(LLSDType.UUID, 'uuid');
    assert.equal(new LLSDDate(0).isNull, true);
    assert.equal(new LLSDURI('https://example.com').toString(), 'https://example.com');
    assert.equal(LLSDBinary.fromBase64('SGVsbG8=').toBase64(), 'SGVsbG8=');

    const mapVal = LLSDValue.map({
        active: LLSDValue.boolean(true),
        count: LLSDValue.integer(42),
        name: LLSDValue.string('Avatar')
    });

    assert.equal(mapVal.get('active').asBoolean(), true);
    assert.equal(mapVal.get('count').asInteger(), 42);
    assert.equal(mapVal.get('name').asString(), 'Avatar');
    assert.equal(mapVal.get('nonexistent').isUndefined, true);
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

    // JSON
    const jsonStr = LLSDSerialize.toJSON(original);
    const parsedJSON = LLSDSerialize.fromJSON(jsonStr);
    assert.equal(parsedJSON.get('name').asString(), 'Second Life User');
    assert.equal(parsedJSON.get('balance').asInteger(), 250);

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

test('CapabilityClient binary parsing & sequence tracking', async () => {
    const { CapabilityClient } = await import('../capability_client.js');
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
    const { CapabilityClient } = await import('../capability_client.js');
    const { EventQueueClient } = await import('../event_queue_client.js');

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

    try { await eqClient.pollOnce(); } catch {}
    assert.equal(eqClient.currentDelay, 1000);

    try { await eqClient.pollOnce(); } catch {}
    assert.equal(eqClient.currentDelay, 2000);
});

test('MeshAssetDecoder Joint Influence Parsing and Sentinel Support', () => {
    const mockBuffer = new Uint8Array([
        0, 0, 0, 128,      // Joint 0 (0x0000), weight ~0.5 (32768/65535)
        255, 0, 255, 255,  // Joint 255 (0x00FF), weight 1.0 (65535/65535)
        255, 255           // Sentinel 0xFFFF
    ]);

    const result = MeshAssetDecoder.parseJointInfluences(mockBuffer);
    assert.equal(result.jointInfluences.length, 2);
    assert.equal(result.jointInfluences[0].jointIndex, 0);
    assert.equal(result.jointInfluences[0].ariaLabel, 'Joint 0');
    assert.equal(result.jointInfluences[1].jointIndex, 255);
    assert.equal(result.jointInfluences[1].ariaLabel, 'Joint 255');
    assert.ok(Math.abs(result.jointInfluences[1].weight - 1.0) < 0.01);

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

test('MeshAssetDecoder flat Float32Array dequantization for positions, normals, and UVs', () => {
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

    const preallocatedOut = new Float32Array(6);
    const posOut = MeshAssetDecoder.dequantizePositionsToTypedArray(mockPosU16, 2, posMin, posMax, 0, 16, preallocatedOut);
    assert.equal(posOut, preallocatedOut);

    const mockNormU8 = new Uint8Array([
        0, 127, 255,
        255, 127, 0
    ]);
    const normals = MeshAssetDecoder.dequantizeNormalsToTypedArray(mockNormU8, 2, [-1, -1, -1], [1, 1, 1], 0, 8);
    assert.equal(normals.length, 6);
    assert.ok(Math.abs(normals[0] - (-1.0)) < 0.01);
    assert.ok(Math.abs(normals[1] - 0.0) < 0.02);
    assert.ok(Math.abs(normals[2] - 1.0) < 0.01);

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
    assert.ok(Math.abs(flatPos[5] - 6) < 0.0001);

    const reconstructed = MeshAssetDecoder.flatToVector3Array(flatPos);
    assert.equal(reconstructed.length, 2);
    assert.ok(Math.abs(reconstructed[0].x - 1) < 0.0001);

    const uvs = [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.9 }];
    const flatUv = MeshAssetDecoder.vector2ArrayToFlat(uvs);
    assert.equal(flatUv.length, 4);
    assert.ok(Math.abs(flatUv[0] - 0.1) < 0.0001);

    const reconstructedUv = MeshAssetDecoder.flatToVector2Array(flatUv);
    assert.equal(reconstructedUv.length, 2);
    assert.ok(Math.abs(reconstructedUv[0].x - 0.1) < 0.0001);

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

test('MeshAssetDecoder Binary Decompression and Vendor Extension Rejection', () => {
    const vertexCount = 100;
    const indexCount = 300;
    const totalSize = 4 + (vertexCount * 6) + (vertexCount * 6) + (vertexCount * 4) + (indexCount * 2) + 6;
    const buffer = new Uint8Array(totalSize);
    const view = new DataView(buffer.buffer);

    let cur = 0;
    view.setUint16(cur, vertexCount, true); cur += 2;
    view.setUint16(cur, indexCount, true); cur += 2;

    for (let i = 0; i < vertexCount * 3; i++) {
        view.setUint16(cur, 32768, true); cur += 2;
    }
    for (let i = 0; i < vertexCount * 3; i++) {
        view.setUint16(cur, 65535, true); cur += 2;
    }
    for (let i = 0; i < vertexCount * 2; i++) {
        view.setUint16(cur, 0, true); cur += 2;
    }
    for (let i = 0; i < indexCount; i++) {
        view.setUint16(cur, i % vertexCount, true); cur += 2;
    }
    view.setUint16(cur, 10, true); cur += 2;
    view.setUint16(cur, 65535, true); cur += 2;
    view.setUint16(cur, 0xFFFF, true); cur += 2;

    const decodedBlock = MeshAssetDecoder.decompressMeshBlock(buffer, DetailLevel.HIGHEST);
    assert.ok(Array.isArray(decodedBlock.positions));
    assert.equal(decodedBlock.positions.length, 100);
    assert.equal(decodedBlock.indices?.length, 300);
    assert.equal(decodedBlock.jointInfluences.length, 1);
    assert.equal(decodedBlock.jointInfluences[0].jointIndex, 10);

    assert.throws(() => {
        MeshAssetDecoder.validateAssetData({
            high_lod: {},
            vendor_extension_data: { custom: true }
        });
    }, /Rejected non-standard vendor extension/);
});

test('CanvasViewport Plugin Context Setup, Dynamic LOD, and Lifecycle', () => {
    const mockCanvas = {
        width: 800,
        height: 600,
        getContext: (_type: string) => null
    };

    const viewport = new CanvasViewport({ canvas: mockCanvas });
    assert.equal(viewport.isReady(), true);
    assert.equal(viewport.isMockContext(), true);

    viewport.setMeshBlock(MeshAssetDecoder.createMeshBlock(DetailLevel.HIGHEST, [], [], [], []));
    viewport.setMeshBlock(MeshAssetDecoder.createMeshBlock(DetailLevel.MEDIUM, [], [], [], []));
    viewport.setMeshBlock(MeshAssetDecoder.createMeshBlock(DetailLevel.LOW, [], [], [], []));
    viewport.setMeshBlock(MeshAssetDecoder.createMeshBlock(DetailLevel.LOWEST, [], [], [], []));

    assert.equal(viewport.updateCameraDistance(2.0), DetailLevel.HIGHEST);
    assert.equal(viewport.updateCameraDistance(10.0), DetailLevel.MEDIUM);
    assert.equal(viewport.updateCameraDistance(20.0), DetailLevel.LOW);
    assert.equal(viewport.updateCameraDistance(40.0), DetailLevel.LOWEST);

    viewport.renderFrame();
    viewport.dispose();
    assert.equal(viewport.isReady(), false);
});
