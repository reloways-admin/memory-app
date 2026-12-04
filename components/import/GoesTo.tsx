/**
 * Where what is approved in this part of "To review" goes, so every part says so:
 * the personal area or the whole family, while the selection is on or off (app/inbox/page.tsx).
 */
export function GoesTo({ text }: { text: string }) {
  return (
    <p className="mt-2 inline-flex max-w-2xl items-start gap-2 rounded-[12px] bg-raised px-3 py-2 text-sm text-ink ring-1 ring-line">
      <span aria-hidden="true">→</span>
      <span>{text}</span>
    </p>
  );
}
