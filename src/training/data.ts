// Trainingsplaner: Zugriff auf die lokale Datenbank (Bilder).
import { db, saveTrainingImage } from '../data/db'
import { useLive } from '../data/useLive'
import { scheduleSync } from '../data/sync'
import { t, type Lang } from '../i18n'

export const changed = () => scheduleSync(800)

/* ---------- Bilder ---------- */

/** Liefert die Bilddaten einer Grafik (aktualisiert sich nach dem Abgleich). */
export function useImage(id: string | null): string | null | undefined {
  return useLive(() => (id ? db.timages.get(id).then((r) => (r && !r.deleted ? r.data : null)) : Promise.resolve(null)), [id], undefined as string | null | undefined)
}

const MAX = 1400 // längste Seite in Pixeln – reicht für scharfen A4-Druck

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')) }
    img.src = url
  })
}

/** Verkleinert ein Bild und speichert es. Gibt die Bild-ID zurück. */
export async function storeImage(blob: Blob): Promise<string> {
  const img = await loadImage(blob)
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  // Zeichnungen sind als PNG oft kleiner und schärfer, Fotos als JPEG.
  const jpg = c.toDataURL('image/jpeg', 0.86)
  const png = c.toDataURL('image/png')
  const id = await saveTrainingImage(png.length < jpg.length * 1.15 ? png : jpg)
  changed()
  return id
}

export function blobFromPaste(e: React.ClipboardEvent | ClipboardEvent): File | null {
  const items = e.clipboardData?.items
  if (!items) return null
  for (const it of items) if (it.kind === 'file' && it.type.startsWith('image/')) return it.getAsFile()
  return null
}

export async function blobFromClipboard(lang: Lang): Promise<Blob> {
  if (!navigator.clipboard?.read) throw new Error(t('tr.noClipboard', lang))
  const items = await navigator.clipboard.read()
  for (const it of items) {
    const type = it.types.find((x) => x.startsWith('image/'))
    if (type) return it.getType(type)
  }
  throw new Error(t('tr.noImage', lang))
}
