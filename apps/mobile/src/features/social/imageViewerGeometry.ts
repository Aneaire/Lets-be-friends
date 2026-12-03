export type ImageSize = { width: number; height: number }

export function containedImageSize(image: ImageSize, viewport: ImageSize): ImageSize {
  if (image.width <= 0 || image.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return { width: 0, height: 0 }
  const ratio = Math.min(viewport.width / image.width, viewport.height / image.height)
  return { width: image.width * ratio, height: image.height * ratio }
}

export function clampImageScale(scale: number) {
  return Math.max(1, Math.min(4, scale))
}

export function clampImageOffset(offset: number, imageSize: number, viewportSize: number, scale: number) {
  const limit = Math.max(0, (imageSize * scale - viewportSize) / 2)
  return Math.max(-limit, Math.min(limit, offset))
}

export function clampViewerIndex(index: number, total: number) {
  if (total <= 0) return 0
  return Math.max(0, Math.min(total - 1, Math.trunc(index)))
}

export function stepViewerIndex(currentIndex: number, delta: -1 | 0 | 1, total: number) {
  return clampViewerIndex(currentIndex + delta, total)
}

export function resolveSwipeDirection(dx: number, dy: number, vx: number, viewportWidth: number): -1 | 0 | 1 {
  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  if (absX <= absY * 1.2) return 0
  const distanceThreshold = Math.max(48, viewportWidth * 0.18)
  const fastSwipe = Math.abs(vx) >= 0.45 && absX >= 24
  if (absX < distanceThreshold && !fastSwipe) return 0
  return dx < 0 ? 1 : -1
}
