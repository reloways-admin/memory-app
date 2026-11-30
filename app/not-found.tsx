import Link from "next/link";
import { messagesFor, viewerLang } from "@/lib/i18n";

export default async function NotFound() {
  const t = messagesFor(await viewerLang());
  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      <p className="font-display text-2xl">{t.common.notFound}</p>
      <Link href="/" className="mt-6 inline-block text-soft underline-offset-4 hover:underline">
        {t.common.home}
      </Link>
    </div>
  );
}
