import type { ModeId } from './modes'

export interface Theme {
  sky: [top: string, bottom: string]
  cloud: string
  brick: string
  brickDark: string
  mortar: string
  trim: string
  /** Between the keys. */
  gap: string
  /** Colour of a key and of its letter. Earlier ones are repeated to make them common. */
  keys: [key: string, letter: string][]
  panel: [top: string, bottom: string]
}

const BUBBLEGUM: Theme = {
  sky: ['#2a63cf', '#a9dcff'], cloud: '#ffffff',
  brick: '#7d4fe0', brickDark: '#6a3bd0', mortar: '#c9b2ff', trim: '#f4ecff',
  gap: '#8c1f68',
  keys: [
    ['#f76fb8', '#5b1650'], ['#f76fb8', '#5b1650'], ['#e0449b', '#ffe3f3'], ['#e0449b', '#ffe3f3'],
    ['#fbd9ec', '#5b2a6b'], ['#fbd9ec', '#5b2a6b'], ['#fff4fa', '#5b2a6b'], ['#ffe27a', '#7a4a10'],
    ['#8fe3cf', '#17594c'], ['#b9a0ff', '#38207c'],
  ],
  panel: ['#ff9fd0', '#f76fb8'],
}

const CHOCOLATE: Theme = {
  sky: ['#2b5bb8', '#ffdcb8'], cloud: '#fff4e6',
  brick: '#6b3a26', brickDark: '#55291a', mortar: '#a8704f', trim: '#ffe9cf',
  gap: '#2c130c',
  keys: [
    ['#7a4328', '#ffe6c9'], ['#7a4328', '#ffe6c9'], ['#4d2517', '#ffdcb8'], ['#4d2517', '#ffdcb8'],
    ['#b87345', '#3a1a0d'], ['#b87345', '#3a1a0d'], ['#fff0db', '#5a2c18'], ['#ff8fc4', '#5b1650'],
  ],
  panel: ['#ffb3d6', '#f58abb'],
}

const MIDNIGHT: Theme = {
  sky: ['#0d1136', '#6a3f9c'], cloud: '#8d6cc4',
  brick: '#2b2a63', brickDark: '#201f50', mortar: '#5f63b8', trim: '#8ff0ff',
  gap: '#0b0b26',
  keys: [
    ['#3a3580', '#c9d4ff'], ['#3a3580', '#c9d4ff'], ['#252457', '#9fb0ff'], ['#252457', '#9fb0ff'],
    ['#5b45b0', '#f0eaff'], ['#d4439c', '#ffe3f3'], ['#2fb5c4', '#062a3a'],
  ],
  panel: ['#f277ba', '#c63d90'],
}

export const THEMES: Record<ModeId, Theme> = { easy: BUBBLEGUM, normal: CHOCOLATE, hard: MIDNIGHT }

/** Darker below 1, lighter above 1. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const part = (shift: number) => Math.max(0, Math.min(255, Math.round(((n >> shift) & 255) * k)))
  return `rgb(${part(16)}, ${part(8)}, ${part(0)})`
}
