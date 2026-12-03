"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { makeSubjectCard } from "@/app/subject-actions";

/** For admins: makes the card of the person remembered (app/subject-actions.ts). */
export function SubjectMake({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          if ((await makeSubjectCard()).ok) router.refresh();
        })
      }
      className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-60"
    >
      {label}
    </button>
  );
}
