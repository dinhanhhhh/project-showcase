import { createApp } from 'vue'
import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import App from './App.vue'
import router from './router'
import { printRecruiterConsoleGreeting } from './utils/console-greeting'
import './assets/main.css'
import './assets/styles/variables.css'

const app = createApp(App)
const pinia = createPinia()
pinia.use(piniaPluginPersistedstate)

app.use(pinia)
app.use(router)

printRecruiterConsoleGreeting()

if (
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Bỏ qua lỗi đăng ký SW trong môi trường hạn chế
    })
  })
}

app.mount('#app')
