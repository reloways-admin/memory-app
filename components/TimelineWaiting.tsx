/**
 * While the timeline is still on its way (app/page.tsx, components/CalmHome.tsx): the page above it
 * is already shown, and this holds its place, quietly, until the memories come.
 */
export function TimelineWaiting({ title, note }: { title: string; note: string }) {
  return (
    <section aria-busy="true" className="mt-14 px-4 pb-44 md:px-0">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <p role="status" className="mt-1.5 text-[13px] text-soft">
        {note}
      </p>
      <div className="mt-6 grid animate-pulse grid-cols-3 gap-2 md:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="aspect-square rounded-[var(--radius)] bg-raised" />
        ))}
      </div>
    </section>
  );
}
