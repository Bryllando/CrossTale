import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const primary = 'http://127.0.0.1:8787'

// During a local upgrade a previous backend may still own the default port.
// Prefer the default again as soon as it serves the current API.
async function proxyTarget(fallback?: string) {
  if (!fallback || !/^\d{1,5}$/.test(fallback)) return primary
  const alternate = 'http://127.0.0.1:' + fallback
  const check = (url: string) =>
    fetch(url + '/api/membership', { redirect: 'error', signal: AbortSignal.timeout(4000) })
      .then((response) => response.status)
      .catch(() => 0)
  const [current, next] = await Promise.all([check(primary), check(alternate)])
  if (current === 404 && next === 401) return alternate
  return primary
}

export default defineConfig(async ({ mode, command }) => {
  const env = loadEnv(mode, '.', 'CROSSTALES_')
  const target = command === 'serve' ? await proxyTarget(env.CROSSTALES_DEV_FALLBACK_PORT) : primary
  return {
    plugins: [react(), tailwindcss()],
    build: { outDir: env.CROSSTALES_DIST || 'dist' },
    server: {
      headers: { 'X-CrosSTales-API': target },
      proxy: { '/api': target },
      // The local Rust toolchain and compiler caches contain thousands of directories.
      watch: { ignored: ['**/.tools/**', '**/.qa/**', '**/server/target/**', '**/data/**'] },
    },
  }
})
