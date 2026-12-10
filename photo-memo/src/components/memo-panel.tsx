import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { useEngine } from "@/hooks/use-engine"
import { LABELS, RESOLUTION_OPTIONS } from "@/lib/constants"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Calendar01Icon,
  Camera01Icon,
  ChevronDownIcon,
  ImportIcon,
  Mic01Icon,
  SaveIcon,
  TrashIcon,
} from "@hugeicons/core-free-icons"
import { cn } from "cn"

type Engine = ReturnType<typeof useEngine>

/** 오른쪽 사이드 패널: 해상도 · 촬영 · 불러오기/저장 · 메모 표 · 상태 표시. */
export function MemoPanel({
  engine,
  onImportClick,
  onRequestSave,
}: {
  engine: Engine
  onImportClick: () => void
  onRequestSave: () => void
}) {
  return (
    <aside
      aria-label="촬영 및 메모 입력"
      className="flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-t bg-card p-4 md:h-svh md:w-86 md:border-t-0 md:border-l"
    >
      <div className="flex items-center gap-2.5">
        <HugeiconsIcon icon={Camera01Icon} className="size-5 text-primary" aria-hidden />
        <h1 className="text-sm font-semibold tracking-tight">Photo Memo</h1>
      </div>

      <FieldGroup>
        <Field orientation="horizontal">
          <FieldLabel htmlFor="resolution" className="shrink-0 whitespace-nowrap">
            해상도
          </FieldLabel>
          <Select
            items={RESOLUTION_OPTIONS}
            value={String(engine.resolutionIndex)}
            onValueChange={(value) => {
              const next = Number(value)
              if (Number.isInteger(next)) engine.setResolutionIndex(next)
            }}
          >
            <SelectTrigger id="resolution" size="sm" className="w-full">
              <SelectValue placeholder="해상도 선택">
                {(value: unknown) =>
                  RESOLUTION_OPTIONS.find((option) => option.value === String(value))?.label ??
                  "해상도 선택"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="end">
              {RESOLUTION_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </FieldGroup>

      <div className="flex flex-col gap-2">
        <Button size="lg" onClick={engine.capture} disabled={engine.busy}>
          <HugeiconsIcon icon={Camera01Icon} data-icon="inline-start" aria-hidden />
          촬영
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onImportClick} disabled={engine.busy}>
            <HugeiconsIcon icon={ImportIcon} data-icon="inline-start" aria-hidden />
            불러오기
          </Button>
          <Button variant="outline" onClick={onRequestSave} disabled={engine.busy || engine.mode !== "editor"}>
            <HugeiconsIcon icon={SaveIcon} data-icon="inline-start" aria-hidden />
            저장
          </Button>
        </div>
      </div>

      <MemoFields engine={engine} />

      <p
        role="status"
        aria-live="polite"
        className="mt-auto text-xs leading-relaxed text-muted-foreground"
      >
        {engine.status}
      </p>

      <span className="sr-only" aria-live="polite">
        {engine.mode === "editor" ? "편집 모드" : "카메라 모드"}
      </span>
    </aside>
  )
}

/* ---------------- 메모 표 필드 ---------------- */

function MemoFields({ engine }: { engine: Engine }) {
  const [historyFor, setHistoryFor] = useState<number | null>(null)

  return (
    <FieldGroup className="gap-2">
      {([0, 1] as const).map((index) => (
        <Field key={index} orientation="horizontal" className="gap-2">
          <FieldLabel className="w-13 shrink-0 text-xs font-semibold text-muted-foreground">
            {LABELS[index]}
          </FieldLabel>
          <InputGroup className="rounded-lg">
            <InputGroupInput
              aria-label={LABELS[index]}
              placeholder="입력"
              value={engine.values[index] ?? ""}
              onChange={(event) => engine.setValue(index as 0 | 1, event.target.value)}
            />
            <InputGroupAddon align="inline-end" className="gap-0">
              <HistoryButton
                index={index as 0 | 1}
                engine={engine}
                open={historyFor === index}
                onOpen={(open) => setHistoryFor(open ? index : null)}
              />
              <InputGroupButton
                size="xs"
                variant="ghost"
                aria-label={`${LABELS[index]} 음성 입력`}
                title="음성 입력"
                aria-pressed={engine.listeningRow === index}
                className={cn(engine.listeningRow === index && "text-destructive")}
                onClick={() => engine.startVoiceInput(index as 0 | 1)}
              >
                <HugeiconsIcon icon={Mic01Icon} aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>
      ))}

      <Field orientation="horizontal" className="gap-2">
        <span className="w-13 shrink-0 text-xs font-semibold text-muted-foreground">
          날짜
        </span>
        <label
          htmlFor="show-date"
          className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground"
        >
          <Checkbox
            id="show-date"
            checked={engine.showDate}
            onCheckedChange={(checked) => engine.setShowDate(checked === true)}
          />
          표시
        </label>
        <DateControl engine={engine} />
      </Field>
    </FieldGroup>
  )
}

function HistoryButton({
  index,
  engine,
  open,
  onOpen,
}: {
  index: 0 | 1
  engine: Engine
  open: boolean
  onOpen: (open: boolean) => void
}) {
  const items = index === 0 ? engine.recent.location : engine.recent.content
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) listRef.current?.focus()
  }, [open])

  return (
    <Popover open={open} onOpenChange={onOpen}>
      <PopoverTrigger
        render={
          <InputGroupButton
            size="xs"
            variant="ghost"
            aria-label={`${LABELS[index]} 저장 이력`}
            title="저장 이력"
          >
            <HugeiconsIcon icon={ChevronDownIcon} aria-hidden />
          </InputGroupButton>
        }
      />
      <PopoverContent align="end" className="w-60 p-2">
        <div className="flex items-center justify-between gap-2 px-1 py-1">
          <span className="text-xs font-medium">
            {LABELS[index]} 저장 이력
          </span>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => engine.clearRecentList(index)}
          >
            <HugeiconsIcon icon={TrashIcon} data-icon="inline-start" aria-hidden />
            전체 삭제
          </Button>
        </div>
        <div ref={listRef} className="flex max-h-56 flex-col gap-0.5 overflow-y-auto outline-none">
          {items.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">
              저장 이력이 없습니다.
            </p>
          ) : (
            items.map((value) => (
              <Button
                key={value}
                variant="ghost"
                size="sm"
                className="w-full justify-start truncate text-left font-normal"
                title={value}
                onClick={() => {
                  engine.pickRecent(index, value)
                  onOpen(false)
                }}
              >
                {value}
              </Button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/* ---------------- 날짜 ---------------- */

function DateControl({ engine }: { engine: Engine }) {
  const value = engine.values[2] ?? ""
  const selected = value ? new Date(`${value}T00:00:00`) : undefined
  return (
    <Popover
      open={engine.dateEditorOpen}
      onOpenChange={(next) => {
        if (next) engine.openDateEditor()
        else engine.closeDateEditor()
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="min-w-0 flex-1 justify-between gap-1 px-2 font-normal"
            aria-label="날짜 선택"
          >
            <span className="truncate text-xs">{value || "날짜 선택"}</span>
            <HugeiconsIcon icon={Calendar01Icon} className="size-4 shrink-0 opacity-70" aria-hidden />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={(date) => {
            if (date) {
              const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
              engine.setValue(2, iso)
            }
            engine.closeDateEditor()
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
