import { useState } from 'react'
import type { Me } from '../account/types'
import { setMentor } from '../app/api'
import { ArrowLeft } from '../app/icons'
import { Link } from '../app/router'
import { MentorPicker, MentorSays } from '../mentors/Mentor'
import { MENTORS } from '../mentors/mentors'

/** /mentor: switch between Pip and Dex. Lessons, answers and history don't change. */
export function MentorPage({ me, onUser, onToast }: { me: Me; onUser: (user: Me) => void; onToast: (text: string) => void }) {
  const back = new URLSearchParams(location.search).get('back')
  const to = back && /^\/[a-z/]*$/.test(back) ? back : '/profile'
  const [error, setError] = useState('')
  return <main className="page">
    <Link to={to} className="back-link"><ArrowLeft />Back</Link>
    <header className="page-head">
      <div className="text">
        <span className="eyebrow">Mentor</span>
        <h1 className="page-title">Change mentor</h1>
        <p className="lede">Pip and Dex teach the same lessons. Switching keeps your answers, current drill and history.</p>
      </div>
    </header>
    <div className="stack" style={{ gap: 18, maxWidth: 640 }}>
      <MentorPicker value={me.mentor} onPick={async (m) => {
        if (m === me.mentor) return
        setError('')
        try {
          onUser((await setMentor(m)).user!)
          onToast(`${MENTORS[m].name} is your mentor now`)
        } catch (err) { setError((err as Error).message) }
      }} />
      {error && <p className="form-error">{error}</p>}
      {me.mentor && <MentorSays mentor={me.mentor}>{MENTORS[me.mentor].intro}</MentorSays>}
    </div>
  </main>
}
