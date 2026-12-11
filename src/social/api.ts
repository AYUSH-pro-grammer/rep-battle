import { api, tz } from '../app/api'
import type { Exercise } from '../engine/types'
import type { ChallengeView, FriendProfile, FriendsReply } from './shared'

export const getFriends = () => api<FriendsReply>('/api/friends')
export const addFriend = (code: string) => api<FriendsReply & { accepted: boolean }>('/api/friends/request', { code })
export const answerFriend = (from: string, accept: boolean) => api<FriendsReply>('/api/friends/respond', { from, accept })
export const getFriend = (id: string) => api<{ profile: FriendProfile }>(`/api/friends/${id}?tz=${tz()}`).then((r) => r.profile)

export const createChallenge = (body: { friends: string[]; exercise: Exercise; target: number; days: number; tz: string }) =>
  api<{ challenge: ChallengeView }>('/api/challenges', body).then((r) => r.challenge)
export const getChallenge = (id: string) => api<{ challenge: ChallengeView }>(`/api/challenges/${id}`).then((r) => r.challenge)
export const challengeAction = (id: string, action: 'join' | 'decline' | 'post' | 'meme', body: unknown = {}) =>
  api<{ challenge: ChallengeView }>(`/api/challenges/${id}/${action}`, body).then((r) => r.challenge)

/** Shrinks a photo on this device before it's sent, so posts stay small. */
export async function shrinkPhoto(file: File, longest = 1080): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Choose a photo.')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That photo couldn’t be opened. Try a JPEG or PNG.') })
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.82)
}
