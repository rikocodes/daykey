const SIZE = 256
const MAX_BYTES = 25 * 1024 * 1024

/** Center-crops an image file to a 256 px square and returns it as a WebP data URL. */
export async function fileToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size > MAX_BYTES) throw new Error('unreadable')
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(file)
  } catch {
    throw new Error('unreadable')
  }
  const side = Math.min(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  bmp.close()
  return canvas.toDataURL('image/webp', 0.9)
}

export const AVATAR_ERROR = 'That file isn’t an image Daykey can read. Try a JPG, PNG or WebP under 25 MB.'
