import type { FaceSuggestion } from "@/app/face-actions";
import { frameInCrop } from "@/lib/faces";

/** A frame on the face the question is about, inside its square: clear even with more people near. */
export function FaceFrame({ item, crop }: { item: FaceSuggestion; crop: { size: number; x: number; y: number } }) {
  const at = frameInCrop(item.box, item.width, item.height, crop);
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute rounded-[8px] border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
      style={{ left: `${at.left}%`, top: `${at.top}%`, width: `${at.width}%`, height: `${at.height}%` }}
    />
  );
}
