// Photo Memo 오프라인 앱 셸 캐시.
// 네트워크 우선: 배포된 새 버전이 즉시 반영되고, 오프라인일 때만 캐시를 사용한다.
const CACHE_NAME = "photo-memo-v5"
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon.svg"]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(APP_SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            // 이전 앱(vanilla PWA 포함)의 캐시까지 모두 정리.
            .filter((key) => key.startsWith("photo-memo") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
        }
        return response
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached
          if (request.mode === "navigate") {
            return caches.match("./index.html")
          }
          return Response.error()
        }),
      ),
  )
})
