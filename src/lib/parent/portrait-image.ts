// A picture for a student (/portrait/), looked at in the browser before it is handed in: the school's own checks, with
// the same numbers and in the same order, and the picture as the school will cut it, for the preview. It only saves the
// parent a wait: the school looks again, and its word is the one that counts.
//
// - What the file is goes by its bytes, not its name: a PNG or a WebP, still, no side over 4096 pixels. That is read
//   from its headers chunk by chunk, before anything is decoded; a picture's own notes may hold any letters.
// - Of each pixel only how opaque it is counts, 0 to 255: 0 is clear; 128 and more is the figure.
// - The figure is cut out to its edges, with no margin; anything fainter outside them goes.
// - A PNG that says it is turned is turned first, a WebP is not, as the browser shows them.

export const MAX_BYTES = 5 * 1024 * 1024
export const MAX_SIDE = 4096
export const MIN_HEIGHT = 400

/** Why a picture will not do: `size` and `unreadable` are only the page's; the rest are the school's own `reason`s. */
export type Reason = 'format' | 'animated' | 'broken' | 'dimensions' | 'too_short' | 'too_wide' | 'not_transparent' | 'empty'
export type Fault = Reason | 'size' | 'unreadable'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

const PNG = [137, 80, 78, 71, 13, 10, 26, 10]
const letters = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4))

/** What the file's headers say: its size in pixels, or why it will not do. */
export function readHeader(b: Uint8Array): { width: number; height: number } | Reason {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let size: { width: number; height: number }
  if (b.length >= 33 && PNG.every((v, i) => b[i] === v)) {
    if (letters(b, 12) !== 'IHDR') return 'broken'
    for (let at = 8; at + 8 <= b.length; at += 12 + view.getUint32(at)) {
      const type = letters(b, at + 4)
      if (type === 'acTL') return 'animated'
      if (type === 'IDAT') break
    }
    size = { width: view.getUint32(16), height: view.getUint32(20) }
  } else if (b.length >= 30 && letters(b, 0) === 'RIFF' && letters(b, 8) === 'WEBP') {
    const type = letters(b, 12)
    if (type === 'VP8X') {
      if (b[20] & 2) return 'animated'
      const side = (at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + 1
      size = { width: side(24), height: side(27) }
    } else if (type === 'VP8L') {
      const bits = view.getUint32(21, true)
      size = { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    } else if (type === 'VP8 ') size = { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
    else return 'broken'
  } else return 'format'
  return size.width > MAX_SIDE || size.height > MAX_SIDE ? 'dimensions' : size
}

/** Goes over a picture's pixels some rows at a time, and then says where the figure is, or why it will not do. */
export function scanner(width: number, height: number) {
  let clear = 0
  let top = -1
  let bottom = -1
  let left = width
  let right = -1
  const corners: number[] = []
  return {
    /** The next rows: four numbers a pixel (`y`: the first of them). */
    add(y: number, rgba: Uint8ClampedArray | Uint8Array): void {
      const rows = rgba.length / 4 / width
      for (let row = 0; row < rows; row++) {
        const start = row * width * 4 + 3
        const at = y + row
        if (at === 0 || at === height - 1) corners.push(rgba[start], rgba[start + (width - 1) * 4])
        for (let x = 0; x < width; x++) {
          const alpha = rgba[start + x * 4]
          if (alpha === 0) clear++
          else if (alpha >= 128) {
            if (top < 0) top = at
            bottom = at
            if (x < left) left = x
            if (x > right) right = x
          }
        }
      }
    },
    done(): Box | Reason {
      if (corners.some((alpha) => alpha !== 0) || clear * 10 < width * height) return 'not_transparent'
      if (top < 0) return 'empty'
      const box = { left, top, width: right - left + 1, height: bottom - top + 1 }
      if (box.height < MIN_HEIGHT) return 'too_short'
      return box.width * 10 > box.height * 12 ? 'too_wide' : box
    },
  }
}

export interface Picture {
  /** The file as it was read: handed in from here, so that trying again sends the very same bytes. */
  file: Blob
  /** The same for the same bytes, whatever the file is called. */
  hash: string
  /** The picture as the group photo will show it, `height` pixels high at most, on a canvas of its own. */
  draw(height: number): HTMLCanvasElement
  /** Whether the browser let the page look at the pixels: when not, `draw` shows all of it and the school will say. */
  looked: boolean
  /** Gives the memory back; nothing can be drawn after. */
  close(): void
}

const canvasOf = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height })

/** Some browsers answer a page that reads a canvas with made-up pixels, against tracking; then they say nothing. */
function pixelsAreTrue(): boolean {
  const c = canvasOf(16, 16).getContext('2d', { willReadFrequently: true })
  if (!c) return false
  const said = c.createImageData(16, 16)
  for (let i = 0; i < 256; i++) said.data[i * 4 + 3] = i
  c.putImageData(said, 0, 0)
  const read = c.getImageData(0, 0, 16, 16).data
  return read.every((v, i) => i % 4 !== 3 || v === (i - 3) / 4)
}

const breath = () => new Promise((r) => setTimeout(r))
const ROWS = 512

/** Looks at a file the parent chose: the picture, or why it will not do. Never throws. */
export async function lookAt(file: File): Promise<Picture | Fault> {
  if (file.size > MAX_BYTES) return 'size'
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    return 'unreadable'
  }
  const header = readHeader(new Uint8Array(bytes))
  if (typeof header === 'string') return header
  const kept = new Blob([bytes])
  let image: ImageBitmap
  try {
    image = await createImageBitmap(kept)
  } catch {
    return 'broken'
  }
  const { width, height } = image
  let box: Box = { left: 0, top: 0, width, height }
  const looked = pixelsAreTrue()
  if (looked) {
    const scan = scanner(width, height)
    const c = canvasOf(width, Math.min(ROWS, height)).getContext('2d', { willReadFrequently: true })!
    // In place of what was there, not over it.
    c.globalCompositeOperation = 'copy'
    for (let y = 0; y < height; y += ROWS) {
      c.drawImage(image, 0, -y)
      scan.add(y, c.getImageData(0, 0, width, Math.min(ROWS, height - y)).data)
      // The page stays alive while a big picture is gone over.
      await breath()
    }
    const found = scan.done()
    if (typeof found === 'string') {
      image.close()
      return found
    }
    box = found
  }
  return {
    file: kept,
    hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((v) => v.toString(16).padStart(2, '0')).join(''),
    looked,
    draw(most) {
      const scale = Math.min(1, most / box.height)
      const canvas = canvasOf(Math.max(1, Math.round(box.width * scale)), Math.max(1, Math.round(box.height * scale)))
      const c = canvas.getContext('2d')!
      c.imageSmoothingQuality = 'high'
      c.drawImage(image, box.left, box.top, box.width, box.height, 0, 0, canvas.width, canvas.height)
      return canvas
    },
    close: () => image.close(),
  }
}
