// A4-Trainingsplan: baut 1–2 Seiten und verkleinert bei Bedarf automatisch
// (zuerst die Grafiken, dann die Schrift), damit alles auf ein Blatt passt.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { db, type PlayerRow } from '../data/db'
import { t, type Lang, type TextKey } from '../i18n'
import { catOf } from './data'
import { addMinutes, attCounts, fmtDate, isEmptyHtml, POS_GROUPS, posGroup, sanitize, sortPlayers, timeRanges, totalMin, type Cat, type TrainingData } from './model'
import { Icon } from './ui'

const MM = 96 / 25.4
const CONTENT_H = (297 - 2 * 10 - 6) * MM   // Seitenhöhe minus Ränder und Fußzeile
const GAP = 3.2 * MM
// [Schrift, Grafik]
const DENSITIES: [number, number][] = [[1, 1], [1, 0.85], [0.96, 0.74], [0.93, 0.64], [0.9, 0.55], [0.87, 0.48], [0.84, 0.42], [0.8, 0.37], [0.76, 0.33], [0.72, 0.3], [0.68, 0.27]]
const vars = ([d, di]: [number, number]) => ({ '--d': d, '--di': di, '--dic': 0.45 + 0.55 * di } as React.CSSProperties)

interface Props { training: TrainingData; teamName: string; players: PlayerRow[]; cats: Cat[]; lang: Lang; onClose: () => void }

export function PrintPreview({ training: tr, teamName, players, cats, lang, onClose }: Props) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  const [images, setImages] = useState<Record<string, string> | null>(null)
  const [layout, setLayout] = useState<{ pages: number[][]; density: [number, number] } | null>(null)
  const [scale, setScale] = useState(1)
  const measure = useRef<HTMLDivElement>(null)

  // Bilder laden
  useEffect(() => {
    const ids = tr.exercises.map((e) => e.img).filter((x): x is string => !!x)
    db.timages.bulkGet(ids).then((rows) => {
      const m: Record<string, string> = {}
      rows.forEach((r) => { if (r && !r.deleted) m[r.id] = r.data })
      setImages(m)
    })
  }, [tr])

  // Seitenansicht an die Bildschirmbreite anpassen, Druckformat setzen
  useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - 24) / (210 * MM)))
    fit()
    window.addEventListener('resize', fit)
    const style = document.createElement('style')
    style.textContent = '@page { size: A4 portrait; margin: 0; }'
    document.head.appendChild(style)
    document.body.classList.add('printing', 'tp-previewing')
    const old = document.title
    document.title = `${T('tr.plan')} ${tr.date} ${teamName}`.trim()
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('resize', fit)
      style.remove()
      document.body.classList.remove('printing', 'tp-previewing')
      document.title = old
      document.removeEventListener('keydown', key)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const blocks = images ? buildBlocks(tr, teamName, players, cats, images, lang) : []

  // Messen und auf Seiten verteilen
  useLayoutEffect(() => {
    if (!images || layout || !measure.current) return
    const root = measure.current
    let cancelled = false
    ;(async () => {
      await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {})))
      if (document.fonts?.ready) await document.fonts.ready
      if (cancelled) return
      let pages: number[][] = [[]]
      let density = DENSITIES[0]
      const els = [...root.children] as HTMLElement[]
      for (density of DENSITIES) {
        Object.entries(vars(density)).forEach(([k, v]) => root.style.setProperty(k, String(v)))
        const hs = els.map((e) => e.getBoundingClientRect().height)
        pages = [[]]
        let used = 0
        hs.forEach((h, i) => {
          const cur = pages[pages.length - 1]
          const need = (cur.length ? GAP : 0) + h
          if (used + need > CONTENT_H && cur.length) { pages.push([i]); used = h } else { cur.push(i); used += need }
        })
        if (pages.length <= 2 && hs.every((h) => h <= CONTENT_H)) break
      }
      setLayout({ pages, density })
    })()
    return () => { cancelled = true }
  }, [images, layout, blocks.length])

  const shrunk = layout && (layout.density[0] < 1 || layout.density[1] < 1)
  const info = !layout ? T('tr.creating')
    : layout.pages.length > 2 ? T('tr.tooLong', { n: layout.pages.length })
    : (layout.pages.length === 2 ? T('tr.pages2') : T('tr.pages1')) + (shrunk ? ' · ' + T('tr.shrunk') : '')

  const footer = (n: number, m: number) => (
    <div className="ps-footer">
      <span>{[teamName, fmtDate(tr.date, lang), tr.focus].filter(Boolean).join(' · ')}</span>
      <span>{T('tr.pageOf', { n, m })}</span>
    </div>
  )

  return createPortal(
    <div className="tp-print">
      <div className="tp-pv-bar">
        <button type="button" className="tp-btn ghost" onClick={onClose}><Icon name="back" />{T('tr.back')}</button>
        <span className={'tp-pv-info' + (layout && layout.pages.length > 2 ? ' warn' : '')}>{info}</span>
        <button type="button" className="tp-btn light" disabled={!layout} onClick={() => window.print()}><Icon name="printer" />{T('tr.print')}</button>
      </div>
      <div className="tp-pv-pages">
        {!layout && <div className="ps-measure" ref={measure}>{blocks}</div>}
        {layout && layout.pages.map((idx, i) => (
          <div key={i} className="ps-sheet" style={{ ...vars(layout.density), zoom: scale } as React.CSSProperties}>
            <div className="ps-content">{idx.map((j) => blocks[j])}</div>
            {footer(i + 1, layout.pages.length)}
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}

function buildBlocks(tr: TrainingData, teamName: string, players: PlayerRow[], cats: Cat[], images: Record<string, string>, lang: Lang) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  const mins = totalMin(tr)
  const c = attCounts(tr, players)
  const ranges = timeRanges(tr)
  const out: React.ReactNode[] = []
  const cell = (label: string, value: string) => (
    <div className="ps-cell"><div className="ps-label">{label}</div><div className="ps-value">{value || '–'}</div></div>
  )

  out.push(
    <div key="head" className="ps-block ps-header">
      <div className="ps-head-top">
        <div>
          <div className="ps-kicker">{[T('tr.plan'), teamName].filter(Boolean).join('  ·  ')}</div>
          <div className="ps-date">{fmtDate(tr.date, lang)}</div>
        </div>
        {tr.focus && <div className="ps-focus"><div className="ps-label">{T('tr.focus').split('/')[0].trim()}</div><div>{tr.focus}</div></div>}
      </div>
      <div className="ps-cells">
        {cell(T('tr.time'), tr.start ? `${tr.start}–${addMinutes(tr.start, mins)}` : '')}
        {cell(T('tr.duration'), T('tr.minutes', { n: mins }))}
        {cell(T('tr.place').split('/')[0].trim(), tr.place)}
        {cell(T('tr.exShort'), String(tr.exercises.length))}
        {cell(T('tr.present'), `${c.yes} / ${c.total}`)}
      </div>
      {tr.notes.trim() && <div className="ps-notes">{tr.notes}</div>}
    </div>,
  )

  if (tr.exercises.length && mins) {
    out.push(
      <div key="tl" className="ps-block ps-timeline">
        {tr.exercises.map((e, i) => {
          const cat = catOf(cats, e.cat, lang)
          return (
            <div key={e.id} className="ps-tl-seg" style={{ flex: `${Math.max(Number(e.dur) || 0, 1)} 1 0`, '--c': cat.color } as React.CSSProperties}>
              <div className="ps-tl-bar" />
              <div className="ps-tl-lbl"><b>{String(i + 1).padStart(2, '0')}</b> {ranges[i].split('–')[0]}<br /><span>{cat.name} · {Number(e.dur) || 0}'</span></div>
            </div>
          )
        })}
      </div>,
    )
  }

  tr.exercises.forEach((e, i) => {
    const cat = catOf(cats, e.cat, lang)
    const img = e.img ? images[e.img] : null
    const hasDesc = !isEmptyHtml(e.desc)
    out.push(
      <div key={e.id} className="ps-block ps-ex" style={{ '--c': cat.color } as React.CSSProperties}>
        <div className="ps-ex-head">
          <span className="ps-num">{String(i + 1).padStart(2, '0')}</span>
          <span className="ps-title">{e.title || T('tr.exN', { n: i + 1 })}</span>
          <span className="ps-cat"><i />{cat.name}</span>
          <span className="ps-time">{ranges[i] ? ranges[i] + ' · ' : ''}<b>{T('tr.minutes', { n: Number(e.dur) || 0 })}</b></span>
        </div>
        {(e.img || hasDesc) && (
          <div className={'ps-ex-body' + (e.img ? '' : ' noimg') + (hasDesc ? '' : ' nodesc')}>
            {e.img && <div className={'ps-img' + (img ? '' : ' missing')}>{img && <img src={img} alt="" />}</div>}
            {hasDesc && <div className="ps-desc" dangerouslySetInnerHTML={{ __html: sanitize(e.desc) }} />}
          </div>
        )}
      </div>,
    )
  })

  if (players.length) {
    const sorted = sortPlayers(players)
    const SYM = { yes: '✓', no: '✕', maybe: '?', '': '–' } as const
    out.push(
      <div key="att" className="ps-block ps-att">
        <div className="ps-att-title">
          {T('tr.attendance')}
          <span className="ps-att-sum">
            <span className="yes">{T('tr.countYes', { n: c.yes })}</span>
            <span className="no">{T('tr.countNo', { n: c.no })}</span>
            {c.maybe > 0 && <span className="maybe">{T('tr.countMaybe', { n: c.maybe })}</span>}
            {c.none > 0 && <span className="none">{T('tr.countOpen', { n: c.none })}</span>}
            <span className="total">{T('tr.countTotal', { n: c.total })}</span>
          </span>
        </div>
        <div className="ps-att-grid">
          {POS_GROUPS.map((g) => {
            const list = sorted.filter((p) => posGroup(p.position) === g)
            if (!list.length) return null
            return (
              <div key={g}>
                <div className="ps-att-pos">{T(`tr.pos.${g}` as TextKey)}<span>{list.filter((p) => tr.att[p.id]?.s === 'yes').length}/{list.length}</span></div>
                {list.map((p) => {
                  const a = tr.att[p.id] ?? { s: '' }
                  const s = a.s || ''
                  return (
                    <div key={p.id} className={'ps-att-row st-' + (s || 'none')}>
                      <span className="ps-att-sym">{SYM[s]}</span>
                      <span className="ps-att-name">{p.number != null && <small>{p.number} </small>}{p.name}</span>
                      {a.r && s !== 'yes' && <span className="ps-att-reason">{a.r}</span>}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>,
    )
  }
  return out
}
