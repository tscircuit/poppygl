import { expect, test } from "bun:test"
import { mat4 } from "gl-matrix"
import { renderDrawCalls, type DrawCall } from "../../lib"

test("supersampling keeps edge colors on a transparent background", () => {
  // A white quad, slightly turned so its edges cut through output pixels.
  const quad: DrawCall = {
    positions: new Float32Array([
      -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0,
    ]),
    normals: null,
    uvs: null,
    indices: null,
    model: mat4.create(),
    material: {
      baseColorFactor: [1, 1, 1, 1],
      baseColorTexture: null,
      alphaMode: "OPAQUE",
    },
  }
  const { bitmap } = renderDrawCalls([quad], {
    width: 32,
    height: 32,
    supersampling: 4,
    ambient: 1,
    camPos: [0.3, 0.2, 3],
    lookAt: [0, 0, 0],
  })

  const edgePixels: number[][] = []
  for (let i = 0; i < bitmap.data.length; i += 4) {
    const alpha = bitmap.data[i + 3]!
    if (alpha > 0 && alpha < 255)
      edgePixels.push(Array.from(bitmap.data.subarray(i, i + 4)))
  }
  expect(edgePixels.length).toBeGreaterThan(0)
  // Partially covered pixels are white with partial alpha. Averaging in the
  // transparent background's black RGB would turn them gray (a dark fringe).
  const darkest = Math.min(...edgePixels.flatMap((p) => p.slice(0, 3)))
  expect(darkest).toBeGreaterThanOrEqual(250)
})
