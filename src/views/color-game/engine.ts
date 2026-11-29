import { createDailyRng, getDailyDateKey } from '@/utils/daily-seed'
import type { ColorFormat, ColorRound, ColorSwatch, GridSize, HslValue } from './types'

export const TIME_ATTACK_START_SECONDS = 45
export const TIME_ATTACK_BONUS_SECONDS = 2
export const TIME_ATTACK_PENALTY_SECONDS = 3
export const MAX_LIFELINES = 2
export const DAILY_COLOR_ROUNDS = 10

export const FUN_HEX_EASTER_EGGS: readonly Array<{ hex: string; r: number; g: number; b: number; label: string }> = [
  { hex: '#BADA55', r: 186, g: 218, b: 85, label: 'Badass Lime' },
  { hex: '#C0FFEE', r: 192, g: 255, b: 238, label: 'Fresh Coffee Mint' },
  { hex: '#DECADE', r: 222, g: 202, b: 222, label: 'Retro Decade Lavender' },
  { hex: '#FACADE', r: 250, g: 202, b: 222, label: 'Glass Facade Pink' },
]

export function isFunHexEgg(hex: string): boolean {
  const normalized = hex.toUpperCase()
  return FUN_HEX_EASTER_EGGS.some((item) => item.hex === normalized)
}

export function clampChannel(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(255, Math.round(n)))
}

export function toHexChannel(n: number): string {
  return clampChannel(n).toString(16).padStart(2, '0').toUpperCase()
}

export function rgbToHsl(r: number, g: number, b: number): HslValue {
  const rn = clampChannel(r) / 255
  const gn = clampChannel(g) / 255
  const bn = clampChannel(b) / 255

  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const delta = max - min

  let h = 0
  if (delta !== 0) {
    if (max === rn) {
      h = ((gn - bn) / delta) % 6
    } else if (max === gn) {
      h = (bn - rn) / delta + 2
    } else {
      h = (rn - gn) / delta + 4
    }
    h = Math.round(h * 60)
    if (h < 0) h += 360
  }

  const l = (max + min) / 2
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1))

  return {
    h,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

export function createSwatch(r: number, g: number, b: number): ColorSwatch {
  const cr = clampChannel(r)
  const cg = clampChannel(g)
  const cb = clampChannel(b)
  const hslValue = rgbToHsl(cr, cg, cb)
  return {
    r: cr,
    g: cg,
    b: cb,
    rgb: `rgb(${cr}, ${cg}, ${cb})`,
    hex: `#${toHexChannel(cr)}${toHexChannel(cg)}${toHexChannel(cb)}`,
    hsl: `hsl(${hslValue.h}°, ${hslValue.s}%, ${hslValue.l}%)`,
    hslValue,
  }
}

export function randomColorSwatch(rng: () => number = Math.random): ColorSwatch {
  const r = Math.floor(rng() * 256)
  const g = Math.floor(rng() * 256)
  const b = Math.floor(rng() * 256)
  return createSwatch(r, g, b)
}

export function formatColorSwatch(swatch: ColorSwatch, format: ColorFormat): string {
  if (format === 'rgb') return swatch.rgb
  if (format === 'hex') return swatch.hex
  return swatch.hsl
}

export function buildColorRound(
  gridSize: GridSize,
  rng: () => number = Math.random,
): ColorRound {
  const hitPunEgg = rng() < 0.03
  const target = hitPunEgg
    ? (() => {
        const picked =
          FUN_HEX_EASTER_EGGS[Math.floor(rng() * FUN_HEX_EASTER_EGGS.length)] ??
          FUN_HEX_EASTER_EGGS[0]
        return createSwatch(picked.r, picked.g, picked.b)
      })()
    : randomColorSwatch(rng)
  const list: ColorSwatch[] = [target]
  const seen = new Set<string>([target.hex])

  let guard = 0
  while (list.length < gridSize && guard < 200) {
    guard += 1
    const candidate = randomColorSwatch(rng)
    if (!seen.has(candidate.hex)) {
      seen.add(candidate.hex)
      list.push(candidate)
    }
  }
  let fallbackSeed = 17
  while (list.length < gridSize) {
    fallbackSeed = (fallbackSeed + 47) % 256
    const fallback = createSwatch(fallbackSeed, (fallbackSeed * 3) % 256, (255 - fallbackSeed) % 256)
    if (!seen.has(fallback.hex)) {
      seen.add(fallback.hex)
      list.push(fallback)
    }
  }

  // Fisher-Yates shuffle
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const temp = list[i]
    list[i] = list[j]
    list[j] = temp
  }

  return { target, options: list }
}

export function applyFiftyFifty(
  options: readonly ColorSwatch[],
  targetHex: string,
  alreadyEliminated: Record<string, boolean>,
  rng: () => number = Math.random,
): Record<string, boolean> {
  const remainingWrong = options.filter(
    (opt) => opt.hex !== targetHex && !alreadyEliminated[opt.hex],
  )
  if (remainingWrong.length === 0) {
    return { ...alreadyEliminated }
  }

  const removeCount = Math.max(1, Math.floor(remainingWrong.length / 2))
  const pool = [...remainingWrong]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const temp = pool[i]
    pool[i] = pool[j]
    pool[j] = temp
  }

  const nextEliminated: Record<string, boolean> = { ...alreadyEliminated }
  for (let i = 0; i < removeCount; i++) {
    nextEliminated[pool[i].hex] = true
  }
  return nextEliminated
}

export function getComboMultiplier(streak: number): number {
  if (streak >= 6) return 3
  if (streak >= 3) return 2
  return 1
}

export function getRoundPoints(gridSize: GridSize, nextStreak: number): number {
  const base = gridSize === 9 ? 3 : gridSize === 6 ? 2 : 1
  return base * getComboMultiplier(nextStreak)
}

export function buildDailyColorRound(
  dateKey: string = getDailyDateKey(),
  roundNumber: number = 1,
  gridSize: GridSize = 6,
): ColorRound {
  const rng = createDailyRng(`color-game-${dateKey}-r${roundNumber}-g${gridSize}`)
  return buildColorRound(gridSize, rng)
}

export function getFormatAccuracy(hits: number, attempts: number): number {
  if (attempts <= 0) return 0
  return Math.round((hits / attempts) * 100)
}

export const MAX_PALETTE_HISTORY = 12

export function formatColorPaletteSummary(
  swatches: readonly ColorSwatch[],
  score: number,
  mode: ColorGameMode,
): string {
  if (swatches.length === 0) return ''
  const modeLabel =
    mode === 'daily_seed'
      ? 'Daily Seed'
      : mode === 'time_attack'
        ? 'Time Attack'
        : 'Tự do'
  const hexList = swatches.map((item) => item.hex).join(' · ')
  return `🎨 Color Game [${modeLabel}] — ${score} điểm (${swatches.length} màu):\n${hexList}`
}

export function describeColorReadingHint(target: ColorSwatch, format: ColorFormat): string {
  if (format === 'hsl') {
    const { h, s, l } = target.hslValue
    const satDesc = s < 25 ? 'nhạt gần xám' : s >= 70 ? 'rất rực' : 'vừa'
    const lightDesc = l < 32 ? 'khá tối' : l > 72 ? 'rất sáng' : 'sáng vừa'
    return `💡 Vạch trắng chỉ tông ${h}° (0° Đỏ · 60° Vàng · 120° Lục · 180° Ngọc · 240° Dương · 300° Tím) · Độ tươi ${satDesc}, ${lightDesc}.`
  }

  const channels = [
    { name: 'Đỏ (R)', value: target.r },
    { name: 'Lục (G)', value: target.g },
    { name: 'Lam (B)', value: target.b },
  ].sort((a, b) => b.value - a.value)

  const avgPercent = Math.round(((target.r + target.g + target.b) / (3 * 255)) * 100)
  const brightnessHint = avgPercent >= 70 ? 'màu sáng' : avgPercent <= 30 ? 'màu tối' : 'độ sáng vừa'
  const dominantDiff = channels[0].value - channels[2].value

  if (dominantDiff < 28) {
    return `💡 3 kênh R/G/B gần bằng nhau (${brightnessHint} ~${avgPercent}%), ít lệch tông.`
  }

  const mixHint =
    channels[0].value - channels[1].value < 35
      ? `pha mạnh ${channels[0].name} + ${channels[1].name}`
      : `trội nhất ${channels[0].name}`

  if (format === 'hex') {
    const rHex = target.hex.slice(1, 3)
    const gHex = target.hex.slice(3, 5)
    const bHex = target.hex.slice(5, 7)
    return `💡 Cặp Hex R=${rHex} · G=${gHex} · B=${bHex} (00 yếu → FF mạnh) — ${mixHint}, ${brightnessHint}.`
  }

  return `💡 Nhìn 3 thanh kênh: ${mixHint} · ${brightnessHint} (~${avgPercent}%).`
}

export function buildWrongPickFeedback(
  choice: ColorSwatch,
  target: ColorSwatch,
  format: ColorFormat,
): string {
  const pickedCode = formatColorSwatch(choice, format)
  if (format === 'hsl') {
    const dL = choice.hslValue.l - target.hslValue.l
    const dS = choice.hslValue.s - target.hslValue.s
    if (Math.abs(dL) >= 12) {
      return `Chưa đúng! Ô vừa chọn là ${pickedCode} (${dL > 0 ? 'sáng hơn' : 'tối hơn'} mục tiêu).`
    }
    if (Math.abs(dS) >= 15) {
      return `Chưa đúng! Ô vừa chọn là ${pickedCode} (${dS > 0 ? 'rực hơn' : 'nhạt hơn'} mục tiêu).`
    }
    return `Chưa đúng! Ô vừa chọn là ${pickedCode} — lệch tông màu so với ${target.hslValue.h}°.`
  }

  const diffs = [
    { label: 'Đỏ', diff: choice.r - target.r },
    { label: 'Lục', diff: choice.g - target.g },
    { label: 'Lam', diff: choice.b - target.b },
  ].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))

  const top = diffs[0]
  if (Math.abs(top.diff) >= 20) {
    const dir = top.diff > 0 ? `nhiều ${top.label} hơn` : `ít ${top.label} hơn`
    return `Chưa đúng! Ô đó là ${pickedCode} (${dir} so với mục tiêu).`
  }
  return `Chưa đúng! Ô đó là ${pickedCode} — khá gần rồi, kiểm tra lại sắc độ!`
}
