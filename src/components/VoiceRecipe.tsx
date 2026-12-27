import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { isNative } from '../lib/native'
import { Icon } from './ui'

type Rec = { start: () => void; stop: () => void; abort: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null } // eslint-disable-line @typescript-eslint/no-explicit-any
const getRec = (): (new () => Rec) | null => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null // eslint-disable-line @typescript-eslint/no-explicit-any

export type SpokenRecipe = { name: string; serves: number; ingredients: string; method: string }

/** Turn the four answers into one text for the recipe AI (which tidies up what the phone misheard). */
export function spokenRecipeText(a: SpokenRecipe, lang: string) {
  return [
    'This recipe was DICTATED by voice, one question at a time, so the speech-to-text may have misheard words, has little punctuation and spells numbers as words.',
    'Tidy it up: fix misheard words to the most likely cooking word, write amounts as numbers with metric or kitchen units (e.g. "two spoons of olive oil" -> 2 tbsp olive oil, "half a kilo" -> 500 g), one ingredient per line,',
    'and turn the method into short numbered-style steps in a sensible order. Keep to what was said: do not add ingredients or steps that were not mentioned (salt, oil, water etc. only if said).',
    `Use exactly ${a.serves} servings. Pick the category and estimate the total time.`,
    lang === 'pl' ? 'She spoke Polish.' : 'She spoke English.',
    '',
    `Name: ${a.name}`,
    `Serves: ${a.serves}`,
    'Ingredients (as said):',
    a.ingredients,
    'Method (as said):',
    a.method || '(not given: write the obvious short steps from the ingredients, at most 3)',
  ].join('\n')
}

type Step = 'name' | 'serves' | 'ingredients' | 'method'
const STEPS: Step[] = ['name', 'serves', 'ingredients', 'method']

/**
 * "Say it out loud": four green screens (name, how many, ingredients, steps). What she says is kept on each one,
 * then sent once to the AI, and she checks the result on the usual review screen.
 */
export function VoiceRecipe({ onClose, onDone }: { onClose: () => void; onDone: (a: SpokenRecipe) => Promise<boolean> }) {
  const t = useT()
  const Ctor = getRec()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<SpokenRecipe>({ name: '', serves: 0, ingredients: '', method: '' })
  const [live, setLive] = useState('')
  const [listening, setListening] = useState(false)
  const [blocked, setBlocked] = useState(!Ctor)
  const [denied, setDenied] = useState(false)
  const [busy, setBusy] = useState(false)
  const rec = useRef<Rec | null>(null)
  const want = useRef(false) // she wants it listening (phones stop after a pause, so we start it again)
  const box = useRef<HTMLTextAreaElement>(null)
  const kind = STEPS[step]
  const field = kind === 'serves' ? null : kind
  const value = field ? answers[field] : ''
  const valueRef = useRef(value)
  valueRef.current = value
  const set = (k: keyof SpokenRecipe, v: string | number) => setAnswers((a) => ({ ...a, [k]: v }))

  const stop = () => { want.current = false; try { rec.current?.stop() } catch { /* stopped */ } setListening(false); setLive('') }
  const listen = (k: 'name' | 'ingredients' | 'method') => {
    if (!Ctor) return
    try {
      const r = new Ctor()
      r.lang = t.lang === 'pl' ? 'pl-PL' : 'en-GB'
      r.continuous = true
      r.interimResults = true
      const before = valueRef.current.trim()
      // Ingredients: each pause starts a new line, so she sees every ingredient pop up.
      const sep = k === 'ingredients' ? '\n' : ' '
      r.onresult = (e) => {
        const fin: string[] = []
        let tmp = ''
        for (let i = 0; i < e.results.length; i++) {
          const s = String(e.results[i][0].transcript).trim()
          if (e.results[i].isFinal) { if (s) fin.push(s) } else tmp += (tmp ? ' ' : '') + s
        }
        const said = fin.map((s) => (k === 'ingredients' ? s.charAt(0).toUpperCase() + s.slice(1) : s)).join(sep)
        set(k, [before, said].filter(Boolean).join(sep))
        setLive(tmp)
      }
      r.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setDenied(true); setBlocked(true); want.current = false }
        else if (e.error !== 'no-speech' && e.error !== 'aborted') { setBlocked(true); want.current = false }
      }
      r.onend = () => {
        if (rec.current !== r) return // an older one finishing after we moved on
        setLive(''); if (want.current && STEPS[stepRef.current] === k) listen(k); else setListening(false)
      }
      rec.current = r
      want.current = true
      r.start()
      setListening(true)
    } catch { setBlocked(true); setListening(false) }
  }
  const stepRef = useRef(step)
  stepRef.current = step

  // Each speaking step starts listening by itself.
  useEffect(() => {
    if (field && !blocked) listen(field)
    return () => { want.current = false; try { rec.current?.abort() } catch { /* stopped */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const shown = value + (live ? (value ? (kind === 'ingredients' ? '\n' : ' ') : '') + live : '')
  // Keep the newest words in view as she talks (long ingredient lists would hide behind the button).
  useEffect(() => {
    const el = box.current
    if (el && listening) { el.scrollTop = el.scrollHeight; el.scrollIntoView({ block: 'nearest' }) }
  }, [shown, listening])
  const ready = kind === 'serves' ? answers.serves > 0 : kind === 'method' ? true : shown.trim() !== ''
  const last = step === STEPS.length - 1
  const next = async () => {
    stop()
    const a = { ...answers, ...(field ? { [field]: shown.trim() } : {}) }
    setAnswers(a)
    if (!last) { setStep(step + 1); return }
    setBusy(true)
    const ok = await onDone(a)
    if (!ok) setBusy(false)
  }
  const back = () => { stop(); if (step === 0) onClose(); else setStep(step - 1) }

  const Q: Record<Step, [string, string]> = {
    name: [t('vrNameQ'), t('vrNameHint')],
    serves: [t('vrServesQ'), t('vrServesHint')],
    ingredients: [t('vrIngQ'), t('vrIngHint')],
    method: [t('vrMethodQ'), t('vrMethodHint')],
  }

  return (
    <div className="voice" role="dialog" aria-modal="true" aria-label={t('vrTitle')}>
      <div className="between">
        <button className="icon-btn" aria-label={t('back')} onClick={back} disabled={busy}><Icon name="back" /></button>
        <div className="vr-dots" aria-label={t('vrStepOf', { n: step + 1, t: STEPS.length })}>
          {STEPS.map((s, i) => <span key={s} className={i <= step ? 'on' : undefined} />)}
        </div>
        <button className="icon-btn" aria-label={t('close')} onClick={() => { stop(); onClose() }} disabled={busy}><Icon name="close" /></button>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="small" style={{ color: 'var(--green-soft)' }}>{t('vrStepOf', { n: step + 1, t: STEPS.length })}</span>
        <h1 className="display" style={{ margin: 0, fontSize: 26, lineHeight: '32px' }}>{Q[kind][0]}</h1>
        <p className="soft" style={{ margin: 0 }}>{Q[kind][1]}</p>
      </div>

      {kind === 'serves' ? (
        <div className="vr-serves" role="group" aria-label={Q.serves[0]}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <button key={n} aria-pressed={answers.serves === n} className={answers.serves === n ? 'on' : undefined} onClick={() => set('serves', n)}>{n}</button>
          ))}
        </div>
      ) : (
        <textarea ref={box} className={`voice-text${kind === 'name' ? '' : ' vr-long'}`} aria-label={Q[kind][0]} value={shown} readOnly={busy}
          placeholder={blocked ? t('vrTypePh') : listening ? t('voiceListening') : ''}
          onFocus={() => { if (listening) stop() }}
          onChange={(e) => { setLive(''); if (field) set(field, e.target.value) }} />
      )}

      {field && blocked && <p className="soft" style={{ margin: 0 }}>{t(denied ? isNative() ? 'voiceDeniedApp' : 'voiceDenied' : 'vrNoMic')}</p>}
      {field && !blocked && (
        <button className={`voice-mic${listening ? ' on' : ''}`} aria-label={listening ? t('vrPause') : t('vrListen')} aria-pressed={listening}
          onClick={() => (listening ? stop() : listen(field))}>
          <Icon name="mic" size={36} sw={2} />
        </button>
      )}
      {field && !blocked && <span className="small" style={{ textAlign: 'center', color: 'var(--green-soft)', marginTop: -8 }}>{listening ? t('vrTapPause') : t('vrTapTalk')}</span>}

      <button className="btn lime block" disabled={busy || !ready} onClick={next}>
        {busy ? t('vrMaking') : last ? t('vrMake') : t('next')}
      </button>
      {kind === 'method' && !shown.trim() && !busy && (
        <button className="btn ghost" style={{ alignSelf: 'center', border: 'none', color: 'var(--on-green)', marginTop: -8 }} onClick={next}>{t('vrSkip')}</button>
      )}
    </div>
  )
}
