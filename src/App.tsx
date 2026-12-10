// Etappe 1: Spielfeld mit allen Ansichten, Ausrichtungen und Darstellungen.
// Noch ohne Spielerinnen – die kommen in der nächsten Etappe.

import { useState } from 'react'
import { Pitch, LOOKS, type LookId, type Orientation } from './pitch/Pitch'
import type { ViewId } from './pitch/geometry'
import { t, type Lang, type TextKey } from './i18n'

const VIEWS: ViewId[] = ['full', 'half', 'third', 'box', 'wing', 'free', 'small']
const LOOK_IDS = Object.keys(LOOKS) as LookId[]

export default function App() {
  const [lang, setLang] = useState<Lang>('de')
  const [view, setView] = useState<ViewId>('half')
  const [orientation, setOrientation] = useState<Orientation>('landscape')
  const [look, setLook] = useState<LookId>('across')

  return (
    <div className="app">
      <aside className="panel">
        <h1>{t('app.title', lang)}</h1>

        <Group title={t('label.view', lang)}>
          {VIEWS.map((v) => (
            <Chip key={v} on={view === v} onClick={() => setView(v)}>
              {t(`view.${v}` as TextKey, lang)}
            </Chip>
          ))}
        </Group>

        <Group title={t('label.orientation', lang)}>
          {(['landscape', 'portrait'] as Orientation[]).map((o) => (
            <Chip key={o} on={orientation === o} onClick={() => setOrientation(o)}>
              {t(`orient.${o}` as TextKey, lang)}
            </Chip>
          ))}
        </Group>

        <Group title={t('label.look', lang)}>
          {LOOK_IDS.map((l) => (
            <button key={l} className={'swatch' + (look === l ? ' on' : '')} onClick={() => setLook(l)}>
              <span className={`swatch-color look-${l}`} />
              {t(`look.${l}` as TextKey, lang)}
            </button>
          ))}
        </Group>

        <Group title={t('label.language', lang)}>
          {(['de', 'fr', 'en'] as Lang[]).map((l) => (
            <Chip key={l} on={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</Chip>
          ))}
        </Group>
      </aside>

      <main className="stage">
        <div className="pitch-frame">
          <Pitch view={view} orientation={orientation} look={look} />
        </div>
      </main>
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="group">
      <div className="group-title">{title}</div>
      <div className="group-items">{children}</div>
    </section>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={'chip' + (on ? ' on' : '')} onClick={onClick}>
      {children}
    </button>
  )
}
