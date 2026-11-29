export function printRecruiterConsoleGreeting() {
  if (typeof window === 'undefined' || typeof console === 'undefined') return
  if (import.meta.env.MODE === 'test') return

  const banner = [
    ' __      ___ _          _____  _       _    __                      ',
    ' \\ \\    / (_) |        |  __ \\| |     | |  / _|                     ',
    '  \\ \\  / / _| |__   ___| |__) | | __ _| |_| |_ ___  _ __ _ __ ___   ',
    '   \\ \\/ / | | \'_ \\ / _ \\  ___/| |/ _` | __|  _/ _ \\| \'_ ` _ \\  ',
    '    \\  /  | | |_) |  __/ |    | | (_| | |_| || (_) | | | | | | | ',
    '     \\/   |_|_.__/ \\___|_|    |_|\\__,_|\\__|_| \\___/|_| |_| |_| ',
  ].join('\n')

  console.log(
    `%c${banner}`,
    'color: #6dddff; font-family: monospace; font-weight: bold;',
  )
  console.log(
    '%c👋 Chào mừng nhà tuyển dụng & đồng nghiệp đến với Vibe Platform!',
    'color: #34d399; font-size: 13px; font-weight: bold;',
  )
  console.log(
    '%c🛠️ Stack: Vue 3 (Script Setup) · TypeScript Strict (Zero any) · Pinia Persist · Zod · Web Audio · Canvas 2.5D',
    'color: #cbd5e1; font-size: 12px;',
  )
  console.log(
    '%c🥚 Mẹo bí mật: Thử nhấn Ctrl+K rồi gõ /matrix, /party, /about-dev hoặc nhập Konami Code (↑↑↓↓←→←→BA)!',
    'color: #fbbf24; font-size: 12px;',
  )
}
