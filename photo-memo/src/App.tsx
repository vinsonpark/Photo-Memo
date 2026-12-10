import { useEffect, useRef } from "react"

import { MemoPanel } from "@/components/memo-panel"
import { PhotoStage } from "@/components/photo-stage"
import { RowEditorDialog } from "@/components/row-editor-dialog"
import { Toaster, toast } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useEngine } from "@/hooks/use-engine"

export function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const refs = {
    stageWrapRef: useRef<HTMLDivElement | null>(null),
    stageRef: useRef<HTMLDivElement | null>(null),
    videoRef: useRef<HTMLVideoElement | null>(null),
    cameraCanvasRef: useRef<HTMLCanvasElement | null>(null),
    photoCanvasRef: useRef<HTMLCanvasElement | null>(null),
  }

  const engine = useEngine(refs)

  useEffect(() => {
    const onMessage = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail
      if (detail) toast.add({ title: detail })
    }
    window.addEventListener("photo-memo-toast", onMessage as EventListener)
    return () => window.removeEventListener("photo-memo-toast", onMessage as EventListener)
  }, [])

  const openFilePicker = () => fileInputRef.current?.click()

  return (
    <Toaster>
      <TooltipProvider>
        <div className="flex h-svh w-full flex-col overflow-hidden bg-background md:flex-row">
          <PhotoStage engine={engine} refs={refs} onImportClick={openFilePicker} />
          <MemoPanel
            engine={engine}
            onImportClick={openFilePicker}
            onRequestSave={() => engine.save(false)}
          />
        </div>
        <RowEditorDialog engine={engine} />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (file) engine.importFile(file)
          }}
        />
      </TooltipProvider>
    </Toaster>
  )
}

export default App
