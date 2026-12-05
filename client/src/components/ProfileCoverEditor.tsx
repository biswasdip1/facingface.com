import { useEffect, useRef, useState } from "react";
import { Check, Loader2, MoveVertical } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface ProfileCoverEditorProps {
  src: string;
  positionY: number;
  aspectRatio: number;
  pending: boolean;
  onPositionChange: (value: number) => void;
  onSave: () => void;
  onCancel: () => void;
}

export default function ProfileCoverEditor({ src, positionY, aspectRatio, pending, onPositionChange, onSave, onCancel }: ProfileCoverEditorProps) {
  const drag = useRef<{ pointerId: number; startY: number; position: number; height: number } | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageReady(false); setImageFailed(false); drag.current = null; }, [src]);
  const ratio = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 3;
  const position = Math.max(0, Math.min(100, Math.round(positionY)));
  const change = (value: number) => {
    if (!pending) onPositionChange(Math.max(0, Math.min(100, Math.round(value))));
  };

  return <Dialog open onOpenChange={open => { if (!open && !pending) onCancel(); }}>
    <DialogContent className="bg-card text-foreground" style={{ width: "calc(100vw - 2rem)", maxWidth: 760, maxHeight: "90dvh", overflowY: "auto" }} onEscapeKeyDown={event => { if (pending) event.preventDefault(); }} onInteractOutside={event => { if (pending) event.preventDefault(); }}>
      <DialogHeader>
        <DialogTitle>Adjust cover photo</DialogTitle>
        <DialogDescription>Drag the photo up or down, or use the position controls. Nothing changes until you save.</DialogDescription>
      </DialogHeader>
      <div className="flex justify-center rounded-xl bg-muted p-2">
        <div
          data-testid="profile-cover-preview"
          className="relative w-full overflow-hidden rounded-lg border border-border bg-background"
          style={{ aspectRatio: ratio, maxWidth: ratio * 320, touchAction: "none", userSelect: "none", cursor: pending ? "wait" : "grab" }}
          onPointerDown={event => {
            if (pending || imageFailed || !imageReady || (event.pointerType === "mouse" && event.button !== 0)) return;
            event.preventDefault();
            const height = event.currentTarget.getBoundingClientRect().height;
            drag.current = { pointerId: event.pointerId, startY: event.clientY, position, height: Math.max(1, height) };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            const active = drag.current;
            if (!active || event.pointerId !== active.pointerId || pending) return;
            change(active.position - ((event.clientY - active.startY) / active.height) * 100);
          }}
          onPointerUp={event => {
            drag.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => { drag.current = null; }}
          onLostPointerCapture={() => { drag.current = null; }}
        >
          <img src={src} alt="Cover preview" draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: `center ${position}%` }} onLoad={() => setImageReady(true)} onError={() => setImageFailed(true)} />
          {imageFailed && <p role="alert" className="absolute inset-0 flex items-center justify-center bg-background p-4 text-center text-sm">This photo could not be loaded. Cancel and choose another image.</p>}
        </div>
      </div>
      <div className="space-y-3">
        <label className="block text-sm font-semibold" htmlFor="profile-cover-position"><span className="flex items-center justify-between gap-3"><span className="inline-flex items-center gap-2"><MoveVertical size={15} aria-hidden="true" />Vertical photo position</span><output htmlFor="profile-cover-position" className="text-muted-foreground">{position}%</output></span>
          <input id="profile-cover-position" type="range" min={0} max={100} step={1} value={position} disabled={pending || imageFailed} onChange={event => change(Number(event.target.value))} aria-label="Vertical photo position" aria-valuetext={`${position}% from the top`} className="mt-3 w-full accent-[var(--ff-brand)]" />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Photo position presets">
          {([{ label: "Top", value: 0 }, { label: "Centre", value: 50 }, { label: "Bottom", value: 100 }] as const).map(preset => <button key={preset.label} type="button" aria-pressed={position === preset.value} disabled={pending || imageFailed} onClick={() => change(preset.value)} className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50">{preset.label}</button>)}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">The preview matches your current header shape. Different screen sizes may show a slightly different crop; your saved position is kept.</p>
      </div>
      <div className="flex justify-end gap-3">
        <button type="button" disabled={pending} onClick={onCancel} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50">Cancel</button>
        <button type="button" disabled={pending || imageFailed || !imageReady} onClick={onSave} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">{pending ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} aria-hidden="true" />}{pending ? "Saving…" : "Save Cover"}</button>
      </div>
    </DialogContent>
  </Dialog>;
}
