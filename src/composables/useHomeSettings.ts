import { computed, ref, watch } from 'vue'
import { isRetroThemeUnlocked } from '@/utils/easter-eggs'

export type VibeThemeId = 'cosmos' | 'emerald' | 'sunset' | 'arctic' | 'retro'
export type LauncherViewMode = 'grid' | 'list'
export type LauncherSortMode = 'featured' | 'alpha' | 'recent'

export interface VibeThemeOption {
  id: VibeThemeId
  name: string
  tagline: string
  swatches: [string, string, string]
}

export const VIBE_THEMES: readonly VibeThemeOption[] = [
  {
    id: 'cosmos',
    name: 'Deep Cosmos',
    tagline: 'Xanh tinh vân & Tím neon nguyên bản',
    swatches: ['#060e20', '#6dddff', '#d277ff'],
  },
  {
    id: 'emerald',
    name: 'Emerald Synth',
    tagline: 'Ngọc lục bảo & Vàng hổ phách dịu mắt',
    swatches: ['#041312', '#34d399', '#fbbf24'],
  },
  {
    id: 'sunset',
    name: 'Sunset Noir',
    tagline: 'Đêm huyền bí, Cam hoàng hôn & San hô',
    swatches: ['#120b14', '#fb923c', '#f43f5e'],
  },
  {
    id: 'arctic',
    name: 'Arctic Light',
    tagline: 'Giao diện sáng biên tập tương phản cao',
    swatches: ['#f1f5f9', '#0284c7', '#7c3aed'],
  },
] as const

export const RETRO_THEME_OPTION: VibeThemeOption = {
  id: 'retro',
  name: 'Retro CRT 🕹️',
  tagline: 'Màn hình Phosphor bí mật (Konami Code)',
  swatches: ['#030a04', '#39ff14', '#ffb000'],
}

const VALID_THEMES = new Set<string>([...VIBE_THEMES.map((t) => t.id), 'retro'])

const KEYS = {
  userName: 'vibe:user-name',
  userRole: 'vibe:user-role',
  enableParticles: 'vibe:enable-particles',
  sidebarCollapsed: 'vibe:sidebar-collapsed',
  theme: 'vibe:theme',
  viewMode: 'vibe:view-mode',
  sortMode: 'vibe:sort-mode',
  devMode: 'vibe:dev-mode',
} as const

function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSetItem(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function safeReadBoolean(key: string, fallback: boolean): boolean {
  const raw = safeGetItem(key)
  if (raw === null) return fallback
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'boolean' ? parsed : fallback
  } catch {
    return fallback
  }
}

function readStoredViewMode(): LauncherViewMode {
  const saved = safeGetItem(KEYS.viewMode)
  return saved === 'list' ? 'list' : 'grid'
}

function readStoredSortMode(): LauncherSortMode {
  const saved = safeGetItem(KEYS.sortMode)
  if (saved === 'alpha' || saved === 'recent') return saved
  return 'featured'
}

function readStoredTheme(): VibeThemeId {
  const saved = safeGetItem(KEYS.theme)
  if (saved && VALID_THEMES.has(saved)) {
    return saved as VibeThemeId
  }
  return 'cosmos'
}

export function applyThemeToDocument(theme: VibeThemeId) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme)
  }
}

const sharedDevMode = ref(safeReadBoolean(KEYS.devMode, false))

export function useDevMode() {
  function setDevMode(next: boolean) {
    sharedDevMode.value = next
    safeSetItem(KEYS.devMode, JSON.stringify(next))
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('vibe:dev-mode-changed', { detail: next }))
    }
  }

  function syncDevModeFromStorage() {
    sharedDevMode.value = safeReadBoolean(KEYS.devMode, false)
  }

  return {
    devMode: sharedDevMode,
    setDevMode,
    syncDevModeFromStorage,
  }
}

export function useHomeSettings() {
  const userName = ref(safeGetItem(KEYS.userName) || 'Quản trị viên')
  const userRole = ref(safeGetItem(KEYS.userRole) || 'Nhà phát triển')
  const enableParticles = ref(safeGetItem(KEYS.enableParticles) !== 'false')
  const isSidebarCollapsed = ref(safeReadBoolean(KEYS.sidebarCollapsed, false))
  const theme = ref<VibeThemeId>(readStoredTheme())
  const viewMode = ref<LauncherViewMode>(readStoredViewMode())
  const sortMode = ref<LauncherSortMode>(readStoredSortMode())
  const isSettingsOpen = ref(false)
  const retroUnlocked = ref(isRetroThemeUnlocked())
  const { devMode, setDevMode, syncDevModeFromStorage } = useDevMode()
  syncDevModeFromStorage()

  const availableThemes = computed(() =>
    retroUnlocked.value ? [...VIBE_THEMES, RETRO_THEME_OPTION] : [...VIBE_THEMES],
  )

  applyThemeToDocument(theme.value)

  watch(userName, (val) => safeSetItem(KEYS.userName, val))
  watch(userRole, (val) => safeSetItem(KEYS.userRole, val))
  watch(enableParticles, (val) => safeSetItem(KEYS.enableParticles, val.toString()))
  watch(isSidebarCollapsed, (val) => safeSetItem(KEYS.sidebarCollapsed, JSON.stringify(val)))
  watch(theme, (val) => {
    if (val === 'retro') {
      retroUnlocked.value = true
    }
    safeSetItem(KEYS.theme, val)
    applyThemeToDocument(val)
  })
  watch(viewMode, (val) => safeSetItem(KEYS.viewMode, val))
  watch(sortMode, (val) => safeSetItem(KEYS.sortMode, val))

  function toggleSidebar() {
    isSidebarCollapsed.value = !isSidebarCollapsed.value
  }

  function unlockAndActivateRetro() {
    retroUnlocked.value = true
    theme.value = 'retro'
  }

  return {
    userName,
    userRole,
    enableParticles,
    isSidebarCollapsed,
    theme,
    availableThemes,
    retroUnlocked,
    devMode,
    setDevMode,
    viewMode,
    sortMode,
    isSettingsOpen,
    toggleSidebar,
    unlockAndActivateRetro,
  }
}
