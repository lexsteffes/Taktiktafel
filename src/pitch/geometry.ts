// Maße und Ansichten des Spielfelds.
// Alles wird in METERN gerechnet: x läuft entlang des Feldes (0 = eigenes Tor),
// y läuft quer (0 = linke Seitenlinie). So bleiben Spielerinnen an der
// richtigen Stelle, egal welche Ansicht oder Ausrichtung gewählt ist.

export interface PitchSize {
  length: number      // Länge des Feldes
  width: number       // Breite des Feldes
  boxDepth: number    // Strafraum-Tiefe
  boxWidth: number    // Strafraum-Breite
  areaDepth: number   // Torraum-Tiefe
  areaWidth: number   // Torraum-Breite
  spot: number        // Abstand Elfmeterpunkt zur Torlinie
  circle: number      // Radius Mittelkreis (und Strafraumbogen)
  goalWidth: number   // Torbreite
}

// Großfeld (11 gegen 11)
export const FULL: PitchSize = {
  length: 105, width: 68, boxDepth: 16.5, boxWidth: 40.32, areaDepth: 5.5,
  areaWidth: 18.32, spot: 11, circle: 9.15, goalWidth: 7.32,
}

// Kleinfeld (ungefähr 9 gegen 9)
export const SMALL: PitchSize = {
  length: 64, width: 45, boxDepth: 13, boxWidth: 30, areaDepth: 5,
  areaWidth: 15, spot: 9, circle: 6, goalWidth: 5,
}

export type WingId = 'al' | 'ar' | 'dl' | 'dr' // Angriff/Abwehr, links/rechts (aus Sicht der angreifenden Mannschaft)
export function wingViewport(w: WingId): Viewport {
  const F = FULL
  return { x0: w[0] === 'a' ? F.length / 2 : 0, x1: w[0] === 'a' ? F.length : F.length / 2, y0: w[1] === 'l' ? 0 : F.width - 26, y1: w[1] === 'l' ? 26 : F.width }
}

export type ViewId = 'full' | 'half' | 'third' | 'box' | 'wing' | 'free' | 'small' | 'custom'

// Ein Ausschnitt: welcher Teil des Feldes sichtbar ist (in Metern)
export interface Viewport { x0: number; x1: number; y0: number; y1: number }

export interface ViewDef { size: PitchSize | null; viewport: Viewport }

export function viewDef(view: ViewId, area?: Viewport): ViewDef {
  const F = FULL
  switch (view) {
    // selbst gewählter Bereich des Großfeldes
    case 'custom': return { size: F, viewport: area ?? { x0: F.length / 2, x1: F.length, y0: 0, y1: F.width } }
    case 'full': return { size: F, viewport: { x0: 0, x1: F.length, y0: 0, y1: F.width } }
    case 'half': return { size: F, viewport: { x0: F.length / 2, x1: F.length, y0: 0, y1: F.width } }
    case 'third': return { size: F, viewport: { x0: F.length * 2 / 3, x1: F.length, y0: 0, y1: F.width } }
    case 'box': return { size: F, viewport: { x0: F.length - 30, x1: F.length, y0: 6, y1: F.width - 6 } }
    case 'wing': return { size: F, viewport: area ?? wingViewport('al') }
    case 'free': return { size: null, viewport: { x0: 0, x1: 40, y0: 0, y1: 28 } }
    case 'small': return { size: SMALL, viewport: { x0: 0, x1: SMALL.length, y0: 0, y1: SMALL.width } }
  }
}
