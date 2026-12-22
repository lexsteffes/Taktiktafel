// Export: Bild (PNG), Video (MP4) und GIF.
//
// Idee: Jedes Bild der Animation wird als Vektorgrafik (SVG) erzeugt, auf eine
// unsichtbare Zeichenfläche (Canvas) gemalt und dann zu PNG, Video oder GIF
// zusammengesetzt. Alles passiert direkt auf dem Gerät, ohne Server.

import { renderToStaticMarkup } from 'react-dom/server'
import barlowUrl from '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2?url'
import interUrl from '@fontsource/inter/files/inter-latin-700-normal.woff2?url'
import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import grassTexture from '../assets/grass.jpg'
import { Pitch } from '../pitch/Pitch'
import { BoardItem } from '../board/Objects'
import { frameAt, totalDuration, viewObjects } from '../anim/timeline'
import { byLayer, type BoardDoc, type BoardObject } from '../model'
import { frameOf } from '../pitch/Pitch'

type Layer = 'all' | 'background' | 'objects'

let grassData: string | null = null
async function grassAsData(): Promise<string> {
  if (grassData) return grassData
  if (grassTexture.startsWith('data:')) return (grassData = grassTexture)
  const blob = await (await fetch(grassTexture)).blob()
  grassData = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(blob) })
  return grassData
}

// Bildgröße: längste Seite = long; mit Ausschnitt dessen Seitenverhältnis
function sizeFor(doc: BoardDoc, long: number) {
  const c = doc.crop
  const { box } = frameOf(doc)
  const a = (box.w / box.h) * (c ? c.w / c.h : 1)
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
  return a >= 1 ? { w: long, h: even(long / a) } : { w: even(long * a), h: long }
}

// Schriften für Bilder: ein SVG-Bild sieht die Schriften der App nicht,
// darum werden sie einmal geladen und direkt ins Bild eingebettet.
let fontCss: Promise<string> | null = null
async function asDataUrl(url: string) {
  const blob = await (await fetch(url)).blob()
  return await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(blob) })
}
function embeddedFonts() {
  fontCss ??= Promise.all([asDataUrl(barlowUrl), asDataUrl(interUrl)])
    .then(([b, i]) => `@font-face{font-family:'Barlow Condensed';font-weight:700;src:url(${b}) format('woff2')}@font-face{font-family:Inter;font-weight:700;src:url(${i}) format('woff2')}`)
    .catch(() => '')
  return fontCss
}

async function svgString(doc: BoardDoc, objs: BoardObject[], layer: Layer, w: number, h: number) {
  let svg = renderToStaticMarkup(
    <Pitch view={doc.view} orientation={doc.orientation} direction={doc.direction} look={doc.look} zoom={doc.zoom} pan={doc.pan} area={doc.area} layer={layer}>
      {({ u, counter, ts }) => byLayer(objs.filter((o) => !o.hidden)).map((o) => (
        <BoardItem key={o.id} obj={o} k={doc.globalSize * ts} hu={u} counter={counter} selected={false} showHandles={false} onPointerDown={() => {}} />
      ))}
    </Pitch>,
  )
  svg = svg.replace('width="100%" height="100%"', `width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"`)
  // Linien, die am Bildschirm immer gleich dünn sind ("pitch-lines"), für das Bild
  // in eine feste Breite umrechnen – so wirken sie im Export wie auf dem Bildschirm
  const vbw = Number(svg.match(/viewBox="[^"]*?\s[^\s"]+\s([^\s"]+)\s/)?.[1] ?? 100)
  svg = svg.replace(/<[^>]*class="pitch-lines"[^>]*>/g, (tag) =>
    tag.replace(/stroke-width="([\d.]+)"/, (_m, v) => `stroke-width="${(Number(v) * vbw * (doc.crop?.w ?? 1) / 820).toFixed(4)}"`).replace(' class="pitch-lines"', ''))
  // Ausschnitt: nur den gewählten Teil des Bildes zeigen (bleibt Vektorgrafik, also scharf)
  const c = doc.crop
  if (c) svg = svg.replace(/viewBox="([^"]+)"/, (_m, vb: string) => {
    const [x, y, bw, bh] = vb.split(/\s+/).map(Number)
    return `viewBox="${x + c.x * bw} ${y + c.y * bh} ${c.w * bw} ${c.h * bh}"`
  })
  if (layer !== 'objects') svg = svg.split(grassTexture).join(await grassAsData())
  if (layer !== 'background') {
    const css = await embeddedFonts()
    if (css) svg = svg.replace(/(<svg[^>]*>)/, `$1<defs><style>${css}</style></defs>`)
  }
  return svg
}

function loadImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Schritt "Bild zeichnen" fehlgeschlagen (SVG ' + Math.round(svg.length / 1024) + ' KB)'))
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  })
}

function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! }
}

// Hintergrund einmal malen, danach pro Bild nur die Objekte darüber
type Resolver = (o: BoardObject) => BoardObject
const same: Resolver = (o) => o

async function makeRenderer(doc: BoardDoc, w: number, h: number, softGrass = false, rf: Resolver = same) {
  const bgImg = await loadImage(await svgString(doc, [], 'background', w, h))
  // Für GIF wird das Gras minimal weichgezeichnet: feines "Rauschen" lässt
  // GIF-Dateien sonst riesig werden und flimmern.
  const bgC = canvasOf(w, h)
  if (softGrass) bgC.ctx.filter = 'blur(0.9px)'
  bgC.ctx.drawImage(bgImg, 0, 0, w, h)
  const bg = bgC.c
  const { c, ctx } = canvasOf(w, h)
  return {
    canvas: c, ctx,
    async draw(objs: BoardObject[]) {
      const fg = await loadImage(await svgString(doc, objs.map(rf), 'objects', w, h))
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bg, 0, 0, w, h)
      ctx.drawImage(fg, 0, 0, w, h)
    },
  }
}

// ---------- Speichern / Teilen ----------
// Das Ergebnis eines Exports: die Datei. Gespeichert/geteilt wird erst, wenn man
// im Fenster auf "Teilen" oder "Herunterladen" tippt (das verlangen iPad und Browser).
export interface ExportResult { blob: Blob; filename: string }

export function canShareFile(r: ExportResult) {
  try { return !!navigator.canShare?.({ files: [new File([r.blob], r.filename, { type: r.blob.type })] }) } catch { return false }
}
export async function shareFile(r: ExportResult) {
  await navigator.share({ files: [new File([r.blob], r.filename, { type: r.blob.type })], title: r.filename.replace(/\.[^.]+$/, '') })
}
// Bild in die Zwischenablage (zum Einfügen in WhatsApp Web, Mail, Word …)
export function canCopyImage(r: ExportResult) {
  return r.blob.type === 'image/png' && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
}
export async function copyImage(r: ExportResult) {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': r.blob })])
}
export function downloadFile({ blob, filename }: ExportResult) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

const safeName = (title: string) => (title.trim() || 'Taktiktafel').replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, ' ').trim() || 'Taktiktafel'

// ---------- Qualität ----------
// Klein/Mittel: JPG mit weniger Pixeln (viel kleinere Datei), Hoch: PNG in voller Auflösung
export type Quality = 'low' | 'mid' | 'high'
const Q = {
  low:  { img: 1200, jpg: 0.8,  video: 960,  bitrate: 2_000_000, gif: 480, gifFps: 15 },
  mid:  { img: 1800, jpg: 0.86, video: 1280, bitrate: 3_500_000, gif: 600, gifFps: 18 },
  high: { img: 2400, jpg: 0,    video: 1500, bitrate: 6_000_000, gif: 720, gifFps: 20 },
}
let quality: Quality = ((): Quality => { try { const v = localStorage.getItem('taktiktafel.quality'); return v === 'low' || v === 'high' ? v : 'mid' } catch { return 'mid' } })()
export const getQuality = () => quality
export function setQuality(q: Quality) { quality = q; try { localStorage.setItem('taktiktafel.quality', q) } catch { /* egal */ } }

// Bild für den Export in der gewählten Qualität
export async function exportImage(doc: BoardDoc, step: number, title: string, rf: Resolver = same): Promise<ExportResult> {
  const q = Q[quality]
  if (!q.jpg) return exportPNG(doc, step, title, rf, q.img)
  const { w, h } = sizeFor(doc, q.img)
  const r = await makeRenderer(doc, w, h, true, rf)
  await r.draw(viewObjects(doc, step))
  const blob = await new Promise<Blob>((res, rej) => {
    try { r.canvas.toBlob((b) => (b ? res(b) : rej(new Error('Schritt "JPG erzeugen" lieferte kein Bild'))), 'image/jpeg', q.jpg) } catch (e) { rej(e) }
  })
  return { blob, filename: `${safeName(title)}.jpg` }
}

// ---------- PNG ----------
export async function exportPNG(doc: BoardDoc, step: number, title: string, rf: Resolver = same, long = 2400): Promise<ExportResult> {
  const { w, h } = sizeFor(doc, long)
  const r = await makeRenderer(doc, w, h, false, rf)
  await r.draw(viewObjects(doc, step))
  const blob = await new Promise<Blob>((res, rej) => {
    try { r.canvas.toBlob((b) => (b ? res(b) : rej(new Error('Schritt "PNG erzeugen" lieferte kein Bild'))), 'image/png') } catch (e) { rej(e) }
  })
  return { blob, filename: `${safeName(title)}.png` }
}

// ---------- Video (MP4) ----------

export function canExportVideo() {
  return typeof window.VideoEncoder !== 'undefined' || (typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype)
}

// Video: zuerst der schnelle Weg (WebCodecs). Klappt der im Browser nicht (z. B. Firefox,
// manche Safari-Versionen), wird die Animation in Echtzeit "abgefilmt" (MediaRecorder).
export async function exportVideo(doc: BoardDoc, title: string, onProgress: (p: number) => void, rf: Resolver = same): Promise<ExportResult> {
  if (typeof window.VideoEncoder !== 'undefined') {
    try { return await exportVideoFast(doc, title, onProgress, rf) } catch (e) { console.warn('WebCodecs-Video fehlgeschlagen, nehme Echtzeit-Aufnahme', e) }
  }
  if (typeof MediaRecorder === 'undefined') throw new Error('video-unsupported')
  return exportVideoRealtime(doc, title, onProgress, rf)
}

async function exportVideoRealtime(doc: BoardDoc, title: string, onProgress: (p: number) => void, rf: Resolver): Promise<ExportResult> {
  const fps = 25
  const { w, h } = sizeFor(doc, Math.min(1280, Q[quality].video))
  const speed = doc.speed ?? 1
  const dur = totalDuration(doc, speed) + 0.6
  const frames = Math.ceil(dur * fps)
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  const mime = types.find((t) => MediaRecorder.isTypeSupported(t))
  if (!mime) throw new Error('video-unsupported')
  const r = await makeRenderer(doc, w, h, false, rf)
  await r.draw(frameAt(doc, 0, speed))
  const stream = (r.canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(fps)
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Q[quality].bitrate })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const stopped = new Promise<void>((res) => { rec.onstop = () => res() })
  rec.start(200)
  const start = performance.now()
  for (let f = 0; f < frames; f++) {
    await r.draw(frameAt(doc, f / fps, speed))
    const wait = start + (f + 1) * (1000 / fps) - performance.now()
    if (wait > 0) await new Promise((res) => setTimeout(res, wait))
    onProgress((f + 1) / frames)
  }
  await new Promise((res) => setTimeout(res, 250))
  rec.stop()
  await stopped
  stream.getTracks().forEach((t) => t.stop())
  const type = mime.split(';')[0]
  return { blob: new Blob(chunks, { type }), filename: `${safeName(title)}.${type === 'video/mp4' ? 'mp4' : 'webm'}` }
}

async function exportVideoFast(doc: BoardDoc, title: string, onProgress: (p: number) => void, rf: Resolver): Promise<ExportResult> {
  const fps = 30
  const { w, h } = sizeFor(doc, Q[quality].video)
  const speed = doc.speed ?? 1
  const dur = totalDuration(doc, speed) + 0.6
  const frames = Math.ceil(dur * fps)

  const codecs = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f']
  let codec = ''
  for (const c of codecs) {
    const ok = await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: Q[quality].bitrate, framerate: fps })
    if (ok.supported) { codec = c; break }
  }
  if (!codec) throw new Error('video-unsupported')

  const target = new ArrayBufferTarget()
  const muxer = new Muxer({ target, video: { codec: 'avc', width: w, height: h }, fastStart: 'in-memory' })
  let failure: unknown = null
  let gotConfig = false
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      if (failure) return
      // Manche Browser liefern die nötigen Video-Infos nicht mit -> anderer Weg
      if (!gotConfig && !meta?.decoderConfig) { failure = new Error('no-decoder-config'); return }
      gotConfig = true
      try { muxer.addVideoChunk(chunk, meta) } catch (e) { failure = e }
    },
    error: (e) => { failure = e },
  })
  enc.configure({ codec, width: w, height: h, bitrate: Q[quality].bitrate, framerate: fps })

  const r = await makeRenderer(doc, w, h, false, rf)
  for (let f = 0; f < frames; f++) {
    if (failure) throw failure
    await r.draw(frameAt(doc, f / fps, speed))
    const frame = new VideoFrame(r.canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) })
    enc.encode(frame, { keyFrame: f % 60 === 0 })
    frame.close()
    if (enc.encodeQueueSize > 8) await new Promise((res) => enc.addEventListener('dequeue', res, { once: true }))
    onProgress((f + 1) / frames)
  }
  await enc.flush()
  if (failure) throw failure
  muxer.finalize()
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), filename: `${safeName(title)}.mp4` }
}

// ---------- GIF ----------
export async function exportGIF(doc: BoardDoc, title: string, onProgress: (p: number) => void, rf: Resolver = same): Promise<ExportResult> {
  const fps = Q[quality].gifFps // Bilder pro Sekunde
  const { w, h } = sizeFor(doc, Q[quality].gif)
  const speed = doc.speed ?? 1
  const dur = totalDuration(doc, speed) + 0.6
  const frames = Math.ceil(dur * fps)
  const gif = GIFEncoder()
  const r = await makeRenderer(doc, w, h, true, rf)
  // Eine gemeinsame Farbpalette für alle Bilder (aus Anfang und Ende) -> kein Farbflimmern
  await r.draw(frameAt(doc, 0, speed))
  const a = r.ctx.getImageData(0, 0, w, h).data
  await r.draw(frameAt(doc, dur, speed))
  const b = r.ctx.getImageData(0, 0, w, h).data
  const sample = new Uint8ClampedArray(a.length + b.length)
  sample.set(a); sample.set(b, a.length)
  const palette = quantize(sample, 256)
  for (let f = 0; f < frames; f++) {
    await r.draw(frameAt(doc, f / fps, speed))
    const data = r.ctx.getImageData(0, 0, w, h).data
    gif.writeFrame(applyPalette(data, palette), w, h, { palette: f === 0 ? palette : undefined, delay: Math.round(1000 / fps), repeat: doc.loop === false ? -1 : 0 })
    onProgress((f + 1) / frames)
    if (f % 4 === 0) await new Promise((res) => setTimeout(res, 0))
  }
  gif.finish()
  return { blob: new Blob([gif.bytes() as BlobPart], { type: 'image/gif' }), filename: `${safeName(title)}.gif` }
}
