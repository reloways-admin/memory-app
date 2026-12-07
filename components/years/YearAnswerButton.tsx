"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelYears, chooseYear, undoYear } from "@/app/year-actions";

/** One admin step on the family's answers (app/years/answers): take a year back, choose one, or take a question back. */
export function YearAnswerButton({
  act,
  askId,
  memoryId,
  label,
  error,
  className,
}: {
  act: "undo" | "choose" | "cancel";
  askId: string;
  memoryId?: string;
  label: string;
  error: string;
  className: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={`${className} disabled:opacity-50`}
        onClick={() =>
          start(async () => {
            const run = act === "undo" ? undoYear(askId, memoryId) : act === "choose" ? chooseYear(askId, memoryId) : cancelYears(askId);
            const result = await run.catch(() => ({ ok: false }));
            setFailed(!result.ok);
            if (result.ok) router.refresh();
          })
        }
      >
        {label}
      </button>
      {failed && (
        <span role="alert" className="text-xs font-medium text-red-700">
          {error}
        </span>
      )}
    </>
  );
}
