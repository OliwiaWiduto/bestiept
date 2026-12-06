import { VoiceRecipe, spokenRecipeText } from '../components/VoiceRecipe'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store'
import { useT } from '../i18n'
import { MEALS, type Ingredient, type Macros, type Meal } from '../types'
import { formatAmount, ingredientText, parseIngredient, splitName, uid } from '../lib/util'
import { equipmentIcon } from '../lib/equipment'
import { guessLang, recipeLang } from '../lib/recipeLang'
import { recipeNutrition } from '../lib/matchFood'
import { usePhoto } from '../lib/sync'
import { importRecipe } from '../lib/ai'
import { BackButton, Icon, MacroGrid, NumInput, PhotoButton, Sheet, Stepper, toast } from '../components/ui'
import { MealHeader } from '../components/MealParts'
import { SortableList } from '../components/SortableList'

const MAX_SHOTS = 6
const ingLine = (i: Ingredient) => [i.amount !== null ? formatAmount(i.amount) : '', i.unit, i.name].filter(Boolean).join(' ').replace(/^(\S+) (g|kg|ml|l) /, '$1$2 ')
const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean)

type Open = { kind: 'ing'; id: string | null } | { kind: 'step'; index: number | null } | { kind: 'details' } | { kind: 'equip' } | { kind: 'nutrition' } | null

/** Nutrition per serving times f: calories to the nearest one, the rest to 0.1 g. */
const scaleMacros = (m: Macros, f: number) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [k, k === 'kcal' ? Math.round((v as number) * f) : Math.round((v as number) * f * 10) / 10])) as unknown as Macros

export default function RecipeEdit() {
  const t = useT()
  const nav = useNavigate()
  const { id } = useParams()
  const { recipes, saveRecipe } = useStore()
  const existing = recipes.find((r) => r.id === id)

  // New recipes: choose how to add → (typed ones only) the lines form → the check page. Saved recipes open on the check page.
  const [stage, setStage] = useState<'start' | 'form' | 'review'>(existing ? 'review' : 'start')
  const [typed, setTyped] = useState(false)
  const [title, setTitle] = useState(existing?.title ?? '')
  const [category, setCategory] = useState<Meal>(existing?.category ?? 'dinner')
  const [servings, setServings] = useState(existing?.servings ?? 2)
  const [minutes, setMinutes] = useState(existing?.minutes ? String(existing.minutes) : '')
  const [source, setSource] = useState(existing?.source ?? '')
  const [photo, setPhoto] = useState(existing?.photo)
  const [ings, setIngs] = useState<Ingredient[]>(existing?.ingredients ?? [])
  const [steps, setSteps] = useState<string[]>(existing?.steps ?? [])
  const [stepIngs, setStepIngs] = useState<Record<string, string[]> | undefined>(existing?.stepIngs)
  const [equip, setEquip] = useState<string[]>(existing?.equipment ?? [])
  const [nutrition, setNutrition] = useState<Macros>(existing?.nutrition ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0 })
  const [ingText, setIngText] = useState('')
  const [stepText, setStepText] = useState('')
  const [equipText, setEquipText] = useState('')
  const [open, setOpen] = useState<Open>(null)
  const [voice, setVoice] = useState(false)
  const [calc, setCalc] = useState<'busy' | { found: number; of: number; estimated: number } | null>(null)
  // The ingredients the nutrition was last worked out from. When they change, it's worked out again.
  const ingKey = (list: Ingredient[]) => JSON.stringify(list.filter((i) => i.name.trim()).map((i) => [i.name.trim().toLowerCase(), i.amount, i.unit]))
  const basis = useRef(existing ? ingKey(existing.ingredients) : '')
  const photoUrl = usePhoto(photo)
  const [link, setLink] = useState('')
  const [importing, setImporting] = useState(false)
  const [shots, setShots] = useState<string[]>([])
  const addShot = (img: string) => setShots((s) => (s.length < MAX_SHOTS ? [...s, img] : s))

  const runImport = async (input: { url?: string; images?: string[]; text?: string }, serves?: number): Promise<boolean> => {
    setImporting(true)
    const { data, error } = await importRecipe(input, t.lang)
    setImporting(false)
    if (!data) { toast(t(`ai_${error ?? 'failed'}`)); return false }
    const r = data.recipe
    setTitle(r.title); setCategory(r.category); setServings(serves || r.servings || 2); setMinutes(r.minutes ? String(r.minutes) : '')
    setSource(r.source ?? ''); if (r.photo) setPhoto(r.photo)
    const imported = r.ingredients.map(parseIngredient)
    basis.current = ingKey(imported)
    setIngs(imported); setSteps(r.steps); setEquip(r.equipment)
    const names = imported.map((i) => i.name.trim())
    setStepIngs(r.stepIngredients ? Object.fromEntries(r.steps.map((s, n) => [s.trim(), (r.stepIngredients![n] ?? []).map((x) => names[x]).filter(Boolean)])) : undefined)
    // Per serving of what the recipe says it makes; if she said it serves a different number, share it out again.
    setNutrition(scaleMacros(r.nutrition, serves && r.servings ? r.servings / serves : 1))
    setLink(''); setShots([]); setTyped(false)
    setStage('review')
    window.scrollTo(0, 0)
    return true
  }

  const toForm = () => {
    setIngText(ings.map(ingLine).join('\n')); setStepText(steps.join('\n')); setEquipText(equip.join(', '))
    setTyped(true); setStage('form'); window.scrollTo(0, 0)
  }
  const workOut = async (list: Ingredient[], serves: number) => {
    basis.current = ingKey(list)
    setCalc('busy')
    const { per, found, estimated } = await recipeNutrition(list, serves, t.lang)
    setNutrition(per)
    setCalc({ found, of: list.length, estimated })
  }
  const toReview = () => {
    if (!title.trim()) { toast(t('titleNeeded')); return }
    const parsed = lines(ingText).map(parseIngredient)
    setIngs(parsed); setSteps(lines(stepText)); setEquip(equipText.split(',').map((s) => s.trim()).filter(Boolean))
    setStage('review')
    window.scrollTo(0, 0)
  }
  // Changed an amount, added or removed an ingredient: work the nutrition out again (once she's on the review screen).
  useEffect(() => {
    if (stage !== 'review' || calc === 'busy') return
    const k = ingKey(ings)
    if (k === basis.current || !ings.some((i) => i.name.trim())) return
    workOut(ings, servings)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ings, stage])
  // Nutrition is per serving: more servings from the same ingredients means less in each.
  const changeServings = (n: number) => {
    if (n > 0 && servings > 0 && nutrition.kcal) {
      const f = servings / n
      setNutrition(scaleMacros(nutrition, f))
    }
    setServings(n)
  }
  const save = () => {
    if (!title.trim()) { toast(t('titleNeeded')); return }
    const rid = existing?.id ?? uid()
    const cleanIngs = ings.filter((i) => i.name.trim())
    const cleanSteps = steps.map((s) => s.trim()).filter(Boolean)
    // A translation only stays while the words it was made from are the same.
    const sameText = !!existing && existing.title === title.trim() && JSON.stringify(existing.steps) === JSON.stringify(cleanSteps)
      && JSON.stringify(existing.ingredients.map((i) => i.name)) === JSON.stringify(cleanIngs.map((i) => i.name)) && JSON.stringify(existing.equipment) === JSON.stringify(equip)
    saveRecipe({
      ownerId: existing?.ownerId, tr: sameText ? existing?.tr : existing ? {} : undefined,
      // A copy of a friend's recipe stays linked to it (so it isn't listed twice); edited, it stops following her changes.
      copyOf: existing?.copyOf, copyFrom: existing?.copyFrom, copyBase: existing?.copyBase,
      id: rid, title: title.trim(), category, servings, minutes: Number(minutes) || undefined, source: source.trim() || undefined, photo,
      favourite: existing?.favourite ?? false, createdAt: existing?.createdAt ?? Date.now(),
      ingredients: cleanIngs,
      steps: cleanSteps,
      // Only for steps and ingredients that are still there
      stepIngs: keepStepIngs(stepIngs, cleanSteps, cleanIngs),
      equipment: equip,
      nutrition,
      // The language it's written in, from its words (she might type English with the app in Polish), else the app's.
      lang: guessLang({ title, steps: cleanSteps, ingredients: cleanIngs })?.lang ?? (existing ? recipeLang(existing) : t.lang),
    })
    toast(t('saved'))
    nav(`/recipes/${rid}`, { replace: true })
  }

  const cover = (
    <PhotoButton onPhoto={setPhoto} label={photo ? t('changePhoto') : t('addPhoto')} className="thumb"
      style={{ width: '100%', height: 180, borderRadius: 28, backgroundImage: photoUrl ? `url(${photoUrl})` : undefined, flexDirection: 'column', gap: 6, border: 'none', position: 'relative' }}>
      {!photo && <><Icon name="camera" size={32} sw={1.5} /><span className="label">{t('addPhoto')}</span></>}
      {photo && <span className="btn secondary small" style={{ position: 'absolute', right: 12, bottom: 12 }}><Icon name="camera" size={16} />{t('changePhoto')}</span>}
    </PhotoButton>
  )

  if (stage === 'review') {
    const editing = open?.kind === 'ing' ? ings.find((i) => i.id === open.id) ?? { id: '', amount: null, unit: '', name: '' } : null
    const rowStyle = { width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--line)', textAlign: 'left' } as const
    return (
      <main className="screen no-nav">
        <div className="between">
          {existing ? <BackButton /> : <button className="icon-btn" aria-label={t('back')} onClick={() => (typed ? toForm() : setStage('start'))}><Icon name="back" /></button>}
          <span style={{ fontWeight: 600 }}>{existing ? t('editRecipe') : t('checkIt')}</span><span style={{ width: 44 }} />
        </div>
        {cover}
        <div className="stack" style={{ gap: 12 }}>
          <MealHeader name={title} onName={setTitle} />
          <div className="chips" role="group" aria-label={t('editDetails')}>
            <button className="chip" style={{ height: 34 }} onClick={() => setOpen({ kind: 'details' })}>{t(category)}</button>
            <button className="chip" style={{ height: 34 }} onClick={() => setOpen({ kind: 'details' })}>{t('serves', { n: servings })}</button>
            <button className="chip" style={{ height: 34 }} onClick={() => setOpen({ kind: 'details' })}>{Number(minutes) ? t('minutes', { n: Number(minutes) }) : t('addTime')}</button>
          </div>
          {!existing && <span className="small muted">{t('checkTap')}</span>}
        </div>

        <h2 className="heading">{t('ingredients')}</h2>
        {ings.length > 0 && (
          <div className="card tight">
            {ings.map((i) => {
              const { main, note } = splitName(i.name)
              return (
                <button key={i.id} className="list-row" style={rowStyle} aria-label={`${t('editIngredient')}: ${i.name}`} onClick={() => setOpen({ kind: 'ing', id: i.id })}>
                  <span className="grow stack" style={{ gap: 2, minWidth: 0 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>{main}</span>
                    {note && <span className="caption">{note}</span>}
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--green)', whiteSpace: 'nowrap', flex: 'none' }}>{ingredientText(i)}</span>
                </button>
              )
            })}
          </div>
        )}
        <button className="dashed" onClick={() => setOpen({ kind: 'ing', id: null })}><Icon name="plus" size={20} />{t('addIngredient')}</button>

        <h2 className="heading">{t('method')}</h2>
        {steps.length > 0 && (
          <div className="card tight">
            <SortableList items={steps} keyOf={(s, i) => `${i}:${s.slice(0, 20)}`} handleLabel={(i) => t('moveStep', { n: i + 1 })}
              onMove={(from, to) => { const next = [...steps]; const [x] = next.splice(from, 1); next.splice(to, 0, x); setSteps(next) }}
              render={(s, i, handle) => (
                <div className="list-row" style={{ ...rowStyle, alignItems: 'flex-start', padding: 0, gap: 0, borderBottom: i === steps.length - 1 ? 'none' : rowStyle.borderBottom }}>
                  <button style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1, minWidth: 0, background: 'none', border: 'none', textAlign: 'left', padding: '14px 0' }}
                    aria-label={`${t('editStep')} ${i + 1}`} onClick={() => setOpen({ kind: 'step', index: i })}>
                    <span className="tag" style={{ height: 24, minWidth: 24, justifyContent: 'center', flex: 'none' }}>{i + 1}</span>
                    <span className="grow" style={{ fontSize: 15, lineHeight: '22px', color: 'var(--ink)' }}>{s}</span>
                  </button>
                  {steps.length > 1 && handle}
                </div>
              )} />
          </div>
        )}
        <button className="dashed" onClick={() => setOpen({ kind: 'step', index: null })}><Icon name="plus" size={20} />{t('addStep')}</button>

        <div className="between"><h2 className="heading">{t('equipment')}</h2>
          {equip.length > 0 && <button className="pen" aria-label={t('editEquipment')} onClick={() => { setEquipText(equip.join(', ')); setOpen({ kind: 'equip' }) }}><Icon name="edit" size={18} /></button>}
        </div>
        {equip.length > 0
          ? <div className="equip-grid">{equip.map((e) => <span key={e} className="equip light"><img src={equipmentIcon(e)} alt="" /><span>{e}</span></span>)}</div>
          : <button className="dashed" onClick={() => { setEquipText(''); setOpen({ kind: 'equip' }) }}><Icon name="plus" size={20} />{t('addEquipment')}</button>}

        <div className="between"><h2 className="heading">{t('nutritionPer')}</h2>
          <button className="pen" aria-label={t('editNutrition')} onClick={() => setOpen({ kind: 'nutrition' })}><Icon name="edit" size={18} /></button>
        </div>
        <section className="card stack" style={{ gap: 14 }}>
          <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 40, lineHeight: '40px', fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--green)' }}>{Math.round(nutrition.kcal)}</span>
            <span className="label muted" style={{ fontWeight: 500 }}>{t('kcal')}</span>
          </div>
          <MacroGrid m={nutrition} />
          {calc && calc !== 'busy' && <span className="caption">{t('workedOut')} · {t('foundOf', { n: calc.found, t: calc.of })}{calc.estimated > 0 && <> · {t('restEstimated', { n: calc.estimated })}</>}</span>}
        </section>
        {ings.length > 0 && (
          <button className="btn ghost small" style={{ alignSelf: 'flex-start', border: 'none' }} disabled={calc === 'busy'} onClick={() => workOut(ings, servings)}>
            <Icon name="bolt" size={16} />{calc === 'busy' ? t('workingOut') : t('workOut')}
          </button>
        )}

        <div className="bottom-bar"><button className="btn primary block" onClick={save}>{t('saveRecipe')}</button></div>

        <Sheet open={open?.kind === 'ing'} onClose={() => setOpen(null)} title={open?.kind === 'ing' && open.id ? t('editIngredient') : t('addIngredient')}>
          {editing && <IngForm key={editing.id || 'new'} item={editing} onCancel={() => setOpen(null)}
            onDelete={editing.id ? () => { setIngs(ings.filter((x) => x.id !== editing.id)); setOpen(null) } : undefined}
            onSave={(i) => { setIngs(i.id ? ings.map((x) => (x.id === i.id ? i : x)) : [...ings, { ...i, id: uid() }]); setOpen(null) }} />}
        </Sheet>
        <Sheet open={open?.kind === 'step'} onClose={() => setOpen(null)} title={open?.kind === 'step' && open.index !== null ? `${t('editStep')} ${open.index + 1}` : t('addStep')}>
          {open?.kind === 'step' && <StepForm key={open.index ?? 'new'} text={open.index !== null ? steps[open.index] : ''} onCancel={() => setOpen(null)}
            onDelete={open.index !== null ? () => { setSteps(steps.filter((_, x) => x !== open.index)); setOpen(null) } : undefined}
            onSave={(text) => { setSteps(open.index !== null ? steps.map((x, n) => (n === open.index ? text : x)) : [...steps, text]); setOpen(null) }} />}
        </Sheet>
        <Sheet open={open?.kind === 'details'} onClose={() => setOpen(null)} title={t('editDetails')}>
          <div className="stack"><span className="label">{t('category')}</span>
            <div className="chips">{MEALS.map((m) => <button key={m} className="chip" aria-pressed={category === m} onClick={() => setCategory(m)}>{t(m)}</button>)}</div>
          </div>
          <div className="between"><span className="label">{t('servings')}</span><Stepper value={servings} onChange={changeServings} label={t('servings')} /></div>
          <label className="field"><span>{t('cookTime')}</span><input className="input" type="text" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
          <label className="field"><span>{t('source')}</span><input className="input" placeholder={t('sourcePh')} value={source} onChange={(e) => setSource(e.target.value)} /></label>
          <button className="btn primary block" onClick={() => setOpen(null)}>{t('done')}</button>
        </Sheet>
        <Sheet open={open?.kind === 'equip'} onClose={() => setOpen(null)} title={t('equipment')}>
          <label className="field"><span>{t('equipmentComma')}</span><input className="input" placeholder={t('equipmentPh')} value={equipText} onChange={(e) => setEquipText(e.target.value)} /></label>
          <button className="btn primary block" onClick={() => { setEquip(equipText.split(',').map((s) => s.trim()).filter(Boolean)); setOpen(null) }}>{t('save')}</button>
        </Sheet>
        <Sheet open={open?.kind === 'nutrition'} onClose={() => setOpen(null)} title={t('nutritionPer')}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            {(['kcal', 'protein', 'carbs', 'fat', 'fibre'] as (keyof Macros)[]).map((k) => (
              <label key={k} className="field"><span>{k === 'kcal' ? t('calories') : `${t(k)} (g)`}</span>
                <NumInput className="input" value={nutrition[k] || NaN} onChange={(v) => setNutrition({ ...nutrition, [k]: v || 0 })} /></label>
            ))}
          </div>
          <button className="btn primary block" onClick={() => setOpen(null)}>{t('done')}</button>
        </Sheet>
      </main>
    )
  }

  if (stage === 'start')
    return (
      <main className="screen no-nav">
        <div className="between"><BackButton /></div>
        <div className="stack" style={{ gap: 6 }}>
          <h1 className="title">{t('importTitle')}</h1>
        </div>
        <textarea className="input" rows={3} style={{ height: 'auto', minHeight: 96, padding: 14, resize: 'none' }} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          aria-label={t('importLinkPh')} placeholder={t('importLinkPh')} value={link} onChange={(e) => setLink(e.target.value)} disabled={importing} />
        {link.trim() !== '' && <button className="btn green block" disabled={importing} onClick={() => runImport({ url: link.trim() })}>{t('import')}</button>}
        <div className="row" style={{ gap: 12 }}><hr style={{ flex: 1, border: 'none', borderTop: '1px solid var(--line)' }} /><span className="caption">{t('orWord')}</span><hr style={{ flex: 1, border: 'none', borderTop: '1px solid var(--line)' }} /></div>
        {shots.length === 0 ? (
          <PhotoButton multiple max={1600} disabled={importing} onPhoto={addShot} label={t('importPhoto')} className="btn ghost block">
            <Icon name="camera" size={18} />{t('importPhoto')}
          </PhotoButton>
        ) : (
          <section className="card stack" style={{ gap: 12 }}>
            <div className="shots">
              {shots.map((src, i) => (
                <div key={i} className="shot" role="img" aria-label={`${t('photo')} ${i + 1}`} style={{ backgroundImage: `url(${src})` }}>
                  <span className="shot-n">{i + 1}</span>
                  <button aria-label={`${t('remove')} ${t('photo')} ${i + 1}`} disabled={importing} onClick={() => setShots(shots.filter((_, x) => x !== i))}><Icon name="close" size={14} sw={2.5} /></button>
                </div>
              ))}
              {shots.length < MAX_SHOTS && (
                <PhotoButton multiple max={1600} disabled={importing} onPhoto={addShot} label={t('importAddMore')} className="shot add"><Icon name="plus" size={22} /></PhotoButton>
              )}
            </div>
            <span className="caption">{t('importMany')}</span>
            <button className="btn green block" disabled={importing} onClick={() => runImport({ images: shots })}>{t('importRead')}</button>
          </section>
        )}
        <button className="btn ghost block" disabled={importing} onClick={() => setVoice(true)}><Icon name="mic" size={18} />{t('sayItOut')}</button>
        <button className="btn ghost block" disabled={importing} onClick={toForm}><Icon name="edit" size={18} />{t('typeItIn')}</button>
        {voice && <VoiceRecipe onClose={() => setVoice(false)} onDone={async (a) => { const ok = await runImport({ text: spokenRecipeText(a, t.lang) }, a.serves); if (ok) setVoice(false); return ok }} />}
        {importing && <span className="small muted" role="status" style={{ textAlign: 'center' }}>{t('importing')}</span>}
      </main>
    )

  return (
    <main className="screen no-nav">
      <div className="between">
        <button className="icon-btn" aria-label={t('back')} onClick={() => setStage('start')}><Icon name="back" /></button>
        <span style={{ fontWeight: 600 }}>{t('newRecipe')}</span><span style={{ width: 44 }} />
      </div>

      {cover}
      <label className="field"><span>{t('recipeTitle')}</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="stack"><span className="label">{t('category')}</span>
        <div className="chips">{MEALS.map((m) => <button key={m} className="chip" aria-pressed={category === m} onClick={() => setCategory(m)}>{t(m)}</button>)}</div>
      </div>
      <div className="between"><span className="label">{t('servings')}</span><Stepper value={servings} onChange={changeServings} label={t('servings')} /></div>
      <label className="field"><span>{t('cookTime')}</span><input className="input" type="text" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
      <label className="field"><span>{t('source')}</span><input className="input" placeholder={t('sourcePh')} value={source} onChange={(e) => setSource(e.target.value)} /></label>
      <label className="field"><span>{t('ingredientsLines')}</span><textarea className="input" rows={6} placeholder={t('ingredientsPh')} value={ingText} onChange={(e) => setIngText(e.target.value)} /></label>
      <label className="field"><span>{t('stepsLines')}</span><textarea className="input" rows={6} placeholder={t('stepsPh')} value={stepText} onChange={(e) => setStepText(e.target.value)} /></label>
      <label className="field"><span>{t('equipmentComma')}</span><input className="input" placeholder={t('equipmentPh')} value={equipText} onChange={(e) => setEquipText(e.target.value)} /></label>


      <div className="bottom-bar"><button className="btn primary block" onClick={toReview}>{t('next')}</button></div>
    </main>
  )
}

function IngForm({ item, onSave, onDelete, onCancel }: { item: Ingredient; onSave: (i: Ingredient) => void; onDelete?: () => void; onCancel: () => void }) {
  const t = useT()
  const [name, setName] = useState(item.name)
  const [amount, setAmount] = useState(item.amount === null ? '' : formatAmount(item.amount))
  const [unit, setUnit] = useState(item.unit)
  const n = Number(amount.replace(',', '.'))
  return (
    <div className="stack" style={{ gap: 16 }}>
      <label className="field"><span>{t('itemName')}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        <label className="field"><span>{t('amount')}</span><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field"><span>{t('unit')}</span><input className="input" autoCapitalize="none" placeholder="g, ml, tbsp" value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
      </div>
      <button className="btn primary block" disabled={!name.trim()} onClick={() => onSave({ ...item, name: name.trim(), amount: amount.trim() === '' || !Number.isFinite(n) ? null : n, unit: unit.trim() })}>{t('save')}</button>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost" style={{ border: 'none' }} onClick={onCancel}>{t('cancel')}</button>
        {onDelete && <button className="btn ghost" style={{ color: 'var(--cherry)', border: 'none' }} onClick={onDelete}><Icon name="trash" size={18} />{t('removeIngredient')}</button>}
      </div>
    </div>
  )
}

function StepForm({ text, onSave, onDelete, onCancel }: { text: string; onSave: (s: string) => void; onDelete?: () => void; onCancel: () => void }) {
  const t = useT()
  const [value, setValue] = useState(text)
  return (
    <div className="stack" style={{ gap: 16 }}>
      <textarea className="input" rows={5} aria-label={t('stepText')} placeholder={t('stepText')} style={{ height: 'auto', padding: 14 }} value={value} onChange={(e) => setValue(e.target.value)} />
      <button className="btn primary block" disabled={!value.trim()} onClick={() => onSave(value.trim())}>{t('save')}</button>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn ghost" style={{ border: 'none' }} onClick={onCancel}>{t('cancel')}</button>
        {onDelete && <button className="btn ghost" style={{ color: 'var(--cherry)', border: 'none' }} onClick={onDelete}><Icon name="trash" size={18} />{t('removeStep')}</button>}
      </div>
    </div>
  )
}

/** The step → ingredients link, for the steps and ingredients the recipe still has. */
function keepStepIngs(map: Record<string, string[]> | undefined, steps: string[], ings: Ingredient[]): Record<string, string[]> | undefined {
  if (!map) return undefined
  const names = new Set(ings.map((i) => i.name.trim()))
  const out = Object.fromEntries(steps.flatMap((s) => (map[s] ? [[s, map[s].filter((n) => names.has(n))]] : [])))
  return Object.keys(out).length ? out : undefined
}
