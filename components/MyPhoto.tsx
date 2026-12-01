"use client";

import { useState, useTransition } from "react";
import { removeMyPhoto, setMyPhoto } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { Avatar } from "./Avatar";

const SIDE = 384;

/** The middle square of the photo, turned the way the camera held it, as a small JPEG. */
async function squareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(SIDE, side);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode"))), "image/jpeg", 0.85));
  } finally {
    bitmap.close();
  }
}

/**
 * My photo next to what I write: any photo from the phone or computer, not only Google's.
 * Removing it brings back Google's photo, or the first letter of my name.
 */
export function MyPhoto({ lang, name, face, own }: { lang: Lang; name: string; face: string | null; own: boolean }) {
  const t = MESSAGES[lang].me;
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const choose = (file: File | undefined) => {
    if (!file) return;
    setFailed(false);
    start(async () => {
      try {
        const form = new FormData();
        form.set("photo", await squareJpeg(file), "face.jpg");
        if (!(await setMyPhoto(form)).ok) setFailed(true);
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{t.photo}</h2>
      <p className="mt-1 text-sm text-soft">{t.photoHelp}</p>
      <div className="mt-4 flex items-center gap-4">
        <Avatar name={name} src={face} size={72} className={pending ? "opacity-50" : ""} />
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`btn-primary cursor-pointer rounded-full px-5 py-2.5 font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-glow ${pending ? "pointer-events-none opacity-50" : ""}`}
          >
            {pending ? t.photoSaving : face ? t.photoChange : t.photoChoose}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={pending}
              onChange={(event) => {
                choose(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          {own && !pending && (
            <button
              type="button"
              onClick={() => start(async () => void (await removeMyPhoto()))}
              className="rounded-full px-4 py-2.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink"
            >
              {t.photoRemove}
            </button>
          )}
        </div>
      </div>
      {failed && <p className="mt-2 text-sm text-red-600">{t.photoError}</p>}
    </section>
  );
}
