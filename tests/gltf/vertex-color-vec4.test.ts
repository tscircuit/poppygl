import { expect, test } from "bun:test"
import { createSceneFromGLTF, renderDrawCalls } from "../../lib"

// A quad facing +Z with a different COLOR_0 value on each corner.
function quadWithVertexColors(type: "VEC3" | "VEC4") {
  const positions = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0])
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3])
  const rgb = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 1, 0],
  ]
  const colors = new Float32Array(
    rgb.flatMap((c) => (type === "VEC4" ? [...c, 1] : c)),
  )
  const bytes = new Uint8Array(
    positions.byteLength + indices.byteLength + colors.byteLength,
  )
  bytes.set(new Uint8Array(positions.buffer), 0)
  bytes.set(new Uint8Array(indices.buffer), positions.byteLength)
  bytes.set(
    new Uint8Array(colors.buffer),
    positions.byteLength + indices.byteLength,
  )
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      { primitives: [{ attributes: { POSITION: 0, COLOR_0: 2 }, indices: 1 }] },
    ],
    buffers: [{ byteLength: bytes.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      {
        buffer: 0,
        byteOffset: positions.byteLength,
        byteLength: indices.byteLength,
      },
      {
        buffer: 0,
        byteOffset: positions.byteLength + indices.byteLength,
        byteLength: colors.byteLength,
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR" },
      { bufferView: 2, componentType: 5126, count: 4, type },
    ],
  }
  return createSceneFromGLTF(gltf, { buffers: [bytes], images: [] })
}

test("COLOR_0 stored as VEC4 renders the same as VEC3", () => {
  const rgba = quadWithVertexColors("VEC4")
  const rgb = quadWithVertexColors("VEC3")

  expect(Array.from(rgba.drawCalls[0]!.colors!)).toEqual([
    1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0,
  ])

  const options = {
    width: 48,
    height: 48,
    ambient: 1,
    camPos: [0, 0, 4] as const,
    lookAt: [0, 0, 0] as const,
  }
  const actual = renderDrawCalls(rgba.drawCalls, options).bitmap
  const expected = renderDrawCalls(rgb.drawCalls, options).bitmap
  expect(actual.data).toEqual(expected.data)
})
