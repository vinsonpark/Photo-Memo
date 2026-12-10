# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + React + TypeScript + Tailwind v4 + shadcn (Base UI) — 기존 코드베이스가 결정해 유지 중. 배포: GitHub Pages (`/Photo-Memo/`).

## Users

현장 근로자/관리자. 이동 중 손에 든 스마트폰(Chrome/Safari)로 사진을 찍고, 그 자리에서 위치·내용·날짜를 즉시 기록해야 한다. 타이핑보다 음성·탭 위주 상호작용이 현실적이다.

## Product Purpose

4:3 사진에 반투명 유리 메모 표(위치·내용·날짜)를 얹어 하나의 JPEG로 저장하는 카메라 앱. 사진 한 장에 기록이 새겨져 별도 장부 없이도 현장을 입증할 수 있게 한다. 성공 = 현장에서 앱 하나만으로 사진+기록이 10초 안에 완료되는 것.

## Positioning

사진 위에 glass 표가 직접 합성되어 출력물 자체에 기록이 남는다(파일명에도 위치가 포함). 별도 앱·장부·후편집이 필요 없다. 오프라인(PWA)으로 현장 네트워크에 의존하지 않는다.

## Operating Context

현장(야외/건물 내부). 카메라 권한 허용, 오프라인에서도 작동해야 한다. 화면은 보통 가로 고정(매니페스트 orientation: landscape). 저장 이력(위치/내용 자동완성)는 localStorage에 축적된다. iOS는 공유 시트, Android는 다운로드 경로를 쓴다.

## Capabilities and Constraints

- 카메라 촬영(4:3 크롭, 해상도 선택), 사진 불러오기, 캔버스 오버레이(캔버스 2D 합성), 음성 입력(Web Speech API), 저장 이력, pinch zoom·패닝, PWA 오프라인.
- UI는 shadcn 기본 컴포넌트만 사용(`src/components/ui/` 수정 금지), 커스텀 CSS 금지에 가깝게 클래스만 사용.
- 캔버스 오버레이 렌더는 DOM UI 밖의 불가피한 예외.
- 날짜 표시 여부는 체크박스로 제어하며 localStorage에 저장.

## Brand Commitments

이름 "Photo Memo". 한국어 UI. 기존 토큰(preset `base-maia`, taupe/Hugeicons) 유지.

## Evidence on Hand

레거시 vanilla PWA(`legacy/`)가 전체 기능 원본. 실제 사용 사례·테스트imoni 없음 —未来的에fabricate 금지.

## Product Principles

1. 현장 속도가 전부다: 촬영→저장까지 최단 경로, 불필요 화면 전환 금지.
2. 사진이 곧 문서: 기록은 사진 안에 시각적으로 새겨진다.
3. 오프라인 우선: 네트워크가 없다는 전제로 동작한다.
4. 입력은 최소화: 음성·탭·이력 재사용으로 타이핑을 줄인다.

## Accessibility & Inclusion

한글 UI에서 라벨·aria-live·포커스 관리 등 기본 접근성 확보. 장갑 낀 손으로 쓸 수 있게 터치 목표 크기를 크게 유지.
