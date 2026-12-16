import { expect, test } from "bun:test"
import { createSceneFromGLTF } from "../../lib"

const positions = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0])
const colors = new Float32Array([
  1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1,
])

const scene = createSceneFromGLTF(
  {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 } }] }],
    buffers: [
      { byteLength: positions.byteLength },
      { byteLength: colors.byteLength },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 1, byteOffset: 0, byteLength: colors.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: 4, type: "VEC4" },
    ],
  },
  {
    buffers: [new Uint8Array(positions.buffer), new Uint8Array(colors.buffer)],
    images: [],
  },
)

test("a VEC4 COLOR_0 accessor reaches the draw call as packed RGB", () => {
  const call = scene.drawCalls[0]!
  expect(Array.from(call.colors!)).toEqual([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0])
})
