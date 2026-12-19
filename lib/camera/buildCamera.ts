import { mat4, vec3 } from "gl-matrix"
import type { DrawCall } from "../gltf/types"
import { computeWorldAABB } from "../gltf/computeWorldAABB"
import { toRad } from "../utils/toRad"
import type {
  CameraRotation,
  CameraUp,
} from "../render/getDefaultRenderOptions"

export interface Camera {
  view: mat4
  proj: mat4
}

function getWorldUpVector(up: CameraUp | null | undefined): vec3 {
  switch (up) {
    case "y-":
      return vec3.fromValues(0, -1, 0)
    case "x+":
      return vec3.fromValues(1, 0, 0)
    case "x-":
      return vec3.fromValues(-1, 0, 0)
    case "z+":
      return vec3.fromValues(0, 0, 1)
    case "z-":
      return vec3.fromValues(0, 0, -1)
    case "y+":
    default:
      return vec3.fromValues(0, 1, 0)
  }
}

function buildCameraWorldMatrix(
  eye: vec3,
  forward: vec3,
  up: vec3,
): mat4 | null {
  const normalizedForward = vec3.normalize(vec3.create(), forward)
  const right = vec3.cross(vec3.create(), normalizedForward, up)
  if (vec3.squaredLength(right) <= 1e-12) {
    return null
  }
  vec3.normalize(right, right)

  const correctedUp = vec3.cross(vec3.create(), right, normalizedForward)
  if (vec3.squaredLength(correctedUp) <= 1e-12) {
    return null
  }
  vec3.normalize(correctedUp, correctedUp)

  return mat4.fromValues(
    right[0],
    right[1],
    right[2],
    0,
    correctedUp[0],
    correctedUp[1],
    correctedUp[2],
    0,
    -normalizedForward[0],
    -normalizedForward[1],
    -normalizedForward[2],
    0,
    eye[0],
    eye[1],
    eye[2],
    1,
  )
}

function getFallbackUpForForward(forward: vec3): vec3 {
  const normalizedForward = vec3.normalize(vec3.create(), forward)
  const yUp = vec3.fromValues(0, 1, 0)
  if (Math.abs(vec3.dot(normalizedForward, yUp)) < 0.999) {
    return yUp
  }
  return vec3.fromValues(0, 0, -1)
}

function getDefaultForwardForUp(up: vec3): vec3 {
  const zForward = vec3.fromValues(0, 0, -1)
  if (Math.abs(vec3.dot(up, zForward)) < 0.999) {
    return zForward
  }
  return vec3.fromValues(1, 0, 0)
}

function buildViewFromRotation(
  eye: vec3,
  up: vec3,
  rotation: CameraRotation,
): mat4 {
  const cameraWorld = buildCameraWorldMatrix(
    eye,
    getDefaultForwardForUp(up),
    up,
  )
  if (!cameraWorld) {
    return mat4.create()
  }

  if (rotation.x !== 0) {
    mat4.rotateX(cameraWorld, cameraWorld, toRad(rotation.x))
  }
  if (rotation.y !== 0) {
    mat4.rotateY(cameraWorld, cameraWorld, toRad(rotation.y))
  }
  if (rotation.z !== 0) {
    mat4.rotateZ(cameraWorld, cameraWorld, toRad(rotation.z))
  }

  const view = mat4.create()
  mat4.invert(view, cameraWorld)
  return view
}

function buildViewFromLookAt(eye: vec3, center: vec3, up: vec3): mat4 {
  const forward = vec3.subtract(vec3.create(), center, eye)
  if (vec3.squaredLength(forward) === 0) {
    return mat4.create()
  }

  const cameraWorld =
    buildCameraWorldMatrix(eye, forward, up) ??
    buildCameraWorldMatrix(eye, forward, getFallbackUpForForward(forward))
  if (!cameraWorld) {
    return mat4.create()
  }

  const view = mat4.create()
  mat4.invert(view, cameraWorld)
  return view
}

function getAutoDistance(drawCalls: DrawCall[], fovDeg: number) {
  const aabb = computeWorldAABB(drawCalls)
  const diag = vec3.distance(
    vec3.fromValues(aabb.min[0]!, aabb.min[1]!, aabb.min[2]!),
    vec3.fromValues(aabb.max[0]!, aabb.max[1]!, aabb.max[2]!),
  )
  const radius = diag * 0.5
  const fov = toRad(fovDeg)
  return radius / Math.tan(fov * 0.5) + radius * 0.5
}

function getAABBCornerDistances(
  aabb: ReturnType<typeof computeWorldAABB>,
  eye: vec3,
) {
  const xs = [aabb.min[0]!, aabb.max[0]!]
  const ys = [aabb.min[1]!, aabb.max[1]!]
  const zs = [aabb.min[2]!, aabb.max[2]!]

  // Distance to the closest POINT on the box, not its closest corner. A large
  // floor's corners can all be far away even with a small object beside the eye.
  const nearest = Math.hypot(
    ...[0, 1, 2].map((axis) =>
      Math.max(aabb.min[axis]! - eye[axis]!, 0, eye[axis]! - aabb.max[axis]!),
    ),
  )
  let farthest = 0

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const distance = vec3.distance(eye, vec3.fromValues(x, y, z))
        farthest = Math.max(farthest, distance)
      }
    }
  }

  return { nearest, farthest }
}

function getCameraForwardFromView(view: mat4): vec3 {
  const cameraWorld = mat4.create()
  mat4.invert(cameraWorld, view)
  return vec3.fromValues(-cameraWorld[8]!, -cameraWorld[9]!, -cameraWorld[10]!)
}

export function buildCamera(
  drawCalls: DrawCall[],
  width: number,
  height: number,
  fovDeg: number,
  camPos: readonly [number, number, number] | null | undefined,
  lookAt: readonly [number, number, number] | null | undefined,
  up: CameraUp | null | undefined = "y+",
  cameraRotation: CameraRotation | null | undefined = null,
  projection: "perspective" | "orthographic" = "perspective",
  orthographicHeight: number | null = null,
): Camera {
  const aspect = width / height
  const worldUp = getWorldUpVector(up)

  const aabb = computeWorldAABB(drawCalls)
  const center = vec3.fromValues(
    0.5 * (aabb.min[0]! + aabb.max[0]!),
    0.5 * (aabb.min[1]! + aabb.max[1]!),
    0.5 * (aabb.min[2]! + aabb.max[2]!),
  )
  const autoDistance = getAutoDistance(drawCalls, fovDeg)

  if (cameraRotation) {
    const provisionalEye = camPos
      ? vec3.fromValues(camPos[0]!, camPos[1]!, camPos[2]!)
      : vec3.clone(center)
    const provisionalView = buildViewFromRotation(
      provisionalEye,
      worldUp,
      cameraRotation,
    )

    const eye = camPos
      ? provisionalEye
      : vec3.scaleAndAdd(
          vec3.create(),
          center,
          getCameraForwardFromView(provisionalView),
          -autoDistance,
        )

    const { nearest, farthest } = getAABBCornerDistances(aabb, eye)
    const near = Math.max(0.01, nearest * 0.5)
    const far = Math.max(1000, farthest * 1.1)
    const proj = mat4.create()
    const view = buildViewFromRotation(eye, worldUp, cameraRotation)
    setProjection(
      proj,
      view,
      aabb,
      projection,
      orthographicHeight,
      fovDeg,
      aspect,
      near,
      far,
    )

    return {
      view,
      proj,
    }
  }

  const eye = camPos
    ? vec3.fromValues(camPos[0]!, camPos[1]!, camPos[2]!)
    : vec3.fromValues(
        center[0] + autoDistance,
        center[1] + autoDistance * 0.3,
        center[2] + autoDistance,
      )
  const target = lookAt
    ? vec3.fromValues(lookAt[0]!, lookAt[1]!, lookAt[2]!)
    : center

  const { nearest, farthest } = getAABBCornerDistances(aabb, eye)
  const near = Math.max(0.01, nearest * 0.5)
  const far = Math.max(1000, farthest * 1.1)
  const proj = mat4.create()
  const view = buildViewFromLookAt(eye, target, worldUp)
  setProjection(
    proj,
    view,
    aabb,
    projection,
    orthographicHeight,
    fovDeg,
    aspect,
    near,
    far,
  )

  return { view, proj }
}

/** Fit in camera space, including rotated/transformed bounds and narrow images. */
function setProjection(
  proj: mat4,
  view: mat4,
  aabb: ReturnType<typeof computeWorldAABB>,
  projection: "perspective" | "orthographic",
  height: number | null,
  fov: number,
  aspect: number,
  near: number,
  far: number,
) {
  if (projection === "perspective") {
    mat4.perspective(proj, toRad(fov), aspect, near, far)
    return
  }
  let halfHeight = 0
  for (const x of [aabb.min[0]!, aabb.max[0]!])
    for (const y of [aabb.min[1]!, aabb.max[1]!])
      for (const z of [aabb.min[2]!, aabb.max[2]!]) {
        const p = vec3.transformMat4(vec3.create(), [x, y, z], view)
        halfHeight = Math.max(
          halfHeight,
          Math.abs(p[1]!),
          Math.abs(p[0]!) / aspect,
        )
      }
  halfHeight =
    height != null && Number.isFinite(height) && height > 0
      ? height / 2
      : Math.max(halfHeight * 1.1, 0.001)
  mat4.ortho(
    proj,
    -halfHeight * aspect,
    halfHeight * aspect,
    -halfHeight,
    halfHeight,
    near,
    far,
  )
}
