import { buildCamera, type Camera } from "../camera/buildCamera"
import { computeWorldAABB } from "../gltf/computeWorldAABB"
import { createEdgeDrawCall } from "../gltf/createEdgeDrawCall"
import { createGrid } from "../gltf/createGrid"
import { joinOutlinePrimitives } from "../gltf/joinOutlinePrimitives"
import type { DrawCall, GridOptions } from "../gltf/types"
import type { BitmapLike, ImageFactory } from "../image/createUint8Bitmap"
import { createUint8Bitmap } from "../image/createUint8Bitmap"
import { createExplosionArrowDrawCall } from "./createExplosionArrowDrawCall"
import {
  clipExplosionLineDrawCall,
  createExplosionLineDrawCall,
} from "./createExplosionLineDrawCall"
import { createOutlineSection } from "./createOutlineSection"
import { downsampleBitmap } from "./downsampleBitmap"
import { drawDebugPoints } from "./drawDebugPoints"
import { drawInfiniteGrid } from "./drawInfiniteGrid"
import {
  hexToRgb,
  type RenderOptions,
  type RenderOptionsInput,
} from "./getDefaultRenderOptions"
import { resolveRenderOptions } from "./resolveRenderOptions"
import { SoftwareRenderer } from "./SoftwareRenderer"
import { StudioLighting } from "./StudioLighting"

export interface RenderResult {
  bitmap: BitmapLike
  camera: Camera
  options: RenderOptions
}

export function renderDrawCalls(
  drawCalls: DrawCall[],
  optionsInput: RenderOptionsInput = {},
  imageFactory: ImageFactory = createUint8Bitmap,
): RenderResult {
  const options = resolveRenderOptions(optionsInput)
  if (options.section) {
    if (options.renderStyle !== "outline")
      throw new Error("section requires renderStyle: outline")
    drawCalls = createOutlineSection(drawCalls, options.section).drawCalls
  }
  const renderWidth = options.width * options.supersampling
  const renderHeight = options.height * options.supersampling
  const explosionDrawCalls = (options.explosionLines ?? []).map(
    createExplosionLineDrawCall,
  )
  const camera = buildCamera(
    [...drawCalls, ...explosionDrawCalls],
    renderWidth,
    renderHeight,
    options.fov,
    options.camPos ?? null,
    options.lookAt ?? null,
    options.up,
    options.cameraRotation ?? null,
    options.projection,
    options.orthographicHeight,
  )

  const renderer = new SoftwareRenderer(
    renderWidth,
    renderHeight,
    imageFactory,
    options.realistic,
  )

  // Clear with background color (transparent by default)
  let rgb: readonly [number, number, number] | null = null

  if (options.backgroundColor) {
    if (typeof options.backgroundColor === "string") {
      // Convert hex string to RGB
      rgb = hexToRgb(options.backgroundColor)
    } else {
      // Already an RGB tuple
      rgb = options.backgroundColor
    }
  }

  if (rgb) {
    // Clear with the specified background color
    const [r, g, b] = rgb
    renderer.clear([
      Math.round(r * 255),
      Math.round(g * 255),
      Math.round(b * 255),
      255,
    ])
  } else {
    // Transparent background (no color specified or invalid hex)
    renderer.clear([0, 0, 0, 0])
  }

  const allDrawCalls =
    options.renderStyle === "outline"
      ? drawCalls.map(
          (dc): DrawCall =>
            dc.mode === 1 || dc.outlineSectionCap
              ? dc
              : {
                  ...dc,
                  normals: null,
                  colors: null,
                  uvs: null,
                  material: {
                    baseColorFactor: [1, 1, 1, 1],
                    baseColorTexture: null,
                    alphaMode: "OPAQUE",
                  },
                },
        )
      : [...drawCalls]
  let infiniteGridOptions: GridOptions | null = null

  if (options.grid) {
    const userGridOptions =
      typeof options.grid === "boolean" ? {} : options.grid

    // Check if we should use infinite grid
    if (userGridOptions.infiniteGrid) {
      infiniteGridOptions = userGridOptions
    } else {
      // Use regular grid
      const aabb = computeWorldAABB(drawCalls)
      const sizeX = aabb.max[0]! - aabb.min[0]!
      const sizeZ = aabb.max[2]! - aabb.min[2]!
      const maxSize = Math.max(sizeX, sizeZ)

      const defaultSize = Math.ceil((maxSize * 1.2) / 2) * 2

      const defaultOffset = {
        x: (aabb.min[0]! + aabb.max[0]!) / 2,
        y: aabb.min[1]!,
        z: (aabb.min[2]! + aabb.max[2]!) / 2,
      }

      const defaultGridOptions = {
        size: defaultSize > 0 ? defaultSize : 10,
        offset: defaultOffset,
      }

      const finalGridOptions: GridOptions = {
        ...defaultGridOptions,
        ...userGridOptions,
        offset: {
          ...defaultGridOptions.offset,
          ...userGridOptions.offset,
        },
      }
      allDrawCalls.push(createGrid(finalGridOptions))
    }
  }

  // Split draw calls by transparency mode for correct rendering order
  const opaqueDraws = allDrawCalls.filter(
    (dc) => (dc.material.alphaMode ?? "OPAQUE") === "OPAQUE",
  )
  const maskDraws = allDrawCalls.filter(
    (dc) => (dc.material.alphaMode ?? "OPAQUE") === "MASK",
  )
  const blendDraws = allDrawCalls.filter(
    (dc) => (dc.material.alphaMode ?? "OPAQUE") === "BLEND",
  )
  const studio = options.realistic
    ? new StudioLighting(allDrawCalls, camera)
    : undefined

  // Resolve opaque visibility before expensive studio ray queries. Triangle
  // IDs retain the same Float32 depth-test order, including coplanar ties.
  // Lines, MASK and BLEND keep their existing paths and rendering order.
  let winners: Int32Array | undefined
  const triangleOffsets: number[] = []
  if (
    studio &&
    options.renderStyle !== "wireframe" &&
    opaqueDraws.length > 1 &&
    opaqueDraws.every((dc) => dc.mode !== 1)
  ) {
    winners = new Int32Array(renderWidth * renderHeight).fill(-1)
    let triangleOffset = 0
    for (const dc of opaqueDraws) {
      triangleOffsets.push(triangleOffset)
      triangleOffset += renderer.drawMesh(
        dc,
        camera,
        { dir: options.lightDir, ambient: options.ambient },
        dc.material,
        options.cull,
        options.gamma,
        studio,
        { winners, triangleOffset, depthOnly: true },
      )
    }
    renderer.depth.fill(Infinity)
  }

  // Helper to render groups
  const renderGroup = (dcs: DrawCall[], opaque = false) => {
    for (let i = 0; i < dcs.length; i++) {
      const dc = dcs[i]!
      if (dc.mode === 1) {
        renderer.drawLines(dc, camera, options.gamma, {
          width: options.lineWidth * options.supersampling,
        })
      } else if (options.renderStyle === "wireframe") {
        renderer.drawMeshWireframe(dc, camera, options.cull, options.gamma, {
          width: options.lineWidth * options.supersampling,
        })
      } else {
        renderer.drawMesh(
          dc,
          camera,
          { dir: options.lightDir, ambient: options.ambient },
          dc.material,
          options.cull,
          options.gamma,
          studio,
          opaque && winners
            ? { winners, triangleOffset: triangleOffsets[i]!, depthOnly: false }
            : undefined,
        )
      }
    }
  }

  // Opaque first, then masked, then blended (for correct depth sorting)
  renderGroup(opaqueDraws, true)
  renderGroup(maskDraws)

  // Render infinite grid AFTER opaque geometry but BEFORE transparent
  // This allows proper depth testing so grid appears through/behind geometry
  if (infiniteGridOptions) {
    // Calculate the Y-center of the model to position the grid plane
    const aabb = computeWorldAABB(drawCalls)
    const modelCenterY = (aabb.min[1]! + aabb.max[1]!) / 2

    // Allow user override via offset.y, otherwise use calculated center
    const gridY = infiniteGridOptions.offset?.y ?? modelCenterY

    drawInfiniteGrid(renderer, {
      camera,
      grid_y: gridY,
      cell_size: infiniteGridOptions.cellSize,
      section_size: infiniteGridOptions.sectionSize,
      fade_distance: infiniteGridOptions.fadeDistance,
      fade_strength: infiniteGridOptions.fadeStrength,
      grid_color: infiniteGridOptions.gridColor,
      section_color: infiniteGridOptions.sectionColor,
      gamma_out: options.gamma,
    })
  }

  renderGroup(blendDraws)
  renderer.denoise(options.gamma)

  const edgeMeshes =
    options.renderStyle === "outline" &&
    (options.showEdges || options.showHiddenEdges)
      ? joinOutlinePrimitives(drawCalls)
      : drawCalls
  for (const dc of edgeMeshes) {
    const showHiddenEdges = options.showHiddenEdges ?? dc.showHiddenEdges
    if (!options.showEdges && !showHiddenEdges) continue
    const edgeDrawCall = createEdgeDrawCall(
      dc,
      30,
      options.renderStyle === "outline"
        ? { view: camera.view, projection: options.projection }
        : undefined,
    )
    if (!edgeDrawCall) continue

    renderer.drawLines(edgeDrawCall, camera, options.gamma, {
      depthCompare: "less-equal",
      depthWrite: false,
      depthBias: 0.0001,
      width: options.edgeWidth * options.supersampling,
    })
    if (!showHiddenEdges) continue
    renderer.drawLines(edgeDrawCall, camera, options.gamma, {
      depthCompare: "greater",
      depthWrite: false,
      depthBias: 0.0001,
      dashed: true,
      dashLength: 4 * options.supersampling,
      opacity: options.hiddenEdgeOpacity,
      width: options.edgeWidth * options.supersampling,
    })
  }

  for (const [index, drawCall] of explosionDrawCalls.entries()) {
    renderer.drawLines(
      clipExplosionLineDrawCall(drawCall, camera),
      camera,
      options.gamma,
      {
        depthCompare: "less-equal",
        depthWrite: false,
        depthBias: 0.0001,
        dashed: options.explosionLines![index]!.dashed ?? true,
        dashLength: 4 * options.supersampling,
        width: options.lineWidth * options.supersampling,
      },
    )
    if (options.explosionLines![index]!.arrow) {
      const arrow = createExplosionArrowDrawCall(
        drawCall,
        camera,
        renderWidth,
        renderHeight,
        options.supersampling,
      )
      if (arrow) {
        renderer.drawLines(
          clipExplosionLineDrawCall(arrow, camera),
          camera,
          options.gamma,
          {
            depthCompare: "less-equal",
            depthWrite: false,
            depthBias: 0.0001,
            width: options.lineWidth * options.supersampling,
          },
        )
      }
    }
  }

  if (options.debugPoints?.length) {
    drawDebugPoints(
      renderer,
      camera,
      options.debugPoints,
      options.debugFontSize,
      options.debugPointColor,
      options.debugLabelColor,
    )
  }

  const bitmap =
    options.supersampling > 1
      ? downsampleBitmap(
          renderer.bitmap,
          options.width,
          options.height,
          imageFactory,
        )
      : renderer.bitmap

  return { bitmap, camera, options }
}
