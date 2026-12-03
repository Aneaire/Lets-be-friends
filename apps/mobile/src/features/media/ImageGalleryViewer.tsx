import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { IconButton } from '@/design-system/atoms/IconButton'
import { AppText } from '@/design-system/atoms/Typography'
import { useAppTheme } from '@/theme/ThemeProvider'
import { useReducedMotion } from '@/utils/accessibility'
import {
  clampImageOffset,
  clampImageScale,
  clampViewerIndex,
  containedImageSize,
  type ImageSize,
} from '@/features/social/imageViewerGeometry'

export type GalleryViewerImage = {
  url: string
  index: number
  total: number
  images?: readonly string[]
}

function touchDistance(touches: readonly { pageX: number; pageY: number }[]) {
  if (touches.length < 2) return 0
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY)
}

export function ImageGalleryViewer({
  image,
  blurTarget: _blurTarget,
  onClose,
  itemLabel = 'post image',
}: {
  image: GalleryViewerImage | null
  blurTarget: RefObject<View | null>
  onClose: () => void
  itemLabel?: string
}) {
  const theme = useAppTheme()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReducedMotion()
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current
  const images = image?.images && image.images.length > 0 ? image.images : image ? [image.url] : []
  const [activeIndex, setActiveIndex] = useState(() => clampViewerIndex(image?.index ?? 0, images.length))
  const [viewport, setViewport] = useState<ImageSize>({ width: 0, height: 0 })
  const [naturalSizes, setNaturalSizes] = useState<Record<string, ImageSize>>({})
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({})
  const [zoom, setZoom] = useState(1)
  const [pinching, setPinching] = useState(false)
  const scrollRef = useRef<ScrollView>(null)
  const scrollOffsetRef = useRef(0)
  const scrollAnimFrameRef = useRef<number | null>(null)
  const initialScrolledRef = useRef<GalleryViewerImage | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const imagesRef = useRef(images)
  imagesRef.current = images
  const activeIndexRef = useRef(activeIndex)
  activeIndexRef.current = activeIndex
  const viewportRef = useRef(viewport)
  viewportRef.current = viewport
  const zoomRef = useRef(1)
  const offsetRef = useRef({ x: 0, y: 0 })
  const gestureRef = useRef({ distance: 0, scale: 1, x: 0, y: 0, pinch: false })
  const translateX = useRef(new Animated.Value(0)).current
  const translateY = useRef(new Animated.Value(0)).current
  const scale = useRef(new Animated.Value(1)).current
  const currentUrl = images[activeIndex] ?? image?.url ?? ''
  const naturalSize = naturalSizes[currentUrl] ?? viewport
  const contained = containedImageSize(naturalSize, viewport)
  const geometry = useRef({ image: contained, viewport })
  geometry.current = { image: contained, viewport }

  function setOffset(x: number, y: number, nextScale: number) {
    const { image: size, viewport: frame } = geometry.current
    const next = {
      x: clampImageOffset(x, size.width, frame.width, nextScale),
      y: clampImageOffset(y, size.height, frame.height, nextScale),
    }
    offsetRef.current = next
    translateX.setValue(next.x)
    translateY.setValue(next.y)
  }

  function setImageZoom(value: number) {
    const next = clampImageScale(value)
    zoomRef.current = next
    scale.setValue(next)
    setZoom(next)
    setOffset(offsetRef.current.x, offsetRef.current.y, next)
  }

  function cancelScrollAnimation() {
    if (scrollAnimFrameRef.current !== null) {
      cancelAnimationFrame(scrollAnimFrameRef.current)
      scrollAnimFrameRef.current = null
    }
  }

  function animateScrollTo(targetX: number, animated: boolean) {
    cancelScrollAnimation()
    if (!animated || typeof requestAnimationFrame === 'undefined') {
      scrollOffsetRef.current = targetX
      scrollRef.current?.scrollTo({ x: targetX, y: 0, animated: false })
      return
    }
    const startX = scrollOffsetRef.current
    const delta = targetX - startX
    if (Math.abs(delta) < 1) {
      scrollOffsetRef.current = targetX
      scrollRef.current?.scrollTo({ x: targetX, y: 0, animated: false })
      return
    }
    const duration = 140
    const startTime = Date.now()
    const step = () => {
      const progress = Math.min(1, (Date.now() - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const currentX = startX + delta * eased
      scrollOffsetRef.current = currentX
      scrollRef.current?.scrollTo({ x: currentX, y: 0, animated: false })
      if (progress < 1) {
        scrollAnimFrameRef.current = requestAnimationFrame(step)
      } else {
        scrollAnimFrameRef.current = null
      }
    }
    scrollAnimFrameRef.current = requestAnimationFrame(step)
  }

  function goToIndex(nextIndex: number, animated = !reduceMotion) {
    const clamped = clampViewerIndex(nextIndex, imagesRef.current.length)
    if (clamped === activeIndexRef.current) return
    activeIndexRef.current = clamped
    setImageZoom(1)
    setActiveIndex(clamped)
    if (viewportRef.current.width > 0) {
      animateScrollTo(clamped * viewportRef.current.width, animated)
    }
  }

  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length >= 2,
    onMoveShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length >= 2 || zoomRef.current > 1,
    onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2 || zoomRef.current > 1,
    onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2 || zoomRef.current > 1,
    onPanResponderGrant: (event) => {
      const isPinch = event.nativeEvent.touches.length >= 2
      if (isPinch) setPinching(true)
      gestureRef.current = {
        distance: touchDistance(event.nativeEvent.touches),
        scale: zoomRef.current,
        x: offsetRef.current.x,
        y: offsetRef.current.y,
        pinch: isPinch,
      }
    },
    onPanResponderMove: (event, gesture) => {
      const distance = touchDistance(event.nativeEvent.touches)
      if (distance > 0) {
        if (!gestureRef.current.pinch || gestureRef.current.distance === 0) {
          gestureRef.current.distance = distance
          gestureRef.current.scale = zoomRef.current
          gestureRef.current.pinch = true
          setPinching(true)
        }
        setImageZoom(gestureRef.current.scale * distance / gestureRef.current.distance)
      } else if (zoomRef.current > 1) {
        if (gestureRef.current.pinch) {
          gestureRef.current.pinch = false
          gestureRef.current.x = offsetRef.current.x - gesture.dx
          gestureRef.current.y = offsetRef.current.y - gesture.dy
        }
        setOffset(gestureRef.current.x + gesture.dx, gestureRef.current.y + gesture.dy, zoomRef.current)
      }
    },
    onPanResponderRelease: () => {
      gestureRef.current.pinch = false
      setPinching(false)
    },
    onPanResponderTerminate: () => {
      gestureRef.current.pinch = false
      setPinching(false)
    },
    onPanResponderTerminationRequest: () => zoomRef.current <= 1 && !gestureRef.current.pinch,
  })).current

  useEffect(() => {
    if (!image) {
      initialScrolledRef.current = null
      return
    }
    const nextList = image.images && image.images.length > 0 ? image.images : [image.url]
    const initial = clampViewerIndex(image.index, nextList.length)
    activeIndexRef.current = initial
    setActiveIndex(initial)
    setFailedUrls({})
    setImageZoom(1)
    initialScrolledRef.current = null
  }, [image])

  useEffect(() => {
    if (!image || viewport.width <= 0 || images.length <= 1) return
    if (initialScrolledRef.current === image) return
    initialScrolledRef.current = image
    const initialX = activeIndexRef.current * viewport.width
    scrollOffsetRef.current = initialX
    scrollRef.current?.scrollTo({ x: initialX, y: 0, animated: false })
  }, [image, viewport.width, images.length])

  useEffect(() => () => cancelScrollAnimation(), [])

  useEffect(() => {
    if (!image || !currentUrl || naturalSizes[currentUrl]) return
    let mounted = true
    Image.getSize(
      currentUrl,
      (width, height) => {
        if (mounted) setNaturalSizes((prev) => ({ ...prev, [currentUrl]: { width, height } }))
      },
      () => undefined,
    )
    return () => { mounted = false }
  }, [image, currentUrl, naturalSizes])

  useEffect(() => {
    if (!image) return
    opacity.setValue(reduceMotion ? 1 : 0)
    if (!reduceMotion) Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start()
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onCloseRef.current(); return true })
    return () => { subscription.remove() }
  }, [image, opacity, reduceMotion])

  if (!image) return null
  const total = Math.max(images.length, image.total)
  const displayIndex = images.length > 1 ? activeIndex : image.index
  const hasMultiple = images.length > 1
  const canGoPrev = hasMultiple && activeIndex > 0
  const canGoNext = hasMultiple && activeIndex < images.length - 1
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    setViewport({ width, height })
  }

  const handleMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (viewportRef.current.width <= 0) return
    const next = clampViewerIndex(
      Math.round(event.nativeEvent.contentOffset.x / viewportRef.current.width),
      imagesRef.current.length,
    )
    if (next !== activeIndexRef.current) {
      activeIndexRef.current = next
      setImageZoom(1)
      setActiveIndex(next)
    }
  }

  const renderSlide = (url: string, idx: number) => {
    const isFailed = Boolean(failedUrls[url])
    const isActive = idx === activeIndex
    const slideLabel = `Full-screen ${itemLabel} ${(hasMultiple ? idx : image.index) + 1} of ${total}`
    const slideTransform = isActive ? [{ translateX }, { translateY }, { scale }] : undefined

    return (
      <View
        key={`${url}-${idx}`}
        style={[
          styles.slide,
          viewport.width > 0 ? { width: viewport.width, height: viewport.height } : styles.slideFill,
        ]}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Close image viewer" onPress={onClose} style={StyleSheet.absoluteFill} />
        {isFailed ? <AppText color={theme.colors.textMuted}>This image could not be loaded.</AppText> : null}
        {!isFailed && viewport.width <= 0 ? <ActivityIndicator accessibilityLabel="Loading image" color={theme.colors.textMuted} /> : null}
        {!isFailed && viewport.width > 0 ? (
          <Animated.View
            {...(isActive ? responder.panHandlers : undefined)}
            style={[styles.slideMedia, slideTransform ? { transform: slideTransform } : undefined]}
          >
            <Image
              source={{ uri: url }}
              resizeMode="contain"
              onError={() => setFailedUrls((prev) => ({ ...prev, [url]: true }))}
              accessibilityRole="image"
              accessibilityLabel={slideLabel}
              style={styles.image}
            />
          </Animated.View>
        ) : null}
        {hasMultiple && zoom <= 1 && idx > 0 ? (
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={() => goToIndex(activeIndexRef.current - 1)}
            style={[styles.tapZone, styles.tapZoneLeft]}
          />
        ) : null}
        {hasMultiple && zoom <= 1 && idx < images.length - 1 ? (
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={() => goToIndex(activeIndexRef.current + 1)}
            style={[styles.tapZone, styles.tapZoneRight]}
          />
        ) : null}
      </View>
    )
  }

  return <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.viewer, { opacity, backgroundColor: theme.colors.background }]}>
    <Pressable accessible={false} importantForAccessibility="no" onPress={onClose} style={StyleSheet.absoluteFill} />
    <View pointerEvents="box-none" style={[styles.toolbar, { paddingTop: Math.max(12, insets.top + 8), paddingLeft: Math.max(12, insets.left + 8), paddingRight: Math.max(12, insets.right + 8) }]}>
      <AppText variant="bodyStrong">{displayIndex + 1} / {total}</AppText>
      <IconButton label="Close full-screen image" icon="close" onPress={onClose} style={{ backgroundColor: theme.colors.surfaceRaised }} />
    </View>
    <View style={styles.stage} onLayout={onLayout}>
      {hasMultiple && viewport.width > 0 ? (
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEnabled={zoom <= 1 && !pinching}
          decelerationRate="fast"
          bounces
          overScrollMode="always"
          onScrollBeginDrag={cancelScrollAnimation}
          onScroll={(event) => {
            scrollOffsetRef.current = event.nativeEvent.contentOffset.x
          }}
          scrollEventThrottle={16}
          onMomentumScrollEnd={handleMomentumEnd}
          style={styles.pager}
        >
          {images.map((url, idx) => renderSlide(url, idx))}
        </ScrollView>
      ) : (
        renderSlide(currentUrl, activeIndex)
      )}
    </View>
    <View pointerEvents="box-none" style={[styles.controls, { paddingBottom: Math.max(16, insets.bottom + 8) }]}>
      {hasMultiple ? <IconButton label="Previous image" icon="chevron-back" disabled={!canGoPrev} onPress={() => goToIndex(activeIndexRef.current - 1)} style={{ backgroundColor: theme.colors.surfaceRaised }} /> : null}
      <IconButton label="Zoom out" icon="remove" disabled={zoom <= 1} onPress={() => setImageZoom(zoomRef.current - 0.5)} style={{ backgroundColor: theme.colors.surfaceRaised }} />
      <AppText variant="caption" color={theme.colors.textMuted}>{Math.round(zoom * 100)}%</AppText>
      <IconButton label="Zoom in" icon="add" disabled={zoom >= 4} onPress={() => setImageZoom(zoomRef.current + 0.5)} style={{ backgroundColor: theme.colors.surfaceRaised }} />
      {hasMultiple ? <IconButton label="Next image" icon="chevron-forward" disabled={!canGoNext} onPress={() => goToIndex(activeIndexRef.current + 1)} style={{ backgroundColor: theme.colors.surfaceRaised }} /> : null}
    </View>
  </Animated.View>
}

const styles = StyleSheet.create({
  viewer: { position: 'absolute', inset: 0, zIndex: 20, elevation: 20 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 2, elevation: 2 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pager: { flex: 1, width: '100%' },
  slide: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  slideFill: { flex: 1, width: '100%' },
  slideMedia: { width: '100%', height: '100%' },
  tapZone: { position: 'absolute', top: 0, bottom: 0, width: '25%' },
  tapZoneLeft: { left: 0 },
  tapZoneRight: { right: 0 },
  image: { width: '100%', height: '100%' },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, paddingTop: 8, zIndex: 2, elevation: 2 },
})
