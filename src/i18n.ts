// Übersetzungen: Jeder Text der App steht hier einmal pro Sprache.
// Die App fragt nur nach einem Schlüssel (z. B. "view.half") und bekommt
// den Text in der eingestellten Sprache zurück.

export type Lang = 'de' | 'fr' | 'en'

const texts = {
  'app.title': { de: 'Taktiktafel', fr: 'Tableau tactique', en: 'Tactics Board' },
  'label.view': { de: 'Ansicht', fr: 'Vue', en: 'View' },
  'label.orientation': { de: 'Ausrichtung', fr: 'Orientation', en: 'Orientation' },
  'label.look': { de: 'Darstellung', fr: 'Apparence', en: 'Style' },
  'label.language': { de: 'Sprache', fr: 'Langue', en: 'Language' },

  'view.full': { de: 'Ganz', fr: 'Entier', en: 'Full' },
  'view.half': { de: 'Halb', fr: 'Moitié', en: 'Half' },
  'view.third': { de: 'Drittel', fr: 'Tiers', en: 'Third' },
  'view.box': { de: 'Strafraum', fr: 'Surface', en: 'Box' },
  'view.wing': { de: 'Flügel', fr: 'Couloir', en: 'Wing' },
  'view.free': { de: 'Frei', fr: 'Libre', en: 'Blank' },
  'view.small': { de: 'Kleinfeld', fr: 'Petit terrain', en: 'Small pitch' },

  'orient.landscape': { de: 'Quer', fr: 'Paysage', en: 'Landscape' },
  'orient.portrait': { de: 'Hoch', fr: 'Portrait', en: 'Portrait' },

  'look.across': { de: 'Streifen quer', fr: 'Bandes transv.', en: 'Stripes across' },
  'look.along': { de: 'Streifen längs', fr: 'Bandes longit.', en: 'Stripes along' },
  'look.checks': { de: 'Karo', fr: 'Damier', en: 'Checks' },
  'look.diagonal': { de: 'Diagonal', fr: 'Diagonale', en: 'Diagonal' },
  'look.plain': { de: 'Einfarbig', fr: 'Uni', en: 'Plain' },
  'look.night': { de: 'Nacht', fr: 'Nuit', en: 'Night' },
  'look.white': { de: 'Weiß', fr: 'Blanc', en: 'White' },
} as const

export type TextKey = keyof typeof texts

export function t(key: TextKey, lang: Lang): string {
  return texts[key][lang]
}
