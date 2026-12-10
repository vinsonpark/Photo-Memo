import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "cn"
import { useEngine, type EngineRefs } from "@/hooks/use-engine"

type Engine = ReturnType<typeof useEngine>

interface Props {
  engine: Engine
  refs: EngineRefs
  onImportClick: () => void
}

/** 4:3 무대. 카메라 미리보기 Canvas와 에디터 Canvas를 하나의 스테이지에서 렌더링한다. */
export function PhotoStage({ engine, refs, onImportClick }: Props) {
  const { stageWrapRef, stageRef, videoRef, cameraCanvasRef, photoCanvasRef } = refs
  const showPlaceholder =
    engine.mode === "camera" && (engine.cameraMessage !== "" || engine.cameraRetry)

  return (
    <div className="relative min-h-0 min-w-0 flex-1">
      <div ref={stageWrapRef} className="absolute inset-0 flex items-center justify-center p-2 sm:p-4">
        <div
          ref={stageRef}
          className="relative touch-none overflow-hidden rounded-xl bg-[#111318] shadow-lg"
          onPointerDown={engine.onPointerDown}
          onPointerMove={engine.onPointerMove}
          onPointerUp={engine.onPointerUp}
          onPointerCancel={engine.onPointerCancel}
          onContextMenu={(event) => event.preventDefault()}
        >
          <video
            ref={videoRef}
            playsInline
            autoPlay
            muted
            aria-hidden="true"
            className={cn(
              "absolute inset-0 h-full w-full object-cover",
              engine.mode !== "camera" && "hidden",
            )}
          />
          <canvas
            ref={cameraCanvasRef}
            aria-hidden="true"
            className={cn("absolute inset-0 h-full w-full", engine.mode !== "camera" && "hidden")}
          />
          <canvas
            ref={photoCanvasRef}
            aria-label="사진과 메모 표 미리보기"
            className={cn("absolute inset-0 h-full w-full", engine.mode !== "editor" && "hidden")}
          />

          {showPlaceholder && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-black/45 p-4 text-center"
              onPointerDown={(event) => event.stopPropagation()}
              onPointerMove={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
            >
              <p className="text-sm font-medium text-white/95">{engine.cameraMessage}</p>
              {engine.cameraRetry && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button size="sm" onClick={engine.startCamera}>
                    카메라 켜기
                  </Button>
                  <Button size="sm" variant="secondary" onClick={onImportClick}>
                    사진 불러오기
                  </Button>
                </div>
              )}
              <p className="text-xs text-white/70">불러오기로 사진을 선택할 수도 있습니다.</p>
            </div>
          )}

          {engine.busy && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-black/45 text-sm text-white backdrop-blur-sm">
              <Spinner className="size-8 text-white" />
              <span>{engine.busyText}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
