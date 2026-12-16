import { expect, test } from "bun:test"
import { encode } from "fast-png"
import { decodeImageFromBuffer } from "../../lib/gltf/resourceUtils.ts"

test("RGB PNG textures are normalized to RGBA", async () => {
  const png = encode({
    width: 2,
    height: 1,
    data: new Uint8Array([255, 0, 0, 0, 128, 255]),
    depth: 8,
    channels: 3,
  })
  const bitmap = await decodeImageFromBuffer(png, "image/png")
  expect(bitmap.width).toBe(2)
  expect(bitmap.height).toBe(1)
  expect([...bitmap.data]).toEqual([255, 0, 0, 255, 0, 128, 255, 255])
})

test("grayscale PNG textures are normalized to RGBA", async () => {
  const png = encode({
    width: 2,
    height: 1,
    data: new Uint8Array([40, 200]),
    depth: 8,
    channels: 1,
  })
  const bitmap = await decodeImageFromBuffer(png, "image/png")
  expect([...bitmap.data]).toEqual([40, 40, 40, 255, 200, 200, 200, 255])
})
