import { Accounts } from './accounts.ts'
import { openDatabase } from './db.ts'
import { Programs } from './programs.ts'
import { Ratings } from './ratings.ts'
import { Records } from './records.ts'
import { Social } from './social.ts'

/** Everything kept on disk: accounts, ratings and sets, in one SQLite file. */
export function openStore(path: string, now = Date.now) {
  const db = openDatabase(path)
  const records = new Records(db, now)
  return {
    db,
    accounts: new Accounts(db, now),
    ratings: new Ratings(db),
    records,
    programs: new Programs(db, records, now),
    social: new Social(db, now),
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof openStore>
