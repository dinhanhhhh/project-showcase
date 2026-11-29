import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  SECRET_CATALOG,
  advanceKonamiBuffer,
  getSeasonalGreeting,
  isRetroThemeUnlocked,
  isTetSeason,
  readSecretsState,
  unlockSecret,
} from '@/utils/easter-eggs'
import { buildColorRound, isFunHexEgg } from '@/views/color-game/engine'
import { findBestMoveWithTelemetry, isLoneSoldierWin } from '@/views/co-tuong/engine'
import type { BoardState } from '@/views/co-tuong/types'
import { SECRET_SONG_PRESET, detectSecretMelodyTrigger } from '@/views/mini-piano/engine'
import { ALL_ENDINGS } from '@/views/ngare/data/endings'
import { GameEngine } from '@/views/ngare/engine'
import { THE_DEVELOPER_CARD } from '@/views/oracle-tarot/data'
import { drawOracleReading } from '@/views/oracle-tarot/engine'

describe('Easter Eggs, Secret Registry & Portfolio Features', () => {
  beforeEach(() => {
    localStorage.clear()
    const app = createApp({})
    const pinia = createPinia()
    pinia.use(piniaPluginPersistedstate)
    app.use(pinia)
    setActivePinia(pinia)
  })

  it('matches exact Konami Code sequence and unlocks Retro CRT persistence', () => {
    let buffer: string[] = []
    const seq = [
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ArrowLeft',
      'ArrowRight',
      'B',
      'A',
    ]

    for (let i = 0; i < seq.length; i++) {
      const res = advanceKonamiBuffer(buffer, seq[i]!)
      buffer = res.nextBuffer
      expect(res.matched).toBe(i === seq.length - 1)
    }

    const unlocked = unlockSecret('konami_crt')
    expect(unlocked.newlyUnlocked).toBe(true)
    expect(isRetroThemeUnlocked()).toBe(true)
    expect(readSecretsState().unlockedIds).toContain('konami_crt')
    expect(SECRET_CATALOG.length).toBeGreaterThanOrEqual(16)
  })

  it('detects Night Owl and Tet Spring seasonal greetings accurately', () => {
    const midnight = new Date(2026, 6, 15, 2, 30, 0)
    const nightRes = getSeasonalGreeting(midnight)
    expect(nightRes.id).toBe('night_owl')
    expect(nightRes.isNightOwl).toBe(true)

    const tetDay = new Date(2026, 1, 17, 10, 0, 0) // 2026-02-17
    expect(isTetSeason(tetDay)).toBe(true)
    const tetRes = getSeasonalGreeting(tetDay)
    expect(tetRes.id).toBe('tet_spring')
    expect(tetRes.isTet).toBe(true)

    const regularNoon = new Date(2026, 6, 15, 13, 0, 0)
    expect(getSeasonalGreeting(regularNoon).id).toBeNull()
  })

  it('detects Co Tuong lone-soldier win and returns AI search telemetry', () => {
    const loneSoldierBoard: BoardState = {
      pieces: [
        { id: 'r_gen', side: 'red', type: 'general', position: { file: 4, rank: 9 } },
        { id: 'r_sol', side: 'red', type: 'soldier', position: { file: 4, rank: 1 } },
        { id: 'b_gen', side: 'black', type: 'general', position: { file: 4, rank: 0 } },
      ],
    }
    expect(isLoneSoldierWin(loneSoldierBoard, 'red')).toBe(true)
    expect(isLoneSoldierWin(loneSoldierBoard, 'black')).toBe(false)

    const telemetry = findBestMoveWithTelemetry(loneSoldierBoard, 'black', 'medium', () => 0.5)
    expect(telemetry.move).not.toBeNull()
    expect(telemetry.depth).toBe(2)
    expect(telemetry.nodesVisited).toBeGreaterThan(0)
    expect(telemetry.thinkTimeMs).toBeGreaterThanOrEqual(1)
  })

  it('unlocks secret Ngare Vibe Platform ending for young skilled Tech Founder', async () => {
    const engine = new GameEngine()
    await engine.newGame('Trương Đình Anh', 'programmer')
    engine.state!.age = 28
    engine.state!.stats.skill = 98
    engine.state!.currentLevel = 'Nhà Sáng Lập Công Nghệ (Tech Founder)'

    const ending = engine.calculateEnding()
    expect(ALL_ENDINGS).toHaveLength(16)
    expect(ending.id).toBe('vibe_founder')
    expect(readSecretsState().unlockedIds).toContain('ngare_vibe_founder')
  })

  it('supports Color Game pun hex egg, Mini Piano secret motifs, and Oracle The Developer card', async () => {
    // Color Game rare pun hex round
    let colorStep = 0
    const punRng = () => {
      colorStep += 1
      if (colorStep <= 2) return 0.01
      return ((colorStep * 0.17) % 0.9) + 0.05
    }
    const punRound = buildColorRound(6, punRng)
    expect(isFunHexEgg(punRound.target.hex)).toBe(true)
    expect(punRound.options.some((opt) => opt.hex === punRound.target.hex)).toBe(true)

    // Mini Piano melody motif detection
    expect(detectSecretMelodyTrigger(['G', 'C', 'C', 'D', 'C', 'F', 'E'])).toBe('birthday')
    expect(detectSecretMelodyTrigger(['C', 'D', 'E', 'C', 'C', 'D', 'E', 'C'])).toBe('butterfly')
    expect(detectSecretMelodyTrigger(['C', 'D', 'E'])).toBeNull()
    expect(SECRET_SONG_PRESET.notes.length).toBeGreaterThanOrEqual(12)

    // Oracle Tarot rare triple The Developer spread
    const tripleDev = drawOracleReading(3, true, () => 0.01)
    expect(tripleDev).toHaveLength(3)
    expect(tripleDev.every((slot) => slot.card.id === THE_DEVELOPER_CARD.id)).toBe(true)
    await nextTick()
  })
})
