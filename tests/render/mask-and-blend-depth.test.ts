import { expect, test } from "bun:test"
import { mat4 } from "gl-matrix"
import type { Material } from "../../lib/gltf/types"
import { SoftwareRenderer } from "../../lib/render/SoftwareRenderer"

test("discarded MASK fragments and BLEND surfaces do not occlude rear geometry in depth buffer", () => {
  const renderer = new SoftwareRenderer(3, 3)
  renderer.clear([0, 0, 0, 255])
  const camera = { view: mat4.create(), proj: mat4.create() }
  const light = { dir: [0, 0, -1] as [number, number, number], ambient: 1 }

  const discardedMask: Material = {
    baseColorFactor: [1, 0, 0, 0.1],
    baseColorTexture: null,
    alphaMode: "MASK",
    alphaCutoff: 0.5,
  }
  renderer.drawMesh(
    {
      positions: new Float32Array([-1, -1, -0.5, 1, -1, -0.5, 0, 1, -0.5]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: null,
      indices: new Uint32Array([0, 1, 2]),
      model: mat4.create(),
      material: discardedMask,
    },
    camera,
    light,
    discardedMask,
    false,
    false,
  )

  const passingMask: Material = {
    baseColorFactor: [0, 1, 0, 1],
    baseColorTexture: null,
    alphaMode: "MASK",
    alphaCutoff: 0.5,
  }
  renderer.drawMesh(
    {
      positions: new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: null,
      indices: new Uint32Array([0, 1, 2]),
      model: mat4.create(),
      material: passingMask,
    },
    camera,
    light,
    passingMask,
    false,
    false,
  )

  const centerIdx = (1 * renderer.width + 1) * 4
  expect(renderer.buffer[centerIdx + 1]).toBe(255)

  const renderer2 = new SoftwareRenderer(3, 3)
  renderer2.clear([0, 0, 0, 255])
  const frontBlend: Material = {
    baseColorFactor: [1, 0, 0, 0.5],
    baseColorTexture: null,
    alphaMode: "BLEND",
  }
  const rearBlend: Material = {
    baseColorFactor: [0, 0, 1, 0.5],
    baseColorTexture: null,
    alphaMode: "BLEND",
  }
  renderer2.drawMesh(
    {
      positions: new Float32Array([-1, -1, -0.5, 1, -1, -0.5, 0, 1, -0.5]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: null,
      indices: new Uint32Array([0, 1, 2]),
      model: mat4.create(),
      material: frontBlend,
    },
    camera,
    light,
    frontBlend,
    false,
    false,
  )
  expect(renderer2.depth[1 * renderer2.width + 1]).toBe(Infinity)
  renderer2.drawMesh(
    {
      positions: new Float32Array([-1, -1, 0.2, 1, -1, 0.2, 0, 1, 0.2]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: null,
      indices: new Uint32Array([0, 1, 2]),
      model: mat4.create(),
      material: rearBlend,
    },
    camera,
    light,
    rearBlend,
    false,
    false,
  )
  expect(renderer2.buffer[centerIdx + 2]).toBeGreaterThan(100)
})
