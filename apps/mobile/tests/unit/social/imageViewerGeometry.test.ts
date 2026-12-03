import {
  clampImageOffset,
  clampImageScale,
  clampViewerIndex,
  containedImageSize,
  resolveSwipeDirection,
  stepViewerIndex,
} from '@/features/social/imageViewerGeometry'

describe('full-screen image zoom', () => {
  it('fits portrait and landscape images without occupying the surrounding backdrop', () => {
    expect(containedImageSize({ width: 400, height: 800 }, { width: 400, height: 400 })).toEqual({ width: 200, height: 400 })
    expect(containedImageSize({ width: 800, height: 400 }, { width: 400, height: 400 })).toEqual({ width: 400, height: 200 })
    expect(containedImageSize({ width: 0, height: 400 }, { width: 400, height: 400 })).toEqual({ width: 0, height: 0 })
  })
  it('keeps zoom and panning within the visible image', () => {
    expect(clampImageScale(0.2)).toBe(1)
    expect(clampImageScale(7)).toBe(4)
    expect(clampImageOffset(900, 400, 400, 2)).toBe(200)
    expect(clampImageOffset(-900, 400, 400, 2)).toBe(-200)
    expect(clampImageOffset(100, 200, 400, 1)).toBe(0)
  })
  it('resolves horizontal swipe gestures for next and previous images', () => {
    expect(resolveSwipeDirection(-90, 10, -0.2, 400)).toBe(1)
    expect(resolveSwipeDirection(90, -12, 0.2, 400)).toBe(-1)
    expect(resolveSwipeDirection(-30, 5, -0.6, 400)).toBe(1)
    expect(resolveSwipeDirection(30, 5, 0.6, 400)).toBe(-1)
    expect(resolveSwipeDirection(-20, 5, -0.1, 400)).toBe(0)
    expect(resolveSwipeDirection(-80, 90, -0.5, 400)).toBe(0)
  })
  it('clamps and steps the active viewer index within bounds', () => {
    expect(clampViewerIndex(-1, 3)).toBe(0)
    expect(clampViewerIndex(5, 3)).toBe(2)
    expect(clampViewerIndex(1, 0)).toBe(0)
    expect(stepViewerIndex(0, -1, 3)).toBe(0)
    expect(stepViewerIndex(0, 1, 3)).toBe(1)
    expect(stepViewerIndex(2, 1, 3)).toBe(2)
    expect(stepViewerIndex(2, -1, 3)).toBe(1)
  })
})
