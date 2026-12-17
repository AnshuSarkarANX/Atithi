import { AccessError } from './authorization.ts'

export async function photoExtension(file: File) {
  if (!file.size || file.size > 4194304) throw new AccessError(400, 'Choose a photo up to 4 MB.')
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const prefix = String.fromCharCode(...b)
  if (file.type === 'image/jpeg' && prefix.startsWith('\xff\xd8\xff')) return 'jpg'
  if (file.type === 'image/png' && prefix.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (file.type === 'image/webp' && prefix.startsWith('RIFF') && prefix.slice(8,12)==='WEBP') return 'webp'
  throw new AccessError(400, 'Choose a JPEG, PNG or WebP photo.')
}
