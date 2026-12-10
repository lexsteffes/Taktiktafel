// Übersetzungen: Jeder Text der App steht hier einmal pro Sprache.
// Die App fragt nur nach einem Schlüssel (z. B. "view.half") und bekommt
// den Text in der eingestellten Sprache zurück.

export type Lang = 'de' | 'fr' | 'en'

const texts = {
  'app.title': { de: 'Taktiktafel', fr: 'Tableau tactique', en: 'Tactics Board' },
  'label.view': { de: 'Ansicht', fr: 'Vue', en: 'View' },
  'label.format': { de: 'Bildformat', fr: 'Format', en: 'Format' },
  'label.direction': { de: 'Spielrichtung', fr: 'Sens du jeu', en: 'Direction of play' },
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
  'tool.select': { de: 'Auswahl', fr: 'Sélection', en: 'Select' },
  'tool.teamA': { de: 'Team A', fr: 'Équipe A', en: 'Team A' },
  'tool.teamB': { de: 'Team B', fr: 'Équipe B', en: 'Team B' },
  'tool.keeper': { de: 'Torhüterin', fr: 'Gardienne', en: 'Keeper' },
  'tool.ball': { de: 'Ball', fr: 'Ballon', en: 'Ball' },
  'tool.material': { de: 'Material', fr: 'Matériel', en: 'Equipment' },

  'mat.cone': { de: 'Markierungshaube', fr: 'Coupelle haute', en: 'Dome cone' },
  'mat.hurdle': { de: 'Hürde', fr: 'Haie', en: 'Hurdle' },
  'mat.disc': { de: 'Markierungsteller', fr: 'Coupelle', en: 'Disc marker' },
  'mat.pole': { de: 'Stange', fr: 'Piquet', en: 'Pole' },
  'mat.dummy': { de: 'Dummy', fr: 'Mannequin', en: 'Mannequin' },
  'mat.ring': { de: 'Ring', fr: 'Cerceau', en: 'Ring' },
  'mat.ladder': { de: 'Koordinationsleiter', fr: 'Échelle de rythme', en: 'Agility ladder' },
  'mat.goal': { de: 'Großes Tor', fr: 'Grand but', en: 'Full-size goal' },
  'mat.minigoal': { de: 'Minitor', fr: 'Mini-but', en: 'Mini goal' },

  'tab.selection': { de: 'Auswahl', fr: 'Sélection', en: 'Selection' },
  'tab.field': { de: 'Feld', fr: 'Terrain', en: 'Pitch' },

  'label.color': { de: 'Farbe', fr: 'Couleur', en: 'Colour' },
  'label.number': { de: 'Nr.', fr: 'N°', en: 'No.' },
  'label.name': { de: 'Name', fr: 'Nom', en: 'Name' },
  'label.shape': { de: 'Form', fr: 'Forme', en: 'Shape' },
  'shape.circle': { de: 'Kreis', fr: 'Cercle', en: 'Circle' },
  'shape.triangle': { de: 'Dreieck', fr: 'Triangle', en: 'Triangle' },
  'shape.shirt': { de: 'Trikot', fr: 'Maillot', en: 'Shirt' },
  'label.size': { de: 'Größe', fr: 'Taille', en: 'Size' },
  'size.selection': { de: 'Nur Auswahl', fr: 'Sélection seulement', en: 'Selection only' },
  'size.all': { de: 'Alle Objekte', fr: 'Tous les objets', en: 'All objects' },
  'label.rotate': { de: 'Drehen', fr: 'Pivoter', en: 'Rotate' },

  'action.delete': { de: 'Löschen', fr: 'Supprimer', en: 'Delete' },
  'action.duplicate': { de: 'Duplizieren', fr: 'Dupliquer', en: 'Duplicate' },
  'action.undo': { de: 'Rückgängig', fr: 'Annuler', en: 'Undo' },
  'action.redo': { de: 'Wiederholen', fr: 'Rétablir', en: 'Redo' },
  'action.clear': { de: 'Feld leeren', fr: 'Vider le terrain', en: 'Clear pitch' },

  'hint.nothing': { de: 'Nichts ausgewählt. Tippe auf ein Objekt – oder ziehe auf freier Fläche einen Rahmen, um mehrere zu markieren.', fr: 'Rien de sélectionné. Touchez un objet – ou tracez un cadre sur une zone libre pour en sélectionner plusieurs.', en: 'Nothing selected. Tap an object – or drag a box on empty space to select several.' },
  'hint.place': { de: 'Tippe aufs Feld, um zu platzieren.', fr: 'Touchez le terrain pour placer.', en: 'Tap the pitch to place.' },
  'hint.count': { de: '{n} ausgewählt', fr: '{n} sélectionné(s)', en: '{n} selected' },
  'hint.allSize': { de: 'Ändert die Größe von allem auf dem Feld gemeinsam.', fr: 'Change la taille de tout ce qui est sur le terrain.', en: 'Changes the size of everything on the pitch.' },
  'tool.lines': { de: 'Pfeile', fr: 'Flèches', en: 'Arrows' },
  'tool.zones': { de: 'Zonen', fr: 'Zones', en: 'Zones' },
  'line.run': { de: 'Laufweg', fr: 'Course', en: 'Run' },
  'line.pass': { de: 'Pass', fr: 'Passe', en: 'Pass' },
  'line.dribble': { de: 'Dribbling', fr: 'Conduite', en: 'Dribble' },
  'line.shot': { de: 'Schuss', fr: 'Tir', en: 'Shot' },
  'line.line': { de: 'Linie', fr: 'Ligne', en: 'Line' },
  'zone.rect': { de: 'Rechteck', fr: 'Rectangle', en: 'Rectangle' },
  'zone.ellipse': { de: 'Kreis / Oval', fr: 'Cercle / ovale', en: 'Circle / oval' },
  'zone.free': { de: 'Freiform', fr: 'Forme libre', en: 'Freehand' },
  'shape.photo': { de: 'Foto', fr: 'Photo', en: 'Photo' },
  'shape.vision': { de: 'Blick', fr: 'Regard', en: 'Facing' },
  'label.showNumber': { de: 'Nummer anzeigen', fr: 'Afficher le numéro', en: 'Show number' },
  'label.customColor': { de: 'Eigene Farbe', fr: 'Couleur perso', en: 'Custom colour' },
  'action.uploadPhoto': { de: 'Foto auswählen …', fr: 'Choisir une photo …', en: 'Choose photo …' },
  'label.lineType': { de: 'Art', fr: 'Type', en: 'Type' },
  'label.opacity': { de: 'Deckkraft', fr: 'Opacité', en: 'Opacity' },
  'label.border': { de: 'Rand', fr: 'Bordure', en: 'Border' },
  'border.solid': { de: 'Linie', fr: 'Plein', en: 'Solid' },
  'border.dashed': { de: 'Gestrichelt', fr: 'Pointillé', en: 'Dashed' },
  'border.none': { de: 'Ohne', fr: 'Aucune', en: 'None' },
  'action.straighten': { de: 'Gerade machen', fr: 'Redresser', en: 'Straighten' },
  'label.thickness': { de: 'Stärke', fr: 'Épaisseur', en: 'Thickness' },
  'label.rotation': { de: 'Drehung', fr: 'Rotation', en: 'Rotation' },
  'label.multi': { de: 'Mehrfachauswahl', fr: 'Sélection multiple', en: 'Multi-select' },
  'action.selectAll': { de: 'Alle auswählen', fr: 'Tout sélectionner', en: 'Select all' },
  'action.selectSame': { de: 'Gleiche Farbe auswählen', fr: 'Même couleur', en: 'Select same colour' },
  'hint.multi': { de: 'Mehrfachauswahl ist an: Tippe nacheinander auf alle Objekte, die du markieren willst.', fr: 'Sélection multiple activée : touchez les objets un par un.', en: 'Multi-select is on: tap objects one after another.' },
  'hint.draw': { de: 'Ziehe auf dem Feld mit Finger oder Stift, um zu zeichnen.', fr: 'Glissez sur le terrain pour dessiner.', en: 'Drag on the pitch to draw.' },
  'hint.handles': { de: 'Tipp: An den runden Griffen kannst du Enden verschieben, Linien biegen (oranger Punkt) und Objekte drehen.', fr: 'Astuce : utilisez les poignées rondes pour déplacer les extrémités, courber (point orange) et pivoter.', en: 'Tip: use the round handles to move ends, bend lines (orange dot) and rotate.' },
} as const

export type TextKey = keyof typeof texts

// Platzhalter wie {n} werden durch Werte ersetzt: t('hint.count', 'de', { n: 3 })
export function t(key: TextKey, lang: Lang, vars?: Record<string, string | number>): string {
  let s: string = texts[key][lang]
  if (vars) for (const k in vars) s = s.replace(`{${k}}`, String(vars[k]))
  return s
}
