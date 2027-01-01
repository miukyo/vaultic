import jsQR from 'jsqr'

interface DetectedBarcode {
  rawValue?: string
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>
}

type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike

function getBarcodeDetector(): BarcodeDetectorLike | null {
  const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
  if (!ctor) return null
  try {
    return new ctor({ formats: ['qr_code'] })
  } catch {
    return null
  }
}

export async function decodeQrFromImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose a PNG, JPEG, or WebP screenshot containing a QR code.')
  }

  const bitmap = await createImageBitmap(file)
  try {
    const detector = getBarcodeDetector()
    if (detector) {
      try {
        const results = await detector.detect(bitmap)
        const hit = results.find((r) => r.rawValue && r.rawValue.trim().length > 0)
        if (hit?.rawValue) return hit.rawValue
      } catch {
        // Fall through to jsQR if native detection fails on this image.
      }
    }

    const scales = [1, 0.75, 0.5]
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas 2D context is unavailable.')

    for (const scale of scales) {
      const maxDim = 1600
      const baseScale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
      const w = Math.max(1, Math.round(bitmap.width * baseScale * scale))
      const h = Math.max(1, Math.round(bitmap.height * baseScale * scale))
      canvas.width = w
      canvas.height = h
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      const imgData = ctx.getImageData(0, 0, w, h)
      const code = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' })
      if (code?.data) return code.data
    }

    throw new Error('No QR code found in this image. Try a clearer crop of the QR code.')
  } finally {
    bitmap.close()
  }
}

export function decodeQrFromVideoFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
): string | null {
  if (video.readyState < video.HAVE_ENOUGH_DATA) return null
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return null

  const maxDim = 960
  const scale = Math.min(1, maxDim / Math.max(vw, vh))
  const w = Math.round(vw * scale)
  const h = Math.round(vh * scale)

  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h

  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  ctx.drawImage(video, 0, 0, w, h)
  const imgData = ctx.getImageData(0, 0, w, h)
  const code = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' })
  return code?.data ?? null
}
