import { Accounts } from './accounts.ts'
import { openDatabase } from './db.ts'
import { Ratings } from './ratings.ts'
import { Records } from './records.ts'

/** Everything kept on disk: accounts, ratings and sets, in one SQLite file. */
export function openStore(path: string, now = Date.now) {
  const db = openDatabase(path)
  return {
    db,
    accounts: new Accounts(db, now),
    ratings: new Ratings(db),
    records: new Records(db, now),
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof openStore>
