import { useState } from 'react'
import {
  fromFeetInches, fromLb, LIMITS, SEXES, toFeetInches, toLb, type Body, type Sex, type Units,
} from '../account/health'
import { Check } from '../app/icons'

/** What the fields hold while someone types. Empty means "rather not say". */
export type BodyDraft = {
  units: Units; weight: string; heightCm: string; feet: string; inches: string; age: string; sex: Sex | null
}

export function draftFrom(body: Body | null): BodyDraft {
  const units = body?.units ?? 'metric'
  const feetInches = body?.heightCm ? toFeetInches(body.heightCm) : null
  return {
    units,
    weight: body?.weightKg ? String(units === 'imperial' ? toLb(body.weightKg) : body.weightKg) : '',
    heightCm: body?.heightCm ? String(Math.round(body.heightCm)) : '',
    feet: feetInches ? String(feetInches.feet) : '',
    inches: feetInches ? String(feetInches.inches) : '',
    age: body?.age ? String(body.age) : '',
    sex: body?.sex ?? null,
  }
}

const number = (text: string) => (text.trim() === '' ? null : Number(text.replace(',', '.')))

/** Turns the fields into body details, or says what to fix. */
export function bodyFrom(draft: BodyDraft): Body | string {
  const weightRaw = number(draft.weight)
  const weightKg = weightRaw === null ? null : draft.units === 'imperial' ? fromLb(weightRaw) : weightRaw
  let heightCm: number | null
  if (draft.units === 'metric') heightCm = number(draft.heightCm)
  else {
    const feet = number(draft.feet)
    const inches = number(draft.inches)
    heightCm = feet === null && inches === null ? null : fromFeetInches(feet ?? 0, inches ?? 0)
  }
  const age = number(draft.age)
  const outside = (value: number | null, [min, max]: readonly [number, number]) =>
    value !== null && (!Number.isFinite(value) || value < min || value > max)
  if (outside(weightKg, LIMITS.weightKg)) {
    return draft.units === 'imperial' ? 'Enter a weight between 55 and 660 lb.' : 'Enter a weight between 25 and 300 kg.'
  }
  if (outside(heightCm, LIMITS.heightCm)) {
    return draft.units === 'imperial' ? 'Enter a height between 3 ft 4 in and 8 ft 2 in.' : 'Enter a height between 100 and 250 cm.'
  }
  if (outside(age, LIMITS.age) || (age !== null && !Number.isInteger(age))) return 'Enter an age between 10 and 100, in whole years.'
  return { weightKg, heightCm, age, sex: draft.sex, units: draft.units }
}

/** Weight, height, age and gender. Every field can be left empty. */
export function BodyFields({ draft, onChange }: { draft: BodyDraft; onChange: (draft: BodyDraft) => void }) {
  const set = (patch: Partial<BodyDraft>) => onChange({ ...draft, ...patch })
  const [sexSkipped, setSexSkipped] = useState(false)
  function switchUnits(units: Units) {
    if (units === draft.units) return
    // Keep what was typed, converted.
    const body = bodyFrom(draft)
    const next = draftFrom(typeof body === 'string' ? null : { ...body, units })
    onChange(typeof body === 'string' ? { ...draft, units } : { ...next, age: draft.age, sex: draft.sex })
  }
  return <div className="body-fields">
    <div className="segmented" role="group" aria-label="Units">
      <button type="button" aria-pressed={draft.units === 'metric'} onClick={() => switchUnits('metric')}>kg and cm</button>
      <button type="button" aria-pressed={draft.units === 'imperial'} onClick={() => switchUnits('imperial')}>lb and ft</button>
    </div>
    <div className="body-grid">
      <label className="field">
        <span>Weight <span className="faint">optional</span></span>
        <span className="unit-input">
          <input className="input" inputMode="decimal" value={draft.weight} placeholder={draft.units === 'metric' ? '70' : '154'}
            onChange={(e) => set({ weight: e.target.value })} aria-label={`Weight in ${draft.units === 'metric' ? 'kilograms' : 'pounds'}`} />
          <span className="unit">{draft.units === 'metric' ? 'kg' : 'lb'}</span>
        </span>
      </label>
      <label className="field">
        <span>Age <span className="faint">optional</span></span>
        <span className="unit-input">
          <input className="input" inputMode="numeric" value={draft.age} placeholder="25"
            onChange={(e) => set({ age: e.target.value })} aria-label="Age in years" />
          <span className="unit">years</span>
        </span>
      </label>
      {draft.units === 'metric'
        ? <label className="field wide">
          <span>Height <span className="faint">optional</span></span>
          <span className="unit-input">
            <input className="input" inputMode="numeric" value={draft.heightCm} placeholder="170"
              onChange={(e) => set({ heightCm: e.target.value })} aria-label="Height in centimetres" />
            <span className="unit">cm</span>
          </span>
        </label>
        : <div className="field wide">
          <span>Height <span className="faint">optional</span></span>
          <div className="pair">
            <span className="unit-input">
              <input className="input" inputMode="numeric" value={draft.feet} placeholder="5"
                onChange={(e) => set({ feet: e.target.value })} aria-label="Height, feet" />
              <span className="unit">ft</span>
            </span>
            <span className="unit-input">
              <input className="input" inputMode="numeric" value={draft.inches} placeholder="7"
                onChange={(e) => set({ inches: e.target.value })} aria-label="Height, inches" />
              <span className="unit">in</span>
            </span>
          </div>
        </div>}
    </div>
    <div className="stack" style={{ gap: 8 }}>
      <span className="small muted">Gender</span>
      <div className="chips" role="radiogroup" aria-label="Gender">
        {SEXES.map(([id, label]) => <button key={id} type="button" className="chip" role="radio"
          aria-checked={draft.sex === id} onClick={() => { setSexSkipped(false); set({ sex: id }) }}>
          {draft.sex === id && <Check />}{label}</button>)}
        <button type="button" className="chip" role="radio" aria-checked={draft.sex === null && sexSkipped}
          onClick={() => { setSexSkipped(true); set({ sex: null }) }}>
          {draft.sex === null && sexSkipped && <Check />}Prefer not to say</button>
      </div>
    </div>
  </div>
}

export const noBody = (units: Units = 'metric'): Body => ({ weightKg: null, heightCm: null, age: null, sex: null, units })
