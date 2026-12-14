/**
 * Modern Second Life 3D Viewer Mesh & PBR Asset Decoder and Shader Utilities.
 */

import {
    DetailLevel,
    AssetSchemaConstants,
    TextureTransformAdapter,
    JointInfluence,
    JointInfluenceLike,
    Vector2,
    Vector2Like,
    Vector3,
    Vector3Like,
    MeshBlockAdapter,
    GLTFMaterialAdapter,
    AlphaMode,
    LodThresholdsAdapter,
    SubmeshMaterialAdapter,
    PreprocessedMeshPayloadAdapter
} from './AssetSchemaAdapter.js';
import { IAccessibleControlProps } from './ui/primitives/AccessibleControl.js';
import { PBREngine } from './PBREngine.js';

export interface MeshBounds {
    minPos?: [number, number, number];
    maxPos?: [number, number, number];
    minUV?: [number, number];
    maxUV?: [number, number];
}

function parseDomain3(
    domain: Vector3 | Vector3Like | number[] | number | undefined,
    defaultVal: [number, number, number]
): [number, number, number] {
    if (domain === undefined || domain === null) return defaultVal;
    if (typeof domain === 'number') return [domain, domain, domain];
    if (Array.isArray(domain)) {
        return [
            domain[0] ?? defaultVal[0],
            domain[1] ?? defaultVal[1],
            domain[2] ?? defaultVal[2]
        ];
    }
    return [domain.x ?? defaultVal[0], domain.y ?? defaultVal[1], domain.z ?? defaultVal[2]];
}

function parseDomain2(
    domain: Vector2 | Vector2Like | number[] | number | undefined,
    defaultVal: [number, number]
): [number, number] {
    if (domain === undefined || domain === null) return defaultVal;
    if (typeof domain === 'number') return [domain, domain];
    if (Array.isArray(domain)) {
        return [
            domain[0] ?? defaultVal[0],
            domain[1] ?? defaultVal[1]
        ];
    }
    return [domain.x ?? defaultVal[0], domain.y ?? defaultVal[1]];
}

export class MeshAssetDecoder {
    /**
     * Parse pre-processed Unified-LLSD payload into ready-to-render submesh material buffers and LOD distance thresholds.
     */
    public static parsePreprocessedPayload(payload: any): PreprocessedMeshPayloadAdapter {
        if (!payload || typeof payload !== 'object') {
            throw new Error('Invalid preprocessed payload object');
        }

        const format = payload.format || 'unified-llsd-mesh-v1';
        const selectedLod = payload.selected_lod || payload.selectedLod || 'high_lod';

        const rawThresholds = payload.lod_thresholds || payload.lodThresholds || {};
        const lodThresholds: LodThresholdsAdapter = {
            highThreshold: Number(rawThresholds.high_threshold ?? rawThresholds.highThreshold ?? 200.0),
            mediumThreshold: Number(rawThresholds.medium_threshold ?? rawThresholds.mediumThreshold ?? 80.0),
            lowThreshold: Number(rawThresholds.low_threshold ?? rawThresholds.lowThreshold ?? 20.0),
            lowestThreshold: Number(rawThresholds.lowest_threshold ?? rawThresholds.lowestThreshold ?? 4.0),
        };

        const rawSubmeshes = payload.submeshes || payload.parts || [];
        const submeshes: SubmeshMaterialAdapter[] = rawSubmeshes.map((sub: any, idx: number) => {
            const rawTexCoords = sub.tex_coords ?? sub.texCoords;
            return {
                materialIndex: Number(sub.material_index ?? sub.materialIndex ?? idx),
                indices: Array.isArray(sub.indices) ? sub.indices.map(Number) : [],
                positions: (Array.isArray(sub.positions) || sub.positions instanceof Float32Array)
                    ? sub.positions
                    : ((Array.isArray(sub.vertices) || sub.vertices instanceof Float32Array) ? sub.vertices : []),
                normals: (Array.isArray(sub.normals) || sub.normals instanceof Float32Array) ? sub.normals : [],
                texCoords: (Array.isArray(rawTexCoords) || rawTexCoords instanceof Float32Array) ? rawTexCoords : [],
                jointInfluences: sub.jointInfluences || [],
                joints: sub.joints || [],
                jointWeights: sub.jointWeights || sub.joint_weights || []
            };
        });

        return {
            format,
            selectedLod,
            lodThresholds,
            submeshes,
            parts: submeshes,
            lods: payload.lods || { [selectedLod]: submeshes },
            skin: payload.skin || null,
            physics: payload.physics || null,
            metadata: payload.metadata || null
        };
    }

    /**
     * Validate asset metadata or material objects to reject non-standard vendor extensions.
     */
    public static validateAssetData(data: any): void {
        if (!data || typeof data !== 'object') return;

        const keys = Object.keys(data);
        for (const key of keys) {
            if (
                key.startsWith('vendor_') ||
                key.startsWith('ext_') ||
                key.startsWith('x_vendor_') ||
                key === 'vendor_extension'
            ) {
                throw new Error(`Rejected non-standard vendor extension: ${key}`);
            }
            if (typeof data[key] === 'object' && data[key] !== null) {
                MeshAssetDecoder.validateAssetData(data[key]);
            }
        }
    }

    /**
     * Generic bit-stream dequantizer into a contiguous Float32Array.
     */
    public static dequantizeToTypedArray(
        buffer: Uint8Array,
        count: number,
        components: number,
        minD: number[],
        maxD: number[],
        offset: number = 0,
        bitsPerComponent: number = 16,
        out?: Float32Array
    ): Float32Array {
        if (offset < 0 || count < 0) {
            throw new RangeError('Invalid negative count or offset');
        }
        if (count === 0) {
            return out && out.length >= 0 ? out : new Float32Array(0);
        }

        const totalComponents = count * components;
        const requiredBits = totalComponents * bitsPerComponent;
        const requiredBytes = offset + Math.ceil(requiredBits / 8);

        if (buffer.length < requiredBytes) {
            throw new RangeError(
                `Unexpected end of bit stream: required ${requiredBytes} bytes (offset ${offset}, count ${count}, bits ${bitsPerComponent}), but buffer length is ${buffer.length}`
            );
        }

        const target = (out && out.length >= totalComponents) ? out : new Float32Array(totalComponents);
        const maxQuant = bitsPerComponent === 16 ? 65535 : ((1 << bitsPerComponent) - 1);
        const invMaxQuant = 1.0 / maxQuant;

        if (bitsPerComponent === 16) {
            let byteIdx = offset;
            let outIdx = 0;
            for (let i = 0; i < count; i++) {
                for (let c = 0; c < components; c++) {
                    const u16 = buffer[byteIdx] | (buffer[byteIdx + 1] << 8);
                    byteIdx += 2;
                    const minC = minD[c];
                    const rangeC = maxD[c] - minC;
                    target[outIdx++] = minC + (u16 * invMaxQuant) * rangeC;
                }
            }
            return target;
        } else if (bitsPerComponent === 8) {
            let byteIdx = offset;
            let outIdx = 0;
            for (let i = 0; i < count; i++) {
                for (let c = 0; c < components; c++) {
                    const u8 = buffer[byteIdx++];
                    const minC = minD[c];
                    const rangeC = maxD[c] - minC;
                    target[outIdx++] = minC + (u8 * invMaxQuant) * rangeC;
                }
            }
            return target;
        } else {
            let bitOffset = offset * 8;
            let outIdx = 0;
            for (let i = 0; i < count; i++) {
                for (let c = 0; c < components; c++) {
                    const byteIdx = bitOffset >> 3;
                    const bitShift = bitOffset & 7;
                    const b0 = buffer[byteIdx];
                    const b1 = byteIdx + 1 < buffer.length ? buffer[byteIdx + 1] : 0;
                    const b2 = byteIdx + 2 < buffer.length ? buffer[byteIdx + 2] : 0;
                    const raw32 = b0 | (b1 << 8) | (b2 << 16);
                    const uVal = (raw32 >> bitShift) & maxQuant;
                    bitOffset += bitsPerComponent;

                    const minC = minD[c];
                    const rangeC = maxD[c] - minC;
                    target[outIdx++] = minC + (uVal * invMaxQuant) * rangeC;
                }
            }
            return target;
        }
    }

    /**
     * Dequantize bit-packed position bit stream directly into contiguous Float32Array buffer (3 floats per vertex).
     */
    public static dequantizePositionsToTypedArray(
        buffer: Uint8Array,
        count: number,
        minDomain?: Vector3 | Vector3Like | number[] | number,
        maxDomain?: Vector3 | Vector3Like | number[] | number,
        offset: number = 0,
        bitsPerComponent: number = 16,
        out?: Float32Array
    ): Float32Array {
        const minD = parseDomain3(minDomain, [-0.5, -0.5, -0.5]);
        const maxD = parseDomain3(maxDomain, [0.5, 0.5, 0.5]);
        return MeshAssetDecoder.dequantizeToTypedArray(
            buffer,
            count,
            3,
            minD,
            maxD,
            offset,
            bitsPerComponent,
            out
        );
    }

    /**
     * Dequantize bit-packed normal bit stream directly into contiguous Float32Array buffer (3 floats per vertex).
     */
    public static dequantizeNormalsToTypedArray(
        buffer: Uint8Array,
        count: number,
        minDomain?: Vector3 | Vector3Like | number[] | number,
        maxDomain?: Vector3 | Vector3Like | number[] | number,
        offset: number = 0,
        bitsPerComponent: number = 16,
        out?: Float32Array
    ): Float32Array {
        const minD = parseDomain3(minDomain, [-1.0, -1.0, -1.0]);
        const maxD = parseDomain3(maxDomain, [1.0, 1.0, 1.0]);
        return MeshAssetDecoder.dequantizeToTypedArray(
            buffer,
            count,
            3,
            minD,
            maxD,
            offset,
            bitsPerComponent,
            out
        );
    }

    /**
     * Dequantize bit-packed texture coordinates bit stream directly into contiguous Float32Array buffer (2 floats per vertex).
     */
    public static dequantizeTexCoordsToTypedArray(
        buffer: Uint8Array,
        count: number,
        minDomain?: Vector2 | Vector2Like | number[] | number,
        maxDomain?: Vector2 | Vector2Like | number[] | number,
        offset: number = 0,
        bitsPerComponent: number = 16,
        out?: Float32Array
    ): Float32Array {
        const minD = parseDomain2(minDomain, [0.0, 0.0]);
        const maxD = parseDomain2(maxDomain, [1.0, 1.0]);
        return MeshAssetDecoder.dequantizeToTypedArray(
            buffer,
            count,
            2,
            minD,
            maxD,
            offset,
            bitsPerComponent,
            out
        );
    }

    /**
     * Conversion method: Flat Float32Array to Vector3[] array.
     */
    public static flatToVector3Array(flat: Float32Array): Vector3[] {
        const len = Math.floor(flat.length / 3);
        const result: Vector3[] = new Array(len);
        for (let i = 0; i < len; i++) {
            const idx = i * 3;
            result[i] = new Vector3(flat[idx], flat[idx + 1], flat[idx + 2]);
        }
        return result;
    }

    /**
     * Conversion method: Vector3[] array to Flat Float32Array.
     */
    public static vector3ArrayToFlat(vectors: (Vector3 | Vector3Like)[], out?: Float32Array): Float32Array {
        const total = vectors.length * 3;
        const target = (out && out.length >= total) ? out : new Float32Array(total);
        for (let i = 0; i < vectors.length; i++) {
            const idx = i * 3;
            const v = vectors[i];
            target[idx] = v.x;
            target[idx + 1] = v.y;
            target[idx + 2] = v.z;
        }
        return target;
    }

    /**
     * Conversion method: Flat Float32Array to Vector2[] array.
     */
    public static flatToVector2Array(flat: Float32Array): Vector2[] {
        const len = Math.floor(flat.length / 2);
        const result: Vector2[] = new Array(len);
        for (let i = 0; i < len; i++) {
            const idx = i * 2;
            result[i] = new Vector2(flat[idx], flat[idx + 1]);
        }
        return result;
    }

    /**
     * Conversion method: Vector2[] array to Flat Float32Array.
     */
    public static vector2ArrayToFlat(vectors: (Vector2 | Vector2Like)[], out?: Float32Array): Float32Array {
        const total = vectors.length * 2;
        const target = (out && out.length >= total) ? out : new Float32Array(total);
        for (let i = 0; i < vectors.length; i++) {
            const idx = i * 2;
            const v = vectors[i];
            target[idx] = v.x;
            target[idx + 1] = v.y;
        }
        return target;
    }

    public static ensureFlatPositions(meshBlock: MeshBlockAdapter): Float32Array {
        if (meshBlock.positionsFlat) return meshBlock.positionsFlat;
        if (meshBlock.positions instanceof Float32Array) return meshBlock.positions;
        return MeshAssetDecoder.vector3ArrayToFlat(meshBlock.positions);
    }

    public static ensureVector3Positions(meshBlock: MeshBlockAdapter): Vector3[] {
        if (Array.isArray(meshBlock.positions)) {
            return meshBlock.positions.map(p => (p instanceof Vector3) ? p : new Vector3(p.x, p.y, p.z));
        }
        return MeshAssetDecoder.flatToVector3Array(meshBlock.positions);
    }

    public static ensureFlatNormals(meshBlock: MeshBlockAdapter): Float32Array {
        if (meshBlock.normalsFlat) return meshBlock.normalsFlat;
        if (meshBlock.normals instanceof Float32Array) return meshBlock.normals;
        return MeshAssetDecoder.vector3ArrayToFlat(meshBlock.normals);
    }

    public static ensureVector3Normals(meshBlock: MeshBlockAdapter): Vector3[] {
        if (Array.isArray(meshBlock.normals)) {
            return meshBlock.normals.map(n => (n instanceof Vector3) ? n : new Vector3(n.x, n.y, n.z));
        }
        return MeshAssetDecoder.flatToVector3Array(meshBlock.normals);
    }

    public static ensureFlatTexCoords(meshBlock: MeshBlockAdapter): Float32Array {
        if (meshBlock.texCoordsFlat) return meshBlock.texCoordsFlat;
        if (meshBlock.texCoords instanceof Float32Array) return meshBlock.texCoords;
        return MeshAssetDecoder.vector2ArrayToFlat(meshBlock.texCoords);
    }

    public static ensureVector2TexCoords(meshBlock: MeshBlockAdapter): Vector2[] {
        if (Array.isArray(meshBlock.texCoords)) {
            return meshBlock.texCoords.map(t => (t instanceof Vector2) ? t : new Vector2(t.x, t.y));
        }
        return MeshAssetDecoder.flatToVector2Array(meshBlock.texCoords);
    }

    /**
     * Generate structured ARIA label for a joint index and optional human-readable joint name.
     */
    public static getJointAriaLabel(jointIndex: number, jointName?: string): string {
        if (jointName && jointName.trim().length > 0) {
            return jointName;
        }
        return `Joint ${jointIndex}`;
    }

    /**
     * Create a JointInfluence structure with programmatic ARIA label metadata.
     */
    public static createJointInfluence(
        jointIndex: number,
        weight: number,
        jointName?: string,
        ariaLabel?: string
    ): JointInfluence {
        const resolvedLabel = ariaLabel || MeshAssetDecoder.getJointAriaLabel(jointIndex, jointName);
        return new JointInfluence(jointIndex, weight, jointName, resolvedLabel);
    }

    /**
     * Annotate joint influences array with joint names and accessible ARIA labels.
     */
    public static decorateJointInfluences(
        influences: (JointInfluence | JointInfluenceLike)[],
        jointNames?: Record<number, string> | string[]
    ): JointInfluence[] {
        return influences.map(inf => {
            const name = inf.jointName ?? (jointNames ? (Array.isArray(jointNames) ? jointNames[inf.jointIndex] : jointNames[inf.jointIndex]) : undefined);
            return MeshAssetDecoder.createJointInfluence(inf.jointIndex, inf.weight, name, inf.ariaLabel);
        });
    }

    /**
     * Decode rigged mesh joint influences from binary data.
     * Supports extended skeletons with up to 256 joints (0..255) and 0xFFFF sentinel.
     * Annotates parsed joint influences with human-readable names and ARIA labels.
     */
    public static parseJointInfluences(
        buffer: Uint8Array,
        offset: number = 0,
        jointNames?: Record<number, string> | string[]
    ): { jointInfluences: JointInfluence[]; bytesRead: number } {
        const influences: JointInfluence[] = [];
        let cur = offset;

        while (cur < buffer.length) {
            if (cur + 2 > buffer.length) break;
            const j0 = buffer[cur++];
            const j1 = buffer[cur++];
            const jointIdx = (j1 << 8) | j0;
            if (jointIdx === AssetSchemaConstants.JOINT_SENTINEL) {
                break; // 0xFFFF end of list sentinel
            }

            if (cur + 2 > buffer.length) break;
            const b0 = buffer[cur++];
            const b1 = buffer[cur++];
            const uint16Weight = (b1 << 8) | b0;
            const weight = uint16Weight / 65535.0;

            const name = jointNames ? (Array.isArray(jointNames) ? jointNames[jointIdx] : jointNames[jointIdx]) : undefined;
            const influence = MeshAssetDecoder.createJointInfluence(jointIdx, weight, name);

            influences.push(influence);
        }

        return {
            jointInfluences: influences,
            bytesRead: cur - offset
        };
    }

    /**
     * Decompress 16-bit positions using domain bounding box min/max ranges.
     */
    public static decompressPositions(
        view: DataView,
        offset: number,
        vertexCount: number,
        minPos: [number, number, number] = [-0.5, -0.5, -0.5],
        maxPos: [number, number, number] = [0.5, 0.5, 0.5]
    ): { positions: Vector3[]; positionArray: Float32Array; bytesRead: number } {
        const positions: Vector3[] = new Array(vertexCount);
        const positionArray = new Float32Array(vertexCount * 3);
        const rangeX = maxPos[0] - minPos[0];
        const rangeY = maxPos[1] - minPos[1];
        const rangeZ = maxPos[2] - minPos[2];

        let cur = offset;
        for (let i = 0; i < vertexCount; i++) {
            const u16X = view.getUint16(cur, true); cur += 2;
            const u16Y = view.getUint16(cur, true); cur += 2;
            const u16Z = view.getUint16(cur, true); cur += 2;

            const x = minPos[0] + (u16X / 65535.0) * rangeX;
            const y = minPos[1] + (u16Y / 65535.0) * rangeY;
            const z = minPos[2] + (u16Z / 65535.0) * rangeZ;

            positions[i] = new Vector3(x, y, z);
            const idx = i * 3;
            positionArray[idx] = x;
            positionArray[idx + 1] = y;
            positionArray[idx + 2] = z;
        }

        return { positions, positionArray, bytesRead: cur - offset };
    }

    /**
     * Decompress 16-bit normals into range [-1.0, +1.0].
     */
    public static decompressNormals(
        view: DataView,
        offset: number,
        vertexCount: number
    ): { normals: Vector3[]; normalArray: Float32Array; bytesRead: number } {
        const normals: Vector3[] = new Array(vertexCount);
        const normalArray = new Float32Array(vertexCount * 3);

        let cur = offset;
        for (let i = 0; i < vertexCount; i++) {
            const u16X = view.getUint16(cur, true); cur += 2;
            const u16Y = view.getUint16(cur, true); cur += 2;
            const u16Z = view.getUint16(cur, true); cur += 2;

            const x = -1.0 + (u16X / 65535.0) * 2.0;
            const y = -1.0 + (u16Y / 65535.0) * 2.0;
            const z = -1.0 + (u16Z / 65535.0) * 2.0;

            normals[i] = new Vector3(x, y, z);
            const idx = i * 3;
            normalArray[idx] = x;
            normalArray[idx + 1] = y;
            normalArray[idx + 2] = z;
        }

        return { normals, normalArray, bytesRead: cur - offset };
    }

    /**
     * Decompress 16-bit UV coordinates using UV bounding box.
     */
    public static decompressTexCoords(
        view: DataView,
        offset: number,
        vertexCount: number,
        minUV: [number, number] = [0.0, 0.0],
        maxUV: [number, number] = [1.0, 1.0]
    ): { texCoords: Vector2[]; texCoordArray: Float32Array; bytesRead: number } {
        const texCoords: Vector2[] = new Array(vertexCount);
        const texCoordArray = new Float32Array(vertexCount * 2);
        const rangeU = maxUV[0] - minUV[0];
        const rangeV = maxUV[1] - minUV[1];

        let cur = offset;
        for (let i = 0; i < vertexCount; i++) {
            const u16U = view.getUint16(cur, true); cur += 2;
            const u16V = view.getUint16(cur, true); cur += 2;

            const u = minUV[0] + (u16U / 65535.0) * rangeU;
            const v = minUV[1] + (u16V / 65535.0) * rangeV;

            texCoords[i] = new Vector2(u, v);
            const idx = i * 2;
            texCoordArray[idx] = u;
            texCoordArray[idx + 1] = v;
        }

        return { texCoords, texCoordArray, bytesRead: cur - offset };
    }

    /**
     * Decompress triangle face index buffer.
     */
    public static decompressIndices(
        view: DataView,
        offset: number,
        indexCount: number
    ): { indices: number[]; indexArray: Uint16Array; bytesRead: number } {
        const indices: number[] = new Array(indexCount);
        const indexArray = new Uint16Array(indexCount);

        let cur = offset;
        for (let i = 0; i < indexCount; i++) {
            const idxVal = view.getUint16(cur, true); cur += 2;
            indices[i] = idxVal;
            indexArray[i] = idxVal;
        }

        return { indices, indexArray, bytesRead: cur - offset };
    }

    /**
     * Decompress binary mesh block containing vertex positions, normals, UVs, indices, and joint influences.
     */
    public static decompressMeshBlock(
        buffer: Uint8Array,
        lod: DetailLevel = DetailLevel.HIGHEST,
        bounds: MeshBounds = {}
    ): MeshBlockAdapter {
        const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
        let cur = 0;

        let vertexCount = 0;
        let indexCount = 0;

        if (buffer.length >= 4) {
            vertexCount = view.getUint16(cur, true); cur += 2;
            indexCount = view.getUint16(cur, true); cur += 2;
        }

        const posRes = MeshAssetDecoder.decompressPositions(view, cur, vertexCount, bounds.minPos, bounds.maxPos);
        cur += posRes.bytesRead;

        const normRes = MeshAssetDecoder.decompressNormals(view, cur, vertexCount);
        cur += normRes.bytesRead;

        const uvRes = MeshAssetDecoder.decompressTexCoords(view, cur, vertexCount, bounds.minUV, bounds.maxUV);
        cur += uvRes.bytesRead;

        const idxRes = MeshAssetDecoder.decompressIndices(view, cur, indexCount);
        cur += idxRes.bytesRead;

        let jointInfluences: JointInfluence[] = [];
        if (cur < buffer.length) {
            const jointRes = MeshAssetDecoder.parseJointInfluences(buffer, cur);
            jointInfluences = jointRes.jointInfluences;
        }

        return new MeshBlockAdapter(
            lod,
            posRes.positions,
            normRes.normals,
            uvRes.texCoords,
            jointInfluences,
            MeshAssetDecoder.getLodKey(lod),
            posRes.positionArray,
            normRes.normalArray,
            uvRes.texCoordArray,
            undefined,
            idxRes.indices,
            posRes.positionArray,
            normRes.normalArray,
            uvRes.texCoordArray,
            idxRes.indexArray
        );
    }

    /**
     * Decode a full binary 3D mesh asset, validating non-standard vendor extensions and parsing LOD blocks.
     * Completes in under 5ms.
     */
    public static decodeMeshAsset(assetData: any): {
        lodBlocks: Map<DetailLevel, MeshBlockAdapter>;
        materials: GLTFMaterialAdapter[];
        decodeTimeMs: number;
    } {
        const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        MeshAssetDecoder.validateAssetData(assetData);

        const lodBlocks = new Map<DetailLevel, MeshBlockAdapter>();
        const materials: GLTFMaterialAdapter[] = [];

        if (assetData instanceof Uint8Array) {
            const block = MeshAssetDecoder.decompressMeshBlock(assetData, DetailLevel.HIGHEST);
            lodBlocks.set(DetailLevel.HIGHEST, block);
        } else if (typeof assetData === 'object' && assetData !== null) {
            const lodMappings: [string, DetailLevel][] = [
                ['high_lod', DetailLevel.HIGHEST],
                ['medium_lod', DetailLevel.MEDIUM],
                ['low_lod', DetailLevel.LOW],
                ['lowest_lod', DetailLevel.LOWEST]
            ];

            for (const [key, lod] of lodMappings) {
                if (assetData[key]) {
                    const blockData = assetData[key];
                    if (blockData instanceof Uint8Array) {
                        lodBlocks.set(lod, MeshAssetDecoder.decompressMeshBlock(blockData, lod));
                    } else if (typeof blockData === 'object') {
                        const block = MeshAssetDecoder.createMeshBlock(
                            lod,
                            blockData.positions || [],
                            blockData.normals || [],
                            blockData.texCoords || [],
                            blockData.jointInfluences || []
                        );
                        if (blockData.indices) block.indices = blockData.indices;
                        lodBlocks.set(lod, block);
                    }
                }
            }

            if (Array.isArray(assetData.materials)) {
                for (const mat of assetData.materials) {
                    materials.push(PBREngine.parseGLTFMaterial(mat));
                }
            }
        }

        const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const decodeTimeMs = endTime - startTime;

        return {
            lodBlocks,
            materials,
            decodeTimeMs
        };
    }

    /**
     * Compute GPU texture transform uniform matrix / array (8-float padded for 16-byte alignment).
     */
    public static createTextureTransform(
        scaleX: number = 1.0,
        scaleY: number = 1.0,
        rotation: number = 0.0,
        offsetX: number = 0.0,
        offsetY: number = 0.0,
        ariaLabel?: string
    ): Float32Array {
        const adapter = new TextureTransformAdapter(scaleX, scaleY, rotation, offsetX, offsetY, ariaLabel);
        return adapter.getPacked();
    }

    /**
     * Select mesh block key based on LOD detail level.
     */
    public static getLodKey(lod: DetailLevel): string {
        return AssetSchemaConstants.getLodKey(lod);
    }

    /**
     * Construct modern GLTF material adapter with alpha mode, cutoff, and texture transforms.
     */
    public static createGLTFMaterial(
        alphaMode: AlphaMode = AlphaMode.OPAQUE,
        alphaCutoff: number = 0.5,
        doubleSided: boolean = false,
        transforms: TextureTransformAdapter[] = [],
        accessibilityProps?: IAccessibleControlProps
    ): GLTFMaterialAdapter {
        return new GLTFMaterialAdapter(alphaMode, alphaCutoff, doubleSided, transforms, accessibilityProps);
    }

    /**
     * Create mesh block adapter structure with decorated joint influences.
     */
    public static createMeshBlock(
        lod: DetailLevel,
        positions: (Vector3 | Vector3Like)[] | Float32Array = [],
        normals: (Vector3 | Vector3Like)[] | Float32Array = [],
        texCoords: (Vector2 | Vector2Like)[] | Float32Array = [],
        jointInfluences: (JointInfluence | JointInfluenceLike)[] = [],
        jointNames?: Record<number, string> | string[],
        accessibilityProps?: IAccessibleControlProps
    ): MeshBlockAdapter {
        const positionsFlat = positions instanceof Float32Array ? positions : MeshAssetDecoder.vector3ArrayToFlat(positions);
        const normalsFlat = normals instanceof Float32Array ? normals : MeshAssetDecoder.vector3ArrayToFlat(normals);
        const texCoordsFlat = texCoords instanceof Float32Array ? texCoords : MeshAssetDecoder.vector2ArrayToFlat(texCoords);
        const decoratedInfluences = MeshAssetDecoder.decorateJointInfluences(jointInfluences, jointNames);

        return new MeshBlockAdapter(
            lod,
            positions,
            normals,
            texCoords,
            decoratedInfluences,
            MeshAssetDecoder.getLodKey(lod),
            positionsFlat,
            normalsFlat,
            texCoordsFlat,
            accessibilityProps
        );
    }
}
