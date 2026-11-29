<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import AppSidebar from '@/components/AppSidebar.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import { useHomeSettings } from '@/composables/useHomeSettings'
import { useParticlesBackground } from '@/composables/useParticlesBackground'
import { useDailyChallengeStore } from '@/stores/useDailyChallengeStore'
import { usePagesStore } from '@/stores/usePagesStore'
import type { PageEntry } from '@/types/page'
import { getSeasonalGreeting, unlockSecret } from '@/utils/easter-eggs'
import { hasOpenDialog, isEditableEventTarget } from '@/utils/keyboard'
import { pickSurprisePage } from '@/utils/launcher'
import DailyHubCard from './DailyHubCard.vue'
import HomeAppCard from './components/HomeAppCard.vue'

interface AppVisualMeta {
  icon: string
  accent: string
  accentLight: string
  badge: string
  tags: string[]
  featured?: boolean
  priority?: number
}

const APP_VISUALS: Record<string, AppVisualMeta> = {
  ngare: {
    icon: '🧭',
    accent: '#6dddff',
    accentLight: '#0369a1',
    badge: 'Flagship RPG',
    tags: ['Phím 1–4 nhanh', 'Life Recap', 'Pinia Persist'],
    featured: true,
    priority: 1,
  },
  'co-tuong': {
    icon: '♟️',
    accent: '#fbbf24',
    accentLight: '#b45309',
    badge: 'AI Minimax',
    tags: ['10 Cờ Thế tàn cuộc', 'Chép biên bản', 'AI 3 cấp & Web Audio'],
    featured: true,
    priority: 2,
  },
  'saigon-tycoon': {
    icon: '🎲',
    accent: '#34d399',
    accentLight: '#047857',
    badge: '40 Ô Sài Gòn',
    tags: ['Luật quốc tế', 'Bot AI & Đấu giá', 'Đài Radio Lo-Fi'],
    featured: true,
    priority: 3,
  },
  'anime-farm': {
    icon: '🌾',
    accent: '#a3e635',
    accentLight: '#4d7c0f',
    badge: 'Isometric 2.5D',
    tags: ['6 cây màu nước', 'Kéo thả gieo hạt', 'Kho & Đơn hàng'],
    featured: true,
    priority: 4,
  },
  'oop-flashcards': {
    icon: '🎴',
    accent: '#38bdf8',
    accentLight: '#0284c7',
    badge: 'Quiz + 32 Thẻ',
    tags: ['Quiz trắc nghiệm', 'Tiến độ OOP/SOLID', 'Lọc chưa thuộc'],
    priority: 5,
  },
  'hom-nay-an-gi': {
    icon: '🍜',
    accent: '#fb7185',
    accentLight: '#be123c',
    badge: 'Food Roulette',
    tags: ['Lọc buổi ăn & giá', 'Lịch sử 10 món', 'Web Audio mượt'],
    priority: 6,
  },
  'oracle-tarot': {
    icon: '🔮',
    accent: '#d277ff',
    accentLight: '#7c3aed',
    badge: 'Trải bài 1 & 3 lá',
    tags: ['Quá khứ-Hiện-Tương lai', 'Lá Ngược/Xuôi', 'Nhật ký 10 lần bói'],
    priority: 7,
  },
  'neon-typing': {
    icon: '⌨️',
    accent: '#22d3ee',
    accentLight: '#0e7490',
    badge: '5 Bộ Từ Vựng',
    tags: ['Tiếng Việt có dấu', 'Biểu đồ 10 ván WPM', 'Sudden Death 3 mạng'],
    priority: 8,
  },
  'mini-piano': {
    icon: '🎹',
    accent: '#c084fc',
    accentLight: '#7e22ce',
    badge: 'Polyphony Synth',
    tags: ['Đa âm & Sustain', 'Lưu 5 bản thu', 'Thử thách giai điệu'],
    priority: 9,
  },
  'color-game': {
    icon: '🎨',
    accent: '#f472b6',
    accentLight: '#be185d',
    badge: 'RGB · HEX · HSL',
    tags: ['Phím tắt 1–9 & H/R', 'Copy mã màu', 'Thống kê độ chính xác'],
    priority: 10,
  },
}

const CATEGORY_META: Record<string, { label: string; icon: string }> = {
  all: { label: 'Tất cả', icon: '✨' },
  game: { label: 'Trò chơi', icon: '🎮' },
  tool: { label: 'Công cụ', icon: '🛠️' },
  education: { label: 'Học tập', icon: '🎓' },
  creative: { label: 'Sáng tạo', icon: '🎨' },
  spiritual: { label: 'Tâm linh', icon: '🔮' },
}

const router = useRouter()
const store = usePagesStore()
const dailyChallengeStore = useDailyChallengeStore()
const searchQuery = ref('')
const selectedCategory = ref('all')
const onlyShowFavorites = ref(false)
const activeSidebarSection = ref<'home' | 'favorites' | 'categories'>('home')
const isCategorySpotlight = ref(false)
const searchInputRef = ref<HTMLInputElement | null>(null)
const controlsToolbarRef = ref<HTMLElement | null>(null)
let categorySpotlightTimer: ReturnType<typeof setTimeout> | null = null

const {
  userName,
  userRole,
  enableParticles,
  isSidebarCollapsed,
  theme,
  availableThemes,
  viewMode,
  sortMode,
  isSettingsOpen,
  toggleSidebar,
  unlockAndActivateRetro,
} = useHomeSettings()

const seasonalGreeting = getSeasonalGreeting()

function launchSurpriseApp() {
  const pool = filteredPages.value.length > 0 ? filteredPages.value : store.pages
  const picked = pickSurprisePage(pool, lastVisitedPage.value?.slug ?? null)
  if (picked && router) {
    void router.push(picked.path)
  }
}

const canvasRef = ref<HTMLCanvasElement | null>(null)
const { init: initParticles } = useParticlesBackground(canvasRef, enableParticles)

function getCategoryLabel(category: string): string {
  return CATEGORY_META[category]?.label ?? category
}

function getCategoryIcon(category: string): string {
  return CATEGORY_META[category]?.icon ?? '📦'
}

function getAppVisual(page: PageEntry): AppVisualMeta {
  return (
    APP_VISUALS[page.slug] ?? {
      icon: getCategoryIcon(page.category),
      accent: '#6dddff',
      accentLight: '#0284c7',
      badge: getCategoryLabel(page.category),
      tags: [getCategoryLabel(page.category)],
      priority: 99,
    }
  )
}

function getThemeAccent(page: PageEntry): string {
  const visual = getAppVisual(page)
  return theme.value === 'arctic' ? visual.accentLight : visual.accent
}

function triggerCategorySpotlight() {
  isCategorySpotlight.value = true
  if (categorySpotlightTimer) clearTimeout(categorySpotlightTimer)
  categorySpotlightTimer = setTimeout(() => {
    isCategorySpotlight.value = false
    categorySpotlightTimer = null
  }, 2200)
}

function setView(view: 'home' | 'favorites' | 'categories') {
  activeSidebarSection.value = view
  if (view === 'home') {
    onlyShowFavorites.value = false
    selectedCategory.value = 'all'
    searchQuery.value = ''
    isCategorySpotlight.value = false
    if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  } else if (view === 'favorites') {
    onlyShowFavorites.value = true
    isCategorySpotlight.value = false
  } else {
    onlyShowFavorites.value = false
    triggerCategorySpotlight()
    const toolbarEl = controlsToolbarRef.value ?? document.querySelector('.controls-toolbar')
    if (toolbarEl && typeof toolbarEl.scrollIntoView === 'function') {
      toolbarEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    void nextTick(() => {
      const targetPill =
        toolbarEl?.querySelector<HTMLButtonElement>('.cat-pill.active') ??
        toolbarEl?.querySelector<HTMLButtonElement>('.cat-pill')
      targetPill?.focus({ preventScroll: true })
    })
  }
}

function selectCategoryPill(category: string) {
  onlyShowFavorites.value = false
  selectedCategory.value = category
  activeSidebarSection.value = category === 'all' ? 'home' : 'categories'
}

function openPalette() {
  window.dispatchEvent(new CustomEvent('vibe:open-palette'))
}

function handleClearData() {
  store.clearUserData()
  dailyChallengeStore.clearProgress()
}

const categories = computed(() => {
  const cats = new Set(store.pages.map((p) => p.category))
  return ['all', ...Array.from(cats)]
})

function countByCategory(category: string): number {
  if (category === 'all') return store.pages.length
  return store.pages.filter((p) => p.category === category).length
}

const featuredPages = computed(() =>
  store.pages
    .filter((page) => APP_VISUALS[page.slug]?.featured)
    .sort((a, b) => (APP_VISUALS[a.slug]?.priority ?? 99) - (APP_VISUALS[b.slug]?.priority ?? 99)),
)

const lastVisitedPage = computed<PageEntry | null>(() => store.recentlyViewedPages[0] ?? null)

const filteredPages = computed(() => {
  let list = store.pages
  if (onlyShowFavorites.value) {
    list = list.filter((p) => store.isFavorite(p.slug))
  }
  const q = searchQuery.value.trim().toLowerCase()
  const matched = list.filter((page) => {
    const visual = getAppVisual(page)
    const matchesQuery =
      q.length === 0 ||
      page.name.toLowerCase().includes(q) ||
      page.description.toLowerCase().includes(q) ||
      visual.tags.some((t) => t.toLowerCase().includes(q))
    const matchesCategory =
      selectedCategory.value === 'all' || page.category === selectedCategory.value
    return matchesQuery && matchesCategory
  })

  if (sortMode.value === 'alpha') {
    return [...matched].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  }

  if (sortMode.value === 'recent') {
    const recentIndex = new Map(store.recentlyViewedSlugs.map((slug, idx) => [slug, idx]))
    return [...matched].sort((a, b) => {
      const ia = recentIndex.get(a.slug) ?? 999
      const ib = recentIndex.get(b.slug) ?? 999
      if (ia !== ib) return ia - ib
      return a.name.localeCompare(b.name, 'vi')
    })
  }

  return [...matched].sort((a, b) => {
    const pa = APP_VISUALS[a.slug]?.priority ?? 99
    const pb = APP_VISUALS[b.slug]?.priority ?? 99
    if (pa !== pb) return pa - pb
    return a.name.localeCompare(b.name, 'vi')
  })
})

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key === '/' && !isEditableEventTarget(e.target) && !hasOpenDialog()) {
    e.preventDefault()
    searchInputRef.value?.focus()
  }
}

function handleRetroActivated() {
  unlockAndActivateRetro()
}

onMounted(() => {
  if (store.pages.length === 0) {
    void store.loadPages()
  }
  initParticles()
  if (seasonalGreeting.id) {
    unlockSecret(seasonalGreeting.id)
  }
  window.addEventListener('keydown', handleGlobalKeydown)
  window.addEventListener('vibe:theme-retro-activated', handleRetroActivated)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('vibe:theme-retro-activated', handleRetroActivated)
  if (categorySpotlightTimer) {
    clearTimeout(categorySpotlightTimer)
    categorySpotlightTimer = null
  }
})
</script>

<template>
  <div class="vibe-layout">
    <canvas
      ref="canvasRef"
      class="nebula-canvas"
    />

    <!-- Hoa mai vàng rơi khi ghé thăm dịp Tết Nguyên Đán -->
    <div
      v-if="seasonalGreeting.isTet"
      class="tet-petals"
      aria-hidden="true"
    >
      <span
        v-for="idx in 8"
        :key="`tet-petal-${idx}`"
        class="tet-petal"
        :style="{ left: `${idx * 11.5}%`, animationDelay: `${idx * 0.7}s` }"
      >🌼</span>
    </div>

    <AppSidebar
      :is-sidebar-collapsed="isSidebarCollapsed"
      :user-name="userName"
      :user-role="userRole"
      :only-show-favorites="onlyShowFavorites"
      :selected-category="selectedCategory"
      :search-query="searchQuery"
      :total-apps="store.pages.length"
      :favorite-count="store.favoritePages.length"
      :theme="theme"
      :active-section="activeSidebarSection"
      @toggle-sidebar="toggleSidebar"
      @open-settings="isSettingsOpen = true"
      @open-achievements="router?.push('/achievements')"
      @set-view="setView"
      @update:theme="theme = $event"
    />

    <main class="content-hub">
      <!-- Thanh điều hướng nhanh dành riêng cho Mobile (< 768px) -->
      <div class="mobile-topbar">
        <div class="m-brand">
          <span class="m-logo">V</span>
          <div>
            <strong>Vibe Platform</strong>
            <small>{{ store.pages.length }} mini-apps</small>
          </div>
        </div>
        <div class="m-actions">
          <button
            type="button"
            class="m-btn"
            aria-label="Tìm nhanh"
            @click="openPalette"
          >
            ⌘
          </button>
          <button
            type="button"
            class="m-btn"
            :class="{ active: onlyShowFavorites }"
            @click="onlyShowFavorites = !onlyShowFavorites"
          >
            ⭐ {{ store.favoritePages.length }}
          </button>
          <RouterLink
            to="/achievements"
            class="m-btn"
            aria-label="Hồ sơ & Thành tựu"
          >
            🏆
          </RouterLink>
          <button
            type="button"
            class="m-btn"
            aria-label="Mở cài đặt"
            @click="isSettingsOpen = true"
          >
            ⚙️
          </button>
        </div>
      </div>

      <!-- Hero Banner & Quick Theme Bar -->
      <header class="hub-hero">
        <div class="hero-top-row">
          <div class="eyebrow-group">
            <div class="eyebrow-pill">
              <span class="pulse-dot" />
              <span>DIGITAL CURATOR · VIBE PLATFORM</span>
            </div>
            <div
              v-if="seasonalGreeting.id"
              class="seasonal-pill"
              :title="seasonalGreeting.subtitle"
            >
              {{ seasonalGreeting.badge }}
            </div>
          </div>

          <div
            class="quick-theme-bar"
            role="group"
            aria-label="Chọn nhanh chủ đề màu"
          >
            <button
              v-for="t in availableThemes"
              :key="t.id"
              type="button"
              class="theme-dot-btn"
              :class="{ active: theme === t.id }"
              :title="`Chủ đề: ${t.name}`"
              @click="theme = t.id"
            >
              <span
                class="dot-fill"
                :style="{ background: `linear-gradient(135deg, ${t.swatches[1]}, ${t.swatches[2]})` }"
              />
            </button>
          </div>
        </div>

        <div class="hero-main">
          <div class="hero-copy">
            <h1 class="display-title">
              Khám phá <span class="text-glow">vũ trụ Mini-Apps</span> &amp; Trò chơi tương tác.
            </h1>
            <p class="body-text">
              Bộ sưu tập game chiến thuật, mô phỏng và công cụ học tập chạy tức thì trên trình duyệt — tự động lưu tiến trình và hỗ trợ 4 giao diện màu.
            </p>
          </div>

          <div class="hero-right">
            <div class="telemetry-row">
              <div class="kpi-card">
                <span class="kpi-icon">📦</span>
                <div>
                  <strong class="kpi-val">{{ store.pages.length }}</strong>
                  <span class="kpi-lbl">Ứng dụng</span>
                </div>
              </div>
              <div class="kpi-card">
                <span class="kpi-icon">⭐</span>
                <div>
                  <strong class="kpi-val">{{ store.favoritePages.length }}</strong>
                  <span class="kpi-lbl">Đã ghim</span>
                </div>
              </div>
              <div class="kpi-card">
                <span class="kpi-icon">⚡</span>
                <div>
                  <strong class="kpi-val">{{ store.recentlyViewedPages.length }}</strong>
                  <span class="kpi-lbl">Gần đây</span>
                </div>
              </div>
            </div>

            <RouterLink
              v-if="lastVisitedPage"
              :to="lastVisitedPage.path"
              class="resume-banner"
            >
              <span class="resume-icon">{{ getAppVisual(lastVisitedPage).icon }}</span>
              <div class="resume-copy">
                <small>TIẾP TỤC TRẢI NGHIỆM</small>
                <strong>{{ lastVisitedPage.name }}</strong>
              </div>
              <span class="resume-go">Mở lại →</span>
            </RouterLink>
          </div>
        </div>
      </header>

      <!-- Trung tâm Nhiệm vụ Hằng Ngày & Thành tích Liên Ứng dụng -->
      <DailyHubCard />

      <!-- Khu vực Tâm Điểm Nổi Bật -->
      <section
        v-if="!onlyShowFavorites && selectedCategory === 'all' && !searchQuery && featuredPages.length > 0"
        class="spotlight-strip"
      >
        <div class="spotlight-head">
          <span class="spotlight-tag">🔥 TÂM ĐIỂM NỔI BẬT</span>
          <span class="spotlight-sub">4 tựa game có chiều sâu chiến thuật &amp; đồ họa đặc sắc nhất</span>
        </div>
        <div class="spotlight-grid">
          <RouterLink
            v-for="fp in featuredPages"
            :key="`spot-${fp.slug}`"
            :to="fp.path"
            class="spotlight-item"
            :style="{ '--item-accent': getThemeAccent(fp) }"
          >
            <span class="spot-icon">{{ getAppVisual(fp).icon }}</span>
            <div class="spot-info">
              <div class="spot-top">
                <strong>{{ fp.name }}</strong>
                <span class="spot-badge">{{ getAppVisual(fp).badge }}</span>
              </div>
              <p>{{ fp.description }}</p>
            </div>
            <span class="spot-arrow">→</span>
          </RouterLink>
        </div>
      </section>

      <!-- Thanh Tìm kiếm, Bộ lọc & Chế độ hiển thị -->
      <section
        ref="controlsToolbarRef"
        class="controls-toolbar"
        :class="{ 'is-spotlight': isCategorySpotlight }"
      >
        <div class="toolbar-top">
          <div class="search-box">
            <span class="s-icon">🔍</span>
            <input
              ref="searchInputRef"
              v-model="searchQuery"
              type="search"
              placeholder="Tìm ứng dụng, thể loại, tính năng... (Nhấn / hoặc Ctrl+K)"
              aria-label="Tìm kiếm ứng dụng"
            >
            <button
              v-if="searchQuery"
              type="button"
              class="clear-search"
              title="Xóa từ khóa"
              @click="searchQuery = ''"
            >
              ✕
            </button>
            <kbd
              v-else
              class="search-kbd"
            >/</kbd>
          </div>

          <div class="view-controls">
            <div
              class="segmented-control"
              role="group"
              aria-label="Sắp xếp"
            >
              <button
                type="button"
                :class="{ active: sortMode === 'featured' }"
                @click="sortMode = 'featured'"
              >
                Nổi bật
              </button>
              <button
                type="button"
                :class="{ active: sortMode === 'alpha' }"
                @click="sortMode = 'alpha'"
              >
                A–Z
              </button>
              <button
                type="button"
                :class="{ active: sortMode === 'recent' }"
                @click="sortMode = 'recent'"
              >
                Gần đây
              </button>
            </div>

            <div
              class="segmented-control"
              role="group"
              aria-label="Chế độ hiển thị"
            >
              <button
                type="button"
                :class="{ active: viewMode === 'grid' }"
                title="Dạng lưới có ảnh bìa"
                @click="viewMode = 'grid'"
              >
                ⊞
              </button>
              <button
                type="button"
                :class="{ active: viewMode === 'list' }"
                title="Dạng danh sách gọn"
                @click="viewMode = 'list'"
              >
                ☰
              </button>
            </div>

            <button
              type="button"
              class="surprise-btn"
              title="Mở ngẫu nhiên một mini-app"
              @click="launchSurpriseApp"
            >
              🎲 Ngẫu nhiên
            </button>
          </div>
        </div>

        <div class="category-pills">
          <button
            v-for="cat in categories"
            :key="cat"
            type="button"
            class="cat-pill"
            :class="{ active: !onlyShowFavorites && selectedCategory === cat }"
            @click="selectCategoryPill(cat)"
          >
            <span>{{ getCategoryIcon(cat) }}</span>
            <span>{{ getCategoryLabel(cat) }}</span>
            <span class="cat-count">{{ countByCategory(cat) }}</span>
          </button>

          <button
            type="button"
            class="cat-pill fav-pill"
            :class="{ active: onlyShowFavorites }"
            @click="onlyShowFavorites = !onlyShowFavorites"
          >
            <span>⭐</span>
            <span>Yêu thích</span>
            <span class="cat-count">{{ store.favoritePages.length }}</span>
          </button>
        </div>
      </section>

      <!-- Danh sách Ứng dụng chính -->
      <section class="app-section">
        <div class="section-header">
          <h2 class="section-label">
            {{ onlyShowFavorites ? '⭐ Ứng dụng yêu thích đã ghim' : 'Danh sách mini-app' }}
          </h2>
          <span class="result-count">
            Hiển thị <strong>{{ filteredPages.length }}</strong> / {{ store.pages.length }} ứng dụng
          </span>
        </div>

        <div
          v-if="filteredPages.length > 0"
          class="app-grid"
          :class="{ 'is-list': viewMode === 'list' }"
        >
          <HomeAppCard
            v-for="page in filteredPages"
            :key="page.slug"
            :page="page"
            :visual="getAppVisual(page)"
            :card-accent="getThemeAccent(page)"
            :category-icon="getCategoryIcon(page.category)"
            :category-label="getCategoryLabel(page.category)"
            :is-favorite="store.isFavorite(page.slug)"
            :view-mode="viewMode"
            @toggle-favorite="store.toggleFavorite"
          />
        </div>

        <div
          v-else
          class="empty-state"
        >
          <div class="empty-icon">
            🪐
          </div>
          <h3>Không tìm thấy ứng dụng phù hợp</h3>
          <p>Thử đổi từ khóa tìm kiếm hoặc chuyển sang danh mục khác.</p>
          <button
            type="button"
            class="reset-filter-btn"
            @click="setView('home')"
          >
            Xem lại tất cả ứng dụng
          </button>
        </div>
      </section>

      <!-- Khu vực Ghim & Hoạt động gần đây -->
      <div class="secondary-grid">
        <section class="mini-panel">
          <div class="panel-head">
            <h3>⭐ Yêu thích đã ghim</h3>
            <span class="panel-count">{{ store.favoritePages.length }}</span>
          </div>
          <div
            v-if="store.favoritePages.length"
            class="mini-list"
          >
            <RouterLink
              v-for="p in store.favoritePages"
              :key="p.slug"
              :to="p.path"
              class="mini-item"
            >
              <span class="mini-emoji">{{ getAppVisual(p).icon }}</span>
              <div class="mini-text">
                <strong>{{ p.name }}</strong>
                <small>{{ getCategoryLabel(p.category) }}</small>
              </div>
              <span class="m-icon">↗</span>
            </RouterLink>
          </div>
          <p
            v-else
            class="dim-text"
          >
            Bấm biểu tượng ngôi sao ☆ trên thẻ ứng dụng để ghim truy cập nhanh tại đây.
          </p>
        </section>

        <section class="mini-panel">
          <div class="panel-head">
            <h3>⚡ Hoạt động gần đây</h3>
            <span class="panel-count">{{ store.recentlyViewedPages.length }}</span>
          </div>
          <div
            v-if="store.recentlyViewedPages.length"
            class="mini-list"
          >
            <RouterLink
              v-for="p in store.recentlyViewedPages"
              :key="p.slug"
              :to="p.path"
              class="mini-item"
            >
              <span class="mini-emoji">{{ getAppVisual(p).icon }}</span>
              <div class="mini-text">
                <strong>{{ p.name }}</strong>
                <small>{{ getAppVisual(p).badge }}</small>
              </div>
              <span class="m-icon">→</span>
            </RouterLink>
          </div>
          <p
            v-else
            class="dim-text"
          >
            Các ứng dụng bạn vừa trải nghiệm sẽ tự động lưu lịch sử tại đây.
          </p>
        </section>
      </div>
    </main>

    <SettingsModal
      v-model="isSettingsOpen"
      :user-name="userName"
      :user-role="userRole"
      :enable-particles="enableParticles"
      :theme="theme"
      @update:user-name="userName = $event"
      @update:user-role="userRole = $event"
      @update:enable-particles="enableParticles = $event"
      @update:theme="theme = $event"
      @clear-data="handleClearData"
    />
  </div>
</template>

<style scoped>
.vibe-layout {
  display: flex;
  width: 100%;
  min-height: 100dvh;
  overflow-x: clip;
  background:
    radial-gradient(circle at 15% 10%, var(--primary-soft) 0%, transparent 40%),
    radial-gradient(circle at 86% 18%, var(--accent-soft) 0%, transparent 42%),
    var(--bg);
  color: var(--text);
  font-family: 'Inter', sans-serif;
  position: relative;
}

.nebula-canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 0;
}

.content-hub {
  flex: 1;
  min-width: 0;
  max-width: 1440px;
  margin: 0 auto;
  padding: 2rem 2.75rem 4rem;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 1.85rem;
}

/* Mobile Topbar */
.mobile-topbar {
  display: none;
  align-items: center;
  justify-content: space-between;
  padding: 0.72rem 0.95rem;
  border-radius: 16px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
}

.m-brand {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.m-logo {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: var(--text-inverse);
  font-family: 'Manrope', sans-serif;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}

.m-brand strong {
  display: block;
  font-size: 0.95rem;
}

.m-brand small {
  color: var(--text-dim);
  font-size: 0.74rem;
}

.m-actions {
  display: flex;
  gap: 0.42rem;
}

.m-btn {
  padding: 0.44rem 0.72rem;
  border-radius: 10px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--text);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.m-btn.active {
  border-color: var(--primary);
  color: var(--primary);
}

/* Hero Section */
.hub-hero {
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
  padding: 1.85rem 2.15rem;
  border-radius: 24px;
  background: var(--surface-glass);
  border: 1px solid var(--outline);
  box-shadow: var(--shadow-card);
  backdrop-filter: blur(16px);
}

.hero-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.eyebrow-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.8rem;
  border-radius: 999px;
  background: var(--primary-soft);
  border: 1px solid var(--outline-strong);
  color: var(--primary);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 1.2px;
}

.eyebrow-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.seasonal-pill {
  padding: 0.28rem 0.72rem;
  border-radius: 999px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-glow);
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 700;
}

.tet-petals {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 2;
}

.tet-petal {
  position: absolute;
  top: -28px;
  font-size: 1rem;
  opacity: 0;
  animation: tetFall 11s linear infinite;
}

@keyframes tetFall {
  0% { transform: translateY(-20px) rotate(0deg); opacity: 0; }
  12% { opacity: 0.85; }
  88% { opacity: 0.75; }
  100% { transform: translateY(102dvh) rotate(280deg); opacity: 0; }
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 8px var(--primary);
}

.quick-theme-bar {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.28rem 0.45rem;
  border-radius: 999px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
}

.theme-dot-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  padding: 3px;
  border: 1.5px solid transparent;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.18s ease, border-color 0.18s ease;
}

.theme-dot-btn:hover {
  transform: scale(1.12);
}

.theme-dot-btn.active {
  border-color: var(--primary);
}

.dot-fill {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  display: block;
}

.hero-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 2rem;
}

.hero-copy {
  max-width: 660px;
}

.display-title {
  font-family: 'Manrope', sans-serif;
  font-size: clamp(1.85rem, 3.1vw, 2.7rem);
  font-weight: 800;
  line-height: 1.15;
  margin-bottom: 0.7rem;
}

.text-glow {
  background: linear-gradient(90deg, var(--primary) 0%, var(--accent) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.body-text {
  color: var(--text-dim);
  font-size: 0.98rem;
  line-height: 1.62;
}

.hero-right {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  flex-shrink: 0;
}

.telemetry-row {
  display: flex;
  gap: 0.7rem;
}

.kpi-card {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.78rem 1rem;
  border-radius: 15px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  min-width: 124px;
}

.kpi-icon {
  font-size: 1.3rem;
}

.kpi-val {
  display: block;
  font-family: 'Manrope', sans-serif;
  font-size: 1.25rem;
  font-weight: 800;
  line-height: 1.1;
  color: var(--text);
}

.kpi-lbl {
  font-size: 0.72rem;
  color: var(--text-dim);
}

.resume-banner {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0.95rem;
  border-radius: 14px;
  background: var(--primary-soft);
  border: 1px solid var(--outline-strong);
  text-decoration: none;
  color: var(--text);
  transition: var(--transition-fast);
}

.resume-banner:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 24px -8px var(--primary-glow);
}

.resume-icon {
  font-size: 1.4rem;
}

.resume-copy {
  flex: 1;
  min-width: 0;
}

.resume-copy small {
  display: block;
  font-size: 0.64rem;
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--primary);
}

.resume-copy strong {
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}

.resume-go {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--primary);
  white-space: nowrap;
}

/* Spotlight Strip */
.spotlight-strip {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.spotlight-head {
  display: flex;
  align-items: baseline;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.spotlight-tag {
  font-family: 'Manrope', sans-serif;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 1.5px;
  color: var(--primary);
}

.spotlight-sub {
  font-size: 0.84rem;
  color: var(--text-dim);
}

.spotlight-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 0.85rem;
}

.spotlight-item {
  --item-accent: var(--primary);
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.95rem 1.1rem;
  border-radius: 18px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  text-decoration: none;
  color: inherit;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), border-color 0.2s ease, box-shadow 0.2s ease;
  box-shadow: var(--shadow-card);
}

.spotlight-item:hover {
  transform: translateY(-3px);
  border-color: var(--item-accent);
}

.spot-icon {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 12px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.45rem;
}

.spot-info {
  flex: 1;
  min-width: 0;
}

.spot-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.45rem;
  margin-bottom: 0.2rem;
}

.spot-top strong {
  font-family: 'Manrope', sans-serif;
  font-size: 0.92rem;
  line-height: 1.25;
}

.spot-badge {
  flex-shrink: 0;
  font-size: 0.65rem;
  font-weight: 700;
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  background: var(--bg-sidebar);
  color: var(--item-accent);
  border: 1px solid var(--outline);
}

.spot-info p {
  font-size: 0.78rem;
  color: var(--text-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spot-arrow {
  color: var(--item-accent);
  font-weight: 800;
  font-size: 1.1rem;
  transition: transform 0.2s ease;
}

.spotlight-item:hover .spot-arrow {
  transform: translateX(4px);
}

/* Search, View & Category Controls */
.controls-toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  border-radius: 20px;
  transition: box-shadow 0.25s ease, background-color 0.25s ease;
}

.controls-toolbar.is-spotlight {
  padding: 0.75rem;
  background: var(--primary-soft);
  box-shadow:
    0 0 0 2px var(--primary),
    0 0 28px var(--primary-glow);
}

.toolbar-top {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.search-box {
  flex: 1;
  min-width: min(100%, 240px);
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
  padding: 0.7rem 1.05rem;
  border-radius: 15px;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  transition: var(--transition-fast);
}

.search-box:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-soft);
}

.search-box input {
  background: none;
  border: none;
  color: var(--text);
  font-size: 0.94rem;
  width: 100%;
  outline: none;
}

.search-box input::placeholder {
  color: var(--text-muted);
}

.clear-search {
  background: var(--bg-elevated);
  border: none;
  color: var(--text-dim);
  width: 24px;
  height: 24px;
  border-radius: 50%;
  cursor: pointer;
  font-size: 0.74rem;
}

.search-kbd {
  padding: 0.14rem 0.5rem;
  border-radius: 6px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--text-dim);
  font-size: 0.74rem;
  font-family: monospace;
}

.view-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.segmented-control {
  display: inline-flex;
  gap: 0.2rem;
  padding: 0.24rem;
  border-radius: 13px;
  background: var(--bg-sidebar);
  border: 1px solid var(--outline);
}

.segmented-control button {
  padding: 0.42rem 0.72rem;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: var(--transition-fast);
}

.segmented-control button.active {
  background: var(--primary);
  color: var(--text-inverse);
}

.category-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.48rem 0.9rem;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--text-dim);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-fast);
}

.cat-pill:hover {
  border-color: var(--outline-strong);
  color: var(--text);
}

.cat-pill.active {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--text-inverse);
  box-shadow: 0 0 16px var(--primary-glow);
}

.cat-count {
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  background: var(--bg-elevated);
  color: var(--text);
  font-size: 0.7rem;
  font-weight: 700;
}

.cat-pill.active .cat-count {
  background: var(--bg-card);
  color: var(--text);
}

.fav-pill.active {
  background: var(--accent);
  border-color: var(--accent);
  box-shadow: 0 0 16px var(--accent-glow);
}

/* App Section & Storefront Cards */
.app-section {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.section-label {
  font-family: 'Manrope', sans-serif;
  text-transform: uppercase;
  letter-spacing: 2px;
  font-size: 0.84rem;
  color: var(--text-dim);
}

.result-count {
  font-size: 0.84rem;
  color: var(--text-dim);
}

.result-count strong {
  color: var(--primary);
}

.app-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
  gap: 1.35rem;
}

.app-grid.is-list {
  grid-template-columns: minmax(0, 1fr);
  gap: 0.85rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* Secondary Grid */
.secondary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.35rem;
}

.mini-panel {
  background: var(--bg-sidebar);
  border-radius: 20px;
  padding: 1.35rem;
  border: 1px solid var(--outline);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1rem;
}

.panel-head h3 {
  font-family: 'Manrope', sans-serif;
  font-size: 0.98rem;
  font-weight: 800;
}

.panel-count {
  padding: 0.14rem 0.55rem;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--primary);
}

.mini-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.mini-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.68rem 0.88rem;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  border-radius: 14px;
  text-decoration: none;
  color: var(--text);
  transition: var(--transition-fast);
}

.mini-item:hover {
  border-color: var(--primary);
  transform: translateX(4px);
}

.mini-emoji {
  font-size: 1.3rem;
}

.mini-text {
  flex: 1;
  min-width: 0;
}

.mini-text strong {
  display: block;
  font-size: 0.88rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mini-text small {
  font-size: 0.74rem;
  color: var(--text-dim);
}

.m-icon {
  color: var(--primary);
  font-weight: 700;
}

.dim-text {
  color: var(--text-dim);
  font-size: 0.85rem;
  line-height: 1.5;
}

.empty-state {
  text-align: center;
  padding: 3.5rem 1.5rem;
  background: var(--surface-glass);
  border-radius: 24px;
  border: 1px dashed var(--outline-strong);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.empty-icon {
  font-size: 3rem;
}

.empty-state h3 {
  font-family: 'Manrope', sans-serif;
  font-size: 1.18rem;
}

.empty-state p {
  color: var(--text-dim);
  font-size: 0.88rem;
}

.reset-filter-btn {
  margin-top: 0.4rem;
  padding: 0.62rem 1.2rem;
  border-radius: 12px;
  background: var(--primary);
  border: none;
  color: var(--text-inverse);
  font-weight: 700;
  cursor: pointer;
}

@media (max-width: 1180px) {
  .hero-main {
    flex-direction: column;
    align-items: flex-start;
  }

  .hero-right {
    width: 100%;
  }

  .telemetry-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .content-hub {
    padding: 0.95rem 0.95rem 3rem;
    gap: 1.25rem;
  }

  .mobile-topbar {
    display: flex;
  }

  .hub-hero {
    padding: 1.25rem;
  }

  .telemetry-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .app-grid.is-list .card-content {
    flex-direction: column;
    align-items: stretch;
  }

  .secondary-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.surprise-btn {
  padding: 0.5rem 0.9rem;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--outline);
  color: var(--primary);
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: var(--transition-fast);
}

.surprise-btn:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}
</style>
