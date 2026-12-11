import { expect, test } from "bun:test"
import { mat4 } from "gl-matrix"
import type { Material } from "../../lib/gltf/types"
import { SoftwareRenderer } from "../../lib/render/SoftwareRenderer"

const material: Material = {
  baseColorFactor: [1, 0, 0, 1],
  baseColorTexture: null,
  alphaMode: "OPAQUE",
}

function renderCenterPixel(indices: number[], cullBackFaces: boolean) {
  const renderer = new SoftwareRenderer(3, 3)
  renderer.clear([0, 0, 255, 255])

  renderer.drawMesh(
    {
      positions: new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: null,
      indices: new Uint32Array(indices),
      model: mat4.create(),
      material,
    },
    { view: mat4.create(), proj: mat4.create() },
    { dir: [0, 0, -1], ambient: 1 },
    material,
    cullBackFaces,
    false,
  )

  const i = (1 * renderer.width + 1) * 4
  return Array.from(renderer.buffer.slice(i, i + 4))
}

test("front-facing triangles render with and without culling", () => {
  expect(renderCenterPixel([0, 1, 2], true)).toEqual([255, 0, 0, 255])
  expect(renderCenterPixel([0, 1, 2], false)).toEqual([255, 0, 0, 255])
})

test("back-facing triangles are culled only when culling is enabled", () => {
  expect(renderCenterPixel([0, 2, 1], true)).toEqual([0, 0, 255, 255])
  expect(renderCenterPixel([0, 2, 1], false)).toEqual([255, 0, 0, 255])
})
