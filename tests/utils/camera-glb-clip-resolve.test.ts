import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { mat4, vec3 } from "gl-matrix"
import { buildCamera } from "../../lib/camera/buildCamera"
import { parseGLB } from "../../lib/gltf/parseGLB"
import { resolveGLTFInput } from "../../lib/gltf/resolveGLTFInput"
import type { DrawCall } from "../../lib/gltf/types"
import { clipMeshToNearPlane } from "../../lib/render/clipMeshToNearPlane"

const dummyDrawCall: DrawCall = {
  positions: new Float32Array([-1, -1, -1, 1, 1, 1, -1, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uvs: null,
  colors: null,
  indices: new Uint32Array([0, 1, 2]),
  model: mat4.create(),
  material: {
    baseColorFactor: [1, 1, 1, 1],
    baseColorTexture: null,
    metallicFactor: 0,
    roughnessFactor: 0.5,
  },
}

describe("buildCamera collinear lookAt up-vector fallback", () => {
  test("frames top-down y+ and z+ lookAt cameras instead of collapsing to identity", () => {
    const camY = buildCamera(
      [dummyDrawCall],
      100,
      100,
      45,
      [0, 10, 0],
      [0, 0, 0],
      "y+",
    )
    const targetInViewY = vec3.transformMat4(
      vec3.create(),
      [0, 0, 0],
      camY.view,
    )
    expect(targetInViewY[0]).toBeCloseTo(0, 5)
    expect(targetInViewY[1]).toBeCloseTo(0, 5)
    expect(targetInViewY[2]).toBeCloseTo(-10, 5)

    const camZ = buildCamera(
      [dummyDrawCall],
      100,
      100,
      45,
      [0, 0, 10],
      [0, 0, 0],
      "z+",
    )
    const targetInViewZ = vec3.transformMat4(
      vec3.create(),
      [0, 0, 0],
      camZ.view,
    )
    expect(targetInViewZ[0]).toBeCloseTo(0, 5)
    expect(targetInViewZ[1]).toBeCloseTo(0, 5)
    expect(targetInViewZ[2]).toBeCloseTo(-10, 5)
  })
})

describe("parseGLB bounds validation", () => {
  test("throws descriptive errors for truncated headers and out-of-bounds declared lengths", () => {
    expect(() => parseGLB(new ArrayBuffer(4))).toThrow(/Truncated GLB/)

    const buf = new ArrayBuffer(20)
    const view = new DataView(buf)
    view.setUint32(0, 0x46546c67, true) // glTF
    view.setUint32(4, 2, true) // version 2
    view.setUint32(8, 1000, true) // declared length exceeds byteLength (20)
    expect(() => parseGLB(buf)).toThrow(/Truncated GLB/)
  })
})

describe("clipMeshToNearPlane", () => {
  test("does not emit degenerate triangles when a vertex lies exactly on the near plane and re-normalizes clipped normals", () => {
    // With identity MVP, distance = z + w = z + 1.
    // Vertex 0: z = -1 -> distance = 0 (on near plane)
    // Vertex 1: z = -2 -> distance = -1 (behind near plane)
    // Vertex 2: z =  0 -> distance = +1 (in front of near plane)
    const mesh: DrawCall = {
      ...dummyDrawCall,
      positions: new Float32Array([0, 0, -1, 1, 0, -2, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 1, 0, 0, 0, 1, 0]),
      indices: new Uint32Array([0, 1, 2]),
    }

    const clipped = clipMeshToNearPlane(mesh, mat4.create())
    // Should produce exactly 1 valid triangle (3 indices), not 2 triangles with a degenerate (0,0,3).
    expect(clipped.indices?.length).toBe(3)
    const [i0, i1, i2] = clipped.indices!
    expect(new Set([i0, i1, i2]).size).toBe(3)

    // Newly interpolated normal at vertex 3 should be unit length.
    const n3x = clipped.normals![3 * 3]!
    const n3y = clipped.normals![3 * 3 + 1]!
    const n3z = clipped.normals![3 * 3 + 2]!
    expect(Math.hypot(n3x, n3y, n3z)).toBeCloseTo(1, 5)
  })
})

describe("resolveGLTFInput", () => {
  test("rejects JSON primitives as inline glTF and loads file:// URLs on Node", async () => {
    await expect(resolveGLTFInput("123")).rejects.toThrow()

    const dir = mkdtempSync(join(tmpdir(), "poppygl-resolve-"))
    try {
      const filePath = join(dir, "minimal.gltf")
      writeFileSync(
        filePath,
        JSON.stringify({ asset: { version: "2.0" }, scenes: [], nodes: [] }),
      )
      const fileUrl = pathToFileURL(filePath).href
      const resolved = await resolveGLTFInput(fileUrl)
      expect(resolved.gltf).toEqual({
        asset: { version: "2.0" },
        scenes: [],
        nodes: [],
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
