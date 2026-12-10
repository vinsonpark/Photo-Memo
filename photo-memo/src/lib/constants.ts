/** Photo Memo가 사진 우측 하단 모서리에 얹는 글래스 표의 비례 상수. */
export const OVERLAY = {
  panelWidth: 0.31,
  lineHeight: 0.039,
  padding: 0.007,
  margin: 0,
  labelWidth: 0.3,
  rows: 3,
} as const

export const LABELS = ["위치", "내용", "날짜"] as const

export const MAX_SOURCE_SIDE = 4096

/** select 옵션 순서와 동일한 긴 변 크기. 0은 원본(최대 MAX_SOURCE_SIDE). */
export const TARGET_LONG_SIDES = [0, 4000, 3000, 2000, 1200] as const

export const RESOLUTION_OPTIONS = [
  { value: "0", label: "원본 (최대 4096px)" },
  { value: "1", label: "4000px · 4000×3000" },
  { value: "2", label: "3000px · 3000×2250" },
  { value: "3", label: "2000px · 2000×1500" },
  { value: "4", label: "1200px · 1200×900" },
] as const

export const SETTINGS_KEY = "photoMemo.v1"
export const RECENT_KEY = "photoMemo.recent.v1"
export const MAX_RECENT = 10

export type MemoValues = [string | null, string | null, string | null]

export interface RecentInputs {
  location: string[]
  content: string[]
}
