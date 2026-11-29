/**
 * "My week on a plate" share card: the recap's win, drawn as a PNG for the phone's share sheet.
 * Pink like the invite card. Shared with shareInviteCard (share sheet, or a download on desktops).
 */
type T = (key: any, vars?: Record<string, string | number>) => string

const W = 340
const PAD = 20
const SCALE = 3
const C = { pink: '#F9D9E2', cream: '#FFFCF6', ink: '#1B211C', muted: '#5C6258', green: '#313616', cherry: '#D50042', lime: '#D8F37A' }
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif'
const SANS = 'Inter, system-ui, sans-serif'

async function loadImg(src: string): Promise<HTMLImageElement | null> {
  try { const img = new Image(); img.src = src; await img.decode(); return img } catch { return null }
}
function fit(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, size: number, min: number, max: number) {
  let s = size
  for (; s > min; s -= 0.5) { ctx.font = `${weight} ${s}px ${family}`; if (ctx.measureText(text).width <= max) break }
  ctx.font = `${weight} ${s}px ${family}`
  return s
}

export type WeekCardData = {
  range: string
  logged: number
  dayLetters: string[]
  loggedDays: boolean[]
  rows: { label: string; value: string }[]
  username?: string | null
  t: T
}

export async function makeWeekCard(d: WeekCardData): Promise<File> {
  await Promise.all([document.fonts.load(`800 26px ${DISPLAY}`), document.fonts.load(`400 14px ${SANS}`), document.fonts.load(`600 14px ${SANS}`)]).catch(() => {})
  const [veg, fish] = await Promise.all([loadImg('/icons/cat-fruitveg.png'), loadImg('/icons/cat-meatfish.png')])
  const rowH = 52
  const H = 28 + 18 + 14 + 32 + 22 + 14 + 108 + 16 + 34 + 20 + d.rows.length * (rowH + 8) + 12 + (d.username ? 40 : 18) + 16
  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = Math.ceil(H * SCALE)
  const ctx = canvas.getContext('2d')!
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = C.pink
  ctx.fillRect(0, 0, W, H)
  ctx.textBaseline = 'middle'

  // A couple of our crayon foods tucked in the corner.
  if (veg) { ctx.save(); ctx.translate(W - 58, 92); ctx.rotate(0.38); ctx.drawImage(veg, -42, -42, 84, 84); ctx.restore() }
  if (fish) { ctx.save(); ctx.translate(W - 112, 150); ctx.rotate(-0.2); ctx.drawImage(fish, -30, -30, 60, 60); ctx.restore() }

  let y = 28
  ctx.fillStyle = C.green; ctx.font = `800 14px ${DISPLAY}`
  ctx.fillText('BestiePT', PAD, y + 9)
  y += 18 + 14
  fit(ctx, d.t('wkShareTitle'), DISPLAY, 800, 28, 18, W - PAD * 2 - 70)
  ctx.fillStyle = C.green
  ctx.fillText(d.t('wkShareTitle'), PAD, y + 16)
  y += 32
  ctx.fillStyle = C.cherry; ctx.font = `600 13px ${SANS}`
  ctx.fillText(d.range, PAD, y + 11)
  y += 22 + 14

  // The big number.
  ctx.fillStyle = C.cherry
  ctx.font = `800 108px ${DISPLAY}`
  const big = String(d.logged)
  ctx.fillText(big, PAD - 4, y + 54)
  const bw = ctx.measureText(big).width
  ctx.font = `800 46px ${DISPLAY}`
  ctx.fillText('/7', PAD - 4 + bw + 2, y + 72)
  ctx.fillStyle = C.green
  fit(ctx, d.t('wkShareDays'), DISPLAY, 700, 20, 13, W - PAD - (PAD + bw + 64))
  ctx.fillText(d.t('wkShareDays'), PAD + bw + 64, y + 72)
  y += 108 + 16

  // One dot per day.
  const gap = (W - PAD * 2 - 34 * 7) / 6
  d.dayLetters.forEach((l, i) => {
    const cx = PAD + 17 + i * (34 + gap), cy = y + 17
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2)
    if (d.loggedDays[i]) { ctx.fillStyle = C.cherry; ctx.fill() } else { ctx.strokeStyle = C.cherry; ctx.lineWidth = 2; ctx.stroke() }
    ctx.fillStyle = d.loggedDays[i] ? '#FFFFFF' : C.cherry; ctx.font = `700 13px ${SANS}`; ctx.textAlign = 'center'
    ctx.fillText(l, cx, cy + 0.5); ctx.textAlign = 'left'
  })
  y += 34 + 20

  for (const r of d.rows) {
    ctx.beginPath(); ctx.roundRect(PAD, y, W - PAD * 2, rowH, 18); ctx.fillStyle = C.cream; ctx.fill()
    ctx.fillStyle = C.muted; ctx.font = `600 12px ${SANS}`
    ctx.fillText(r.label, PAD + 16, y + 17)
    ctx.fillStyle = C.ink
    fit(ctx, r.value, DISPLAY, 700, 16, 11, W - PAD * 2 - 32)
    ctx.fillText(r.value, PAD + 16, y + 35)
    y += rowH + 8
  }
  y += 12 - 8

  if (d.username) {
    ctx.beginPath(); ctx.roundRect(PAD, y, W - PAD * 2, 36, 18); ctx.fillStyle = C.green; ctx.fill()
    ctx.fillStyle = C.lime
    fit(ctx, d.t('wkShareFooter', { username: d.username }), SANS, 600, 13, 10, W - PAD * 2 - 24)
    ctx.textAlign = 'center'; ctx.fillText(d.t('wkShareFooter', { username: d.username }), W / 2, y + 18.5); ctx.textAlign = 'left'
  }

  const blob: Blob = await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/png'))
  return new File([blob], 'my-week-on-a-plate.png', { type: 'image/png' })
}
