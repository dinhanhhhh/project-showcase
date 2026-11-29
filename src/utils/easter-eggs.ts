import { z } from 'zod'

export interface SecretEggDefinition {
  id: string
  icon: string
  title: string
  hint: string
  appName: string
}

export const SECRET_CATALOG: readonly SecretEggDefinition[] = [
  {
    id: 'konami_crt',
    icon: '🕹️',
    title: 'Konami Retro CRT',
    hint: 'Nhập chuỗi phím huyền thoại ↑↑↓↓←→←→BA ở bất kỳ màn hình nào.',
    appName: 'Vibe Platform',
  },
  {
    id: 'logo_rebel',
    icon: '☕',
    title: 'Logo V Nổi Loạn',
    hint: 'Bấm liên tiếp 7 lần vào biểu tượng chữ V trên thanh bên.',
    appName: 'Vibe Platform',
  },
  {
    id: 'cmd_matrix',
    icon: '🟩',
    title: 'The Matrix Operator',
    hint: 'Mở Command Palette (Ctrl+K) và chạy lệnh /matrix.',
    appName: 'Command Palette',
  },
  {
    id: 'cmd_party',
    icon: '🎉',
    title: 'Tiệc Pháo Hoa Vibe',
    hint: 'Mở Command Palette (Ctrl+K) và chạy lệnh /party.',
    appName: 'Command Palette',
  },
  {
    id: 'cmd_about_dev',
    icon: '👨‍💻',
    title: 'Chân Dung Tác Giả',
    hint: 'Mở Command Palette (Ctrl+K) và chạy lệnh /about-dev.',
    appName: 'Command Palette',
  },
  {
    id: 'night_owl',
    icon: '🦉',
    title: 'Cú Đêm Coding',
    hint: 'Ghé thăm trang chủ Vibe Platform trong khung giờ 00:00 – 04:59.',
    appName: 'Home Launcher',
  },
  {
    id: 'tet_spring',
    icon: '🌸',
    title: 'Du Xuân Hái Lộc',
    hint: 'Mở Vibe Platform trong dịp Tết Nguyên Đán (hoa mai vàng rơi).',
    appName: 'Home Launcher',
  },
  {
    id: 'chess_lone_soldier',
    icon: '♟️',
    title: 'Tốt Thí Thành Vương',
    hint: 'Thắng AI mức Khó trong Cờ Tướng khi bên bạn chỉ còn Tướng và đúng 1 Tốt.',
    appName: 'Cờ Tướng Master',
  },
  {
    id: 'chess_hoa_plea',
    icon: '🕊️',
    title: 'Khẩu Quyết Xin Hòa',
    hint: 'Gõ chữ HOA khi đang đấu với Bot trong Cờ Tướng Master.',
    appName: 'Cờ Tướng Master',
  },
  {
    id: 'ngare_vibe_founder',
    icon: '🌐',
    title: 'Thành Lập Vibe Platform',
    hint: 'Đạt chức danh Nhà Sáng Lập Công Nghệ ở tuổi <= 30 với Kỹ năng >= 95.',
    appName: 'Ngã Rẽ Cuộc Đời',
  },
  {
    id: 'typing_author_code',
    icon: '⚡',
    title: 'Neon Overdrive x2',
    hint: 'Gõ bí danh tác giả truongdinhanh trong lúc chơi Neon Typing.',
    appName: 'Neon Typing',
  },
  {
    id: 'color_hex_pun',
    icon: '🧪',
    title: 'Hex Pun Master',
    hint: 'Bắt gặp và đoán đúng một mã màu chơi chữ hiếm (#BADA55, #C0FFEE...).',
    appName: 'Color Game',
  },
  {
    id: 'piano_melody_secret',
    icon: '🎼',
    title: 'Nhạc Sĩ Ẩn Danh',
    hint: 'Đánh đúng câu mở đầu Happy Birthday hoặc Kìa Con Bướm Vàng ở chế độ Tự do.',
    appName: 'Mini Piano',
  },
  {
    id: 'oracle_developer',
    icon: '🪪',
    title: 'Lá Bài The Developer',
    hint: 'Bắt gặp bộ 3 lá trùng lặp đặc biệt khi trải 3 lá bài Oracle Tarot.',
    appName: 'Oracle Tarot',
  },
  {
    id: 'food_instant_noodle',
    icon: '🍜',
    title: 'Định Mệnh Mì Gói',
    hint: 'Quay ngẫu nhiên 5 lần liên tiếp mà vẫn chưa chốt được món ăn.',
    appName: 'Hôm Nay Ăn Gì',
  },
  {
    id: 'farm_rain_rainbow',
    icon: '🌈',
    title: 'Cầu Vồng Sau Mưa',
    hint: 'Chạm bình tưới 10 lần trong khi trời đang mưa ở Nông Trại Anime 2.5D.',
    appName: 'Nông Trại Anime 2.5D',
  },
] as const

export const KONAMI_SEQUENCE = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
] as const

export const SECRETS_STORAGE_KEY = 'vibe:secrets'
export const RETRO_UNLOCKED_STORAGE_KEY = 'vibe:retro-unlocked'
export const FARM_RAINBOW_SECRET_KEY = 'vibe_secret_farm_rainbow'

const VALID_SECRET_IDS = new Set<string>(SECRET_CATALOG.map((s) => s.id))

const SecretsPersistSchema = z.object({
  unlockedIds: z.array(z.string()),
  unlockedAt: z.record(z.string(), z.string()),
})

export type SecretsPersistState = z.infer<typeof SecretsPersistSchema>

export function createEmptySecretsState(): SecretsPersistState {
  return { unlockedIds: [], unlockedAt: {} }
}

export function readSecretsState(storage?: Storage): SecretsPersistState {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
  if (!store) return createEmptySecretsState()

  let parsedState = createEmptySecretsState()
  try {
    const raw = store.getItem(SECRETS_STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      const check = SecretsPersistSchema.safeParse(parsed)
      if (check.success) {
        parsedState = {
          unlockedIds: check.data.unlockedIds.filter((id) => VALID_SECRET_IDS.has(id)),
          unlockedAt: { ...check.data.unlockedAt },
        }
      }
    }
  } catch {
    parsedState = createEmptySecretsState()
  }

  // Đồng bộ cờ từ các module độc lập (vd: iframe anime-farm)
  try {
    if (store.getItem(FARM_RAINBOW_SECRET_KEY) === '1' && !parsedState.unlockedIds.includes('farm_rain_rainbow')) {
      parsedState.unlockedIds.push('farm_rain_rainbow')
      parsedState.unlockedAt.farm_rain_rainbow = new Date().toISOString()
    }
  } catch {
    // Bỏ qua lỗi đọc storage
  }

  return parsedState
}

export function writeSecretsState(state: SecretsPersistState, storage?: Storage) {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
  if (!store) return
  try {
    store.setItem(SECRETS_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota errors
  }
}

export function unlockSecret(
  secretId: string,
  storage?: Storage,
): { newlyUnlocked: boolean; secret: SecretEggDefinition | null; state: SecretsPersistState } {
  const secret = SECRET_CATALOG.find((item) => item.id === secretId) ?? null
  const current = readSecretsState(storage)
  if (!secret) {
    return { newlyUnlocked: false, secret: null, state: current }
  }

  if (current.unlockedIds.includes(secretId)) {
    return { newlyUnlocked: false, secret, state: current }
  }

  const next: SecretsPersistState = {
    unlockedIds: [...current.unlockedIds, secretId],
    unlockedAt: {
      ...current.unlockedAt,
      [secretId]: new Date().toISOString(),
    },
  }
  writeSecretsState(next, storage)

  if (secretId === 'konami_crt') {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
    try {
      store?.setItem(RETRO_UNLOCKED_STORAGE_KEY, '1')
    } catch {
      // Ignore quota errors
    }
  }

  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('vibe:secret-unlocked', {
        detail: { secret },
      }),
    )
  }

  return { newlyUnlocked: true, secret, state: next }
}

export function isRetroThemeUnlocked(storage?: Storage): boolean {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
  if (!store) return false
  try {
    if (store.getItem(RETRO_UNLOCKED_STORAGE_KEY) === '1') return true
  } catch {
    return false
  }
  return readSecretsState(store).unlockedIds.includes('konami_crt')
}

export function normalizeKonamiKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key
}

export function advanceKonamiBuffer(buffer: readonly string[], key: string): {
  nextBuffer: string[]
  matched: boolean
} {
  const normalized = normalizeKonamiKey(key)
  const expected = KONAMI_SEQUENCE[buffer.length]
  if (normalized === expected) {
    const nextBuffer = [...buffer, normalized]
    if (nextBuffer.length === KONAMI_SEQUENCE.length) {
      return { nextBuffer: [], matched: true }
    }
    return { nextBuffer, matched: false }
  }
  return {
    nextBuffer: normalized === KONAMI_SEQUENCE[0] ? [normalized] : [],
    matched: false,
  }
}

export interface SeasonalGreeting {
  id: 'tet_spring' | 'night_owl' | null
  badge: string
  subtitle: string
  isTet: boolean
  isNightOwl: boolean
}

// Khung ngày Tết Âm lịch quy đổi Dương lịch (2025–2030, mùng 1 ± vài ngày du xuân)
const TET_WINDOWS: ReadonlyArray<{ start: string; end: string }> = [
  { start: '2025-01-27', end: '2025-02-04' },
  { start: '2026-02-15', end: '2026-02-23' },
  { start: '2027-02-04', end: '2027-02-12' },
  { start: '2028-01-24', end: '2028-02-01' },
  { start: '2029-02-11', end: '2029-02-19' },
  { start: '2030-02-01', end: '2030-02-09' },
]

export function isTetSeason(date: Date = new Date()): boolean {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const ymd = `${yyyy}-${mm}-${dd}`
  return TET_WINDOWS.some((win) => ymd >= win.start && ymd <= win.end)
}

export function getSeasonalGreeting(date: Date = new Date()): SeasonalGreeting {
  if (isTetSeason(date)) {
    return {
      id: 'tet_spring',
      badge: '🌸 Chúc Mừng Năm Mới — Du Xuân Hái Lộc!',
      subtitle: 'Hoa mai vàng đang rơi trên trang chủ Vibe Platform',
      isTet: true,
      isNightOwl: false,
    }
  }

  const hour = date.getHours()
  if (hour >= 0 && hour < 5) {
    return {
      id: 'night_owl',
      badge: '🦉 Cú đêm — đi ngủ đi bạn ơi!',
      subtitle: 'Code khuya nhớ giữ gìn sức khỏe nhé',
      isTet: false,
      isNightOwl: true,
    }
  }

  return {
    id: null,
    badge: '',
    subtitle: '',
    isTet: false,
    isNightOwl: false,
  }
}
