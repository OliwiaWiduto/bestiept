/**
 * "My week on a plate" share card: story-sized (9:16), funny and about her, built around her go-to meal.
 * Drawn as a PNG for the phone's share sheet (shared with shareInviteCard: share sheet, or a download on desktops).
 */
const W = 360
const H = 640
const SCALE = 3
const C = { green: '#313616', deep: '#23270F', cream: '#FFFCF6', lime: '#D8F37A', pink: '#FF7A9C', soft: '#F9D9E2', muted: '#D7DCC2' }
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif'
const SANS = 'Inter, system-ui, sans-serif'

async function loadImg(src: string): Promise<HTMLImageElement | null> {
  try { const img = new Image(); img.src = src; await img.decode(); return img } catch { return null }
}
/** Word-wrap to at most `lines` lines, shrinking the font until it fits. */
function fitLines(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, size: number, min: number, max: number, lines: number) {
  for (let s = size; s >= min; s -= 1) {
    ctx.font = `${weight} ${s}px ${family}`
    const out: string[] = []
    let cur = ''
    for (const w of text.split(/\s+/)) {
      const next = cur ? `${cur} ${w}` : w
      if (ctx.measureText(next).width <= max || !cur) cur = next
      else { out.push(cur); cur = w }
    }
    if (cur) out.push(cur)
    if (out.length <= lines && out.every((l) => ctx.measureText(l).width <= max)) return { size: s, lines: out }
  }
  ctx.font = `${weight} ${min}px ${family}`
  return { size: min, lines: [text] }
}

export type WeekCardData = {
  range: string
  /** Big funny title, e.g. "Salmon Season" */
  persona: string
  /** e.g. "Salmon poke bowl × 4 this week" */
  count?: string
  /** The joke, on a lime sticker */
  quip: string
  /** Up to two small extras, e.g. "5 protein-goal days 💪" */
  chips: string[]
  art: string
  eyebrow: string
  footer: string
}

export async function makeWeekCard(d: WeekCardData): Promise<File> {
  await Promise.all([document.fonts.load(`800 40px ${DISPLAY}`), document.fonts.load(`600 14px ${SANS}`), document.fonts.load(`700 14px ${SANS}`)]).catch(() => {})
  const [art, veg, fish] = await Promise.all([loadImg(d.art), loadImg('/icons/cat-fruitveg.png'), loadImg('/icons/cat-meatfish.png')])
  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = H * SCALE
  const ctx = canvas.getContext('2d')!
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = C.green
  ctx.fillRect(0, 0, W, H)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'

  // Little crayon friends in the corners.
  if (veg) { ctx.save(); ctx.translate(318, 74); ctx.rotate(0.45); ctx.globalAlpha = 0.95; ctx.drawImage(veg, -38, -38, 76, 76); ctx.restore() }
  if (fish) { ctx.save(); ctx.translate(46, 560); ctx.rotate(-0.25); ctx.drawImage(fish, -32, -32, 64, 64); ctx.restore() }

  ctx.fillStyle = C.lime; ctx.font = `700 12px ${SANS}`
  ctx.fillText(d.eyebrow.toUpperCase(), W / 2, 40)
  ctx.fillStyle = C.muted; ctx.font = `600 12px ${SANS}`
  ctx.fillText(d.range, W / 2, 60)

  // The meal, big, on a cream plate.
  const cy = 182
  ctx.beginPath(); ctx.arc(W / 2, cy, 98, 0, Math.PI * 2); ctx.fillStyle = C.cream; ctx.fill()
  ctx.beginPath(); ctx.arc(W / 2, cy, 86, 0, Math.PI * 2); ctx.strokeStyle = C.soft; ctx.lineWidth = 3; ctx.stroke()
  if (art) { const s = 150; ctx.drawImage(art, W / 2 - s / 2, cy - s / 2, s, s) }

  let y = 316
  ctx.fillStyle = C.cream
  const head = fitLines(ctx, d.persona, DISPLAY, 800, 44, 26, W - 48, 2)
  head.lines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * (head.size + 2)))
  y += head.lines.length * (head.size + 2) + 8
  if (d.count) {
    ctx.fillStyle = C.pink
    const c = fitLines(ctx, d.count, SANS, 700, 17, 12, W - 48, 1)
    ctx.fillText(c.lines[0], W / 2, y)
    y += 34
  } else y += 10

  // The joke, on a slightly wonky lime sticker.
  ctx.save()
  ctx.translate(W / 2, y + 22)
  ctx.rotate(-0.035)
  const q = fitLines(ctx, d.quip, DISPLAY, 700, 18, 12, W - 90, 2)
  ctx.font = `700 ${q.size}px ${DISPLAY}`
  const qw = Math.max(...q.lines.map((l) => ctx.measureText(l).width)) + 36
  const qh = q.lines.length * (q.size + 4) + 22
  ctx.beginPath(); ctx.roundRect(-qw / 2, -qh / 2, qw, qh, 16); ctx.fillStyle = C.lime; ctx.fill()
  ctx.fillStyle = C.green
  q.lines.forEach((l, i) => ctx.fillText(l, 0, -((q.lines.length - 1) * (q.size + 4)) / 2 + i * (q.size + 4)))
  ctx.restore()
  y += 22 + qh / 2 + 28

  // Small extras.
  ctx.font = `600 13px ${SANS}`
  for (const chip of d.chips.slice(0, 2)) {
    const cw = ctx.measureText(chip).width + 28
    ctx.beginPath(); ctx.roundRect(W / 2 - cw / 2, y, cw, 32, 16); ctx.fillStyle = C.deep; ctx.fill()
    ctx.fillStyle = C.cream; ctx.fillText(chip, W / 2, y + 16.5)
    y += 40
  }

  ctx.fillStyle = C.lime; ctx.font = `800 15px ${DISPLAY}`
  ctx.fillText(d.footer, W / 2, H - 34)

  const blob: Blob = await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/png'))
  return new File([blob], 'my-week-on-a-plate.png', { type: 'image/png' })
}
