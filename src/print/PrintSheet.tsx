// Drucken / PDF: mehrere Grafiken auf einer A4-Seite.
// Die Grafiken werden als Bilder erzeugt, auf Seiten verteilt und dann
// öffnet sich der Druckdialog des Geräts (dort "Als PDF sichern" wählen).
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { BoardRow } from '../data/db'
import type { BoardObject } from '../model'
import { EMPTY_DOC } from '../model'
import { exportPNG } from '../export/exporter'
import { frameOf } from '../pitch/Pitch'
import { t, type Lang } from '../i18n'

export type PerPage = 1 | 2 | 4 | 6
interface Item { url: string; caption: string; portrait: boolean }

export function usePrint(lang: Lang) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [perPage, setPerPage] = useState<PerPage>(4)
  const [progress, setProgress] = useState<number | null>(null)

  const start = async (boards: BoardRow[], per: PerPage, allSteps: boolean, white: boolean, rf: (o: BoardObject) => BoardObject) => {
    setPerPage(per); setProgress(0)
    const jobs: { b: BoardRow; step: number; caption: string }[] = []
    for (const b of boards) {
      const title = b.title || t('label.untitled', lang)
      const n = b.data.steps?.length ?? 0
      if (allSteps && n > 1) for (let i = 0; i < n; i++) jobs.push({ b, step: i, caption: `${title} · ${t('print.step', lang)} ${i + 1}` })
      else jobs.push({ b, step: 0, caption: title })
    }
    const out: Item[] = []
    const long = per === 1 ? 2400 : 1500
    for (let i = 0; i < jobs.length; i++) {
      const { b, step, caption } = jobs[i]
      const doc = { ...EMPTY_DOC, ...b.data, ...(white ? { look: 'white' as const } : {}) }
      const r = await exportPNG(doc, step, caption, rf, long)
      out.push({ url: URL.createObjectURL(r.blob), caption, portrait: (() => { const { box } = frameOf(doc); return box.h > box.w })() })
      setProgress((i + 1) / jobs.length)
    }
    setProgress(null)
    setItems(out)
  }

  const done = () => {
    items?.forEach((i) => URL.revokeObjectURL(i.url))
    setItems(null)
  }

  const sheet = items ? <PrintArea items={items} perPage={perPage} onDone={done} /> : null
  return { start, sheet, progress }
}

function PrintArea({ items, perPage, onDone }: { items: Item[]; perPage: PerPage; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // 1 und 4 pro Seite: Querformat, 2 und 6: Hochformat
  const landscape = perPage === 1 || perPage === 4
  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 10mm; }`
    document.head.appendChild(style)
    document.body.classList.add('printing')
    const imgs = Array.from(ref.current?.querySelectorAll('img') ?? [])
    Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = () => r(null) })))).then(() => {
      setTimeout(() => {
        const after = () => { window.removeEventListener('afterprint', after); onDone() }
        window.addEventListener('afterprint', after)
        window.print()
        // Manche Geräte melden "afterprint" nicht zuverlässig – dann nach Rückkehr aufräumen
        setTimeout(() => window.addEventListener('focus', after, { once: true }), 500)
      }, 150)
    })
    return () => { style.remove(); document.body.classList.remove('printing') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const pages: Item[][] = []
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage))
  return createPortal(
    <div className={`print-area per-${perPage} ${landscape ? 'land' : 'port'}`} ref={ref}>
      {pages.map((pg, i) => (
        <section className="print-page" key={i}>
          {pg.map((it, j) => (
            <figure key={j}>
              <div className="print-img"><img src={it.url} alt="" /></div>
              <figcaption>{it.caption}</figcaption>
            </figure>
          ))}
        </section>
      ))}
    </div>,
    document.body,
  )
}
