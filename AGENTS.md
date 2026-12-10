# Photo Memo — 에이전트 지침

## 스택
- Vite + React + TypeScript (`photo-memo/`), Tailwind CSS v4, Base UI(primitive), shadcn 스타일 `base-maia`
- 아이콘: Hugeicons (`@hugeicons/core-free-icons`) — 아이콘은 `HugeiconsIcon`으로 렌더, 버튼 내부 아이콘은 `data-icon` 속성 사용
- 배포: GitHub Actions → GitHub Pages (`/Photo-Memo/`)

## shadcn/ui 규칙 (필수)
- **UI 컴포넌트를 직접 만들지 것.** 먼저 `npx shadcn add <component>`으로 설치된 기본 컴포넌트를 사용한다.
- `src/components/ui/` 안의 shadcn 생성 파일은 수정하지 않는다. 행동/모양을 추가해야 하면 props, 클래스 병합(`cn`), `data-slot` 속성, 렌더 조합으로만 확장한다. 정말로 수정이 필요하면 shadcn 스킬의 규칙을 먼저 확인할 것.
- 모든 shadcn 관련 작업(컴포넌트 추가·수정·디버깅·리뷰)에는 **반드시 `shadcn` 스킬을 로드**하고 `references` 규칙(`rules/composition.md`, `styling.md`, `forms.md`, `icons.md` 등)을 지킬 것.
- 형태 조합: `Field`/`FieldGroup`/`FieldLabel`, `InputGroup`/`InputGroupAddon`/`InputGroupButton`, `TooltipProvider`, `Popover`+`Calendar` 등 조합 패턴을 우선 사용한다.
- 간격은 `gap-*`만 사용(`space-*` 금지), 아이콘은 `data-icon="inline-start"`, 색은 시맨틱 토큰(`bg-background`, `text-muted-foreground`, `text-primary` 등)만 사용한다.
- 새 컴포넌트 설치 후 빌드/lint: `cd photo-memo && npm run build && npm run lint`
- 커스텀 CSS(inline `style`, 별도 `.css` 파일)는 canvas 오버레이 같이 불가피한 경우만 허용. DOM UI는 클래스만 사용한다.

## Impeccable (디자인 스킬)
- 이 프로젝트의 UI 폴리싱/피드백은 `impeccable` 스킬로 진행한다. UI 변경 후 훅(report)이 지적하면 우선 해결한다.
- UI 작업 전 `shadcn` 스킬과 함께 `impeccable` 스킬을 적용한다.
