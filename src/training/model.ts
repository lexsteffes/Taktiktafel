// Trainingsplaner: So sieht ein Training im Speicher aus.
// Ein Training gehört zu einer Mannschaft und hat 5–6 Übungen,
// dazu die Anwesenheit der Spielerinnen.

import type { PlayerRow } from '../data/db'
import type { TextKey } from '../i18n'

export interface Exercise {
  id: string
  title: string
  cat: string          // Kategorie (eingebaut, z. B. "warmup", oder ID einer eigenen)
  dur: number          // Dauer in Minuten
  img: string | null   // ID der Grafik (Tabelle training_images)
  desc: string         // Beschreibung (einfaches HTML: fett, kursiv, Listen)
}

export type AttStatus = '' | 'yes' | 'no' | 'maybe'
export interface Attendance { s: AttStatus; r?: string }

export interface TrainingData {
  date: string         // JJJJ-MM-TT
  start: string        // HH:MM
  place: string
  focus: string
  notes: string
  exercises: Exercise[]
  att: Record<string, Attendance>   // Spielerin-ID -> Rückmeldung
}

export interface CategoryData { name: string; color: string; order: number }

export const EMPTY_TRAINING: TrainingData = { date: '', start: '18:00', place: '', focus: '', notes: '', exercises: [], att: {} }

// Eingebaute Kategorien (Namen kommen aus den Übersetzungen)
export const BUILTIN_CATS: { id: string; color: string; key: TextKey }[] = [
  { id: 'warmup', color: '#F59E0B', key: 'tr.cat.warmup' },
  { id: 'koord', color: '#8B5CF6', key: 'tr.cat.koord' },
  { id: 'technik', color: '#0EA5E9', key: 'tr.cat.technik' },
  { id: 'spielform', color: '#16A34A', key: 'tr.cat.spielform' },
  { id: 'taktik', color: '#2563EB', key: 'tr.cat.taktik' },
  { id: 'abschluss', color: '#DC2626', key: 'tr.cat.abschluss' },
  { id: 'athletik', color: '#DB2777', key: 'tr.cat.athletik' },
  { id: 'cooldown', color: '#64748B', key: 'tr.cat.cooldown' },
]
export const CAT_PALETTE = ['#0D9488', '#DB2777', '#CA8A04', '#4F46E5', '#EA580C', '#059669', '#7C3AED', '#0284C7']

export interface Cat { id: string; name: string; color: string; builtin: boolean }

export const uid = () => crypto.randomUUID()

export function totalMin(t: TrainingData) {
  return t.exercises.reduce((s, e) => s + (Number(e.dur) || 0), 0)
}

export function addMinutes(hhmm: string, min: number) {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  let x = h * 60 + m + min
  x = ((x % 1440) + 1440) % 1440
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
}

/** Start- und Endzeit jeder Übung */
export function timeRanges(t: TrainingData): string[] {
  let clock = t.start
  return t.exercises.map((e) => {
    if (!clock) return ''
    const from = clock
    clock = addMinutes(clock, Number(e.dur) || 0)
    return `${from}–${clock}`
  })
}

export function isoToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function parseIso(iso: string) {
  const [y, m, d] = (iso || '').split('-').map(Number)
  return y ? new Date(y, m - 1, d) : null
}

const LOCALE = { de: 'de-DE', fr: 'fr-FR', en: 'en-GB' } as const
export function fmtDate(iso: string, lang: keyof typeof LOCALE, long = true) {
  const d = parseIso(iso)
  if (!d) return '–'
  return d.toLocaleDateString(LOCALE[lang], long
    ? { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }
    : { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}
export const localeOf = (lang: keyof typeof LOCALE) => LOCALE[lang]

// Positionen sind im Kader frei geschrieben ("TW", "IV", "6er", "Sturm" …).
// Für die Anwesenheitsliste werden sie in vier Gruppen sortiert.
export type PosGroup = 'TW' | 'DEF' | 'MID' | 'ATT' | 'OTHER'
export const POS_GROUPS: PosGroup[] = ['TW', 'DEF', 'MID', 'ATT', 'OTHER']
export function posGroup(position: string | null): PosGroup {
  const p = (position ?? '').trim().toLowerCase().replace(/[^a-zäöüéèà0-9]/g, '')
  if (!p) return 'OTHER'
  if (/^(tw|gk|g|tor|torh|torhüterin|torwart|goal|goalkeeper|keeper|gardienne|gardien|gb)/.test(p)) return 'TW'
  if (/^(iv|lv|rv|av|ver|vert|abw|def|d|cb|lb|rb|wb|lwb|rwb|libero|dc|dg|dd|défense|defense|verteidigung|verteidigerin|arrière)/.test(p)) return 'DEF'
  if (/^(st|lf|rf|la|ra|f|a|fw|cf|lw|rw|stürmerin|sturm|angriff|att|attaque|attaquante|ailière|ail|bu|ag|ad)/.test(p)) return 'ATT'
  if (/^(mf|zm|dm|om|lm|rm|m|cm|am|6|8|10|mittelfeld|mil|milieu|mdc|moc|mc|mg|md)/.test(p)) return 'MID'
  return 'OTHER'
}

export function sortPlayers(players: PlayerRow[]) {
  return [...players].sort((a, b) =>
    POS_GROUPS.indexOf(posGroup(a.position)) - POS_GROUPS.indexOf(posGroup(b.position)) ||
    (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name))
}

export function attCounts(t: TrainingData, players: PlayerRow[]) {
  const c = { yes: 0, no: 0, maybe: 0, none: 0, total: players.length }
  for (const p of players) {
    const s = t.att[p.id]?.s ?? ''
    if (s === 'yes') c.yes++
    else if (s === 'no') c.no++
    else if (s === 'maybe') c.maybe++
    else c.none++
  }
  return c
}

/** Erlaubt nur einfache Formatierung (fett, kursiv, Listen, Absätze). */
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'P', 'BR', 'DIV'])
export function sanitize(html: string) {
  const tpl = document.createElement('template')
  tpl.innerHTML = html || ''
  const walk = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1) {
        const el = child as Element
        walk(el)
        if (!ALLOWED.has(el.tagName)) el.replaceWith(...el.childNodes)
        else for (const a of [...el.attributes]) el.removeAttribute(a.name)
      } else if (child.nodeType !== 3) child.remove()
    }
  }
  walk(tpl.content)
  return tpl.innerHTML
}
export const isEmptyHtml = (html: string) => !String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|​/g, '').trim()
