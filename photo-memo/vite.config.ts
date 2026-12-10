import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages 하위 저장소 경로에 맞춘 배포.base는 GitHub Pages의 하위 저장소 경로(/Photo-Memo/)에 맞춥니다.
  base: "/Photo-Memo/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
