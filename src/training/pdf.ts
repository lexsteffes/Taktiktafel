// Macht aus den A4-Seiten der Vorschau eine echte PDF-Datei (zum Teilen per AirDrop, Mail, WhatsApp …).
// Die beiden Bibliotheken werden erst geladen, wenn sie gebraucht werden.

export async function makePdf(sheets: HTMLElement[], name: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  for (let i = 0; i < sheets.length; i++) {
    const canvas = await html2canvas(sheets[i], { scale: 2.5, backgroundColor: '#ffffff', logging: false })
    if (i) doc.addPage('a4', 'portrait')
    doc.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297, undefined, 'FAST')
    canvas.width = canvas.height = 0   // Speicher freigeben (wichtig auf iPad/iPhone)
  }
  return new File([doc.output('blob')], name, { type: 'application/pdf' })
}

export function pdfName(date: string, team: string) {
  return `Training ${[date, team].filter(Boolean).join(' ')}`.replace(/[\\/:*?"<>|]+/g, '-').trim() + '.pdf'
}

/** Teilen-Menü des Geräts öffnen; wo das nicht geht, die Datei herunterladen. */
export async function shareOrDownload(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, '') })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url; a.download = file.name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'downloaded'
}

export const canShareFile = (file: File) => !!navigator.canShare?.({ files: [file] })
