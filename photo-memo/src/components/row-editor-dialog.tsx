import { useRef } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { useEngine } from "@/hooks/use-engine"
import { LABELS } from "@/lib/constants"

type Engine = ReturnType<typeof useEngine>

/** 사진 위에서 행을 탭했을 때 열리는 위치·내용 편집 창. */
export function RowEditorDialog({ engine }: { engine: Engine }) {
  const { index, open } = engine.rowEditor
  const inputRef = useRef<HTMLInputElement>(null)

  // Enter 키로 저장하는 대신 키 입력을 핸들러로 처리한다.
  if (index < 0 || index > 1) return null

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) engine.closeRowEditor("cancel")
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{LABELS[index]}</DialogTitle>
        </DialogHeader>
        <Input
          ref={inputRef}
          autoFocus
          defaultValue={engine.values[index] ?? ""}
          placeholder="입력"
          autoComplete="off"
          autoCapitalize="sentences"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              engine.closeRowEditor("save", event.currentTarget.value)
            }
          }}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => engine.closeRowEditor("cancel")}>
            취소
          </Button>
          <Button variant="destructive" onClick={() => engine.closeRowEditor("delete")}>
            지우기
          </Button>
          <Button
            onClick={() => engine.closeRowEditor("save", inputRef.current?.value ?? "")}
          >
            저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
