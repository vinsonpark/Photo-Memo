import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)

// 오프라인 앱 셸 캐시. 프로덕션 배포에서만 등록한다.
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !location.hostname.startsWith("localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // 오프라인 캐시 없이도 앱은 동작한다.
    })
  })
}
