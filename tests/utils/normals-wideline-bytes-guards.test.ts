import { describe, expect, test } from "bun:test"
import { computeSmoothNormals } from "../../lib/gltf/computeSmoothNormals"
import { rasterizeWideLine } from "../../lib/render/rasterizeWideLine"
import { base64ToUint8Array } from "../../lib/utils/bytes"

describe("computeSmoothNormals", () => {
  test("ignores trailing incomplete triangles and out-of-bounds indices without producing NaN normals", () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])
    // Valid triangle (0,1,2), out-of-bounds triangle (0,1,99), plus 2 trailing indices (0,1)
    const indices = new Uint32Array([0, 1, 2, 0, 1, 99, 0, 1])

    const normals = computeSmoothNormals(positions, indices)
    expect(Array.from(normals).every(Number.isFinite)).toBe(true)
    expect(Array.from(normals)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1])
  })
})

describe("rasterizeWideLine", () => {
  test("guards invalid canvas/stroke dimensions and non-positive dashLength", () => {
    const hits: Array<[number, number, number, number]> = []
    const record = (x: number, y: number, z: number, c: number) =>
      hits.push([x, y, z, c])

    rasterizeWideLine(
      [0, 0, 0, 1] as any,
      [0.5, 0, 0, 1] as any,
      0,
      11,
      2,
      false,
      4,
      record,
    )
    rasterizeWideLine(
      [0, 0, 0, 1] as any,
      [0.5, 0, 0, 1] as any,
      11,
      11,
      -0.5,
      false,
      4,
      record,
    )
    expect(hits).toHaveLength(0)

    // With dashed=true and dashLength=0, should not divide by zero to NaN and should still draw safely
    rasterizeWideLine(
      [0, 0, 0, 1] as any,
      [0.5, 0, 0, 1] as any,
      10,
      10,
      1,
      true,
      0,
      record,
    )
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.every(Number.isFinite))).toBe(true)
  })
})

describe("base64ToUint8Array", () => {
  test("decodes URL-safe, unpadded, and whitespace-padded base64 via atob", () => {
    const original = new Uint8Array([0xfb, 0xff, 0xfe, 0x01, 0x02])
    const urlSafeUnpadded = Buffer.from(original)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")

    expect(Array.from(base64ToUint8Array(` ${urlSafeUnpadded}\n`))).toEqual(
      Array.from(original),
    )
  })
})
