import Link from "next/link";
import { Suspense } from "react";
import { RouteTransition } from "./RouteTransition";
import { ScrollBars } from "./ScrollBars";
import type { Viewer } from "@/lib/auth";
import type { DemoRole } from "@/lib/demo";
import { isAdmin } from "@/lib/auth";
import type { Lang } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { NavLink } from "./NavLink";
import { UserMenu } from "./UserMenu";
import { ReviewBanner } from "./ReviewBanner";
import { AskIcon, PeopleIcon, PlusIcon, TimelineIcon, WallIcon } from "./Icons";
import { LangSwitch } from "./LangSwitch";
import { ThemeSwitch } from "./ThemeSwitch";
import type { Theme } from "@/lib/theme";

/** The frame of every signed-in page: a glass top bar, and on phones a floating bar below. */
export function Shell({
  t,
  lang,
  theme,
  calm = false,
  calmReady = false,
  canLeave = true,
  name,
  viewer,
  face,
  pendingRequests = 0,
  waiting = 0,
  demo = false,
  demoRole = null,
  children,
}: {
  t: Messages;
  lang: Lang;
  /** Light unless this device chose dark (lib/theme.ts). */
  theme: Theme;
  /** This viewer is in the quiet selection (lib/calm.ts): a quiet frame, all the memories in the menu. */
  calm?: boolean;
  /** The place shows the selection first: the menu offers the way back to it. */
  calmReady?: boolean;
  /** May leave the selection for all the memories (an admin, or someone an admin let see everything). */
  canLeave?: boolean;
  name: string;
  viewer: Viewer;
  /** Their picture (lib/member-face.ts: viewerFace): their own, Google's, else their card's close-up. */
  face: string | null;
  pendingRequests?: number;
  /** Photos this member brought in that wait for their review. */
  waiting?: number;
  demo?: boolean;
  /** In the public demo: which door the visitor came in by (lib/demo.ts), to change it. */
  demoRole?: DemoRole | null;
  children: React.ReactNode;
}) {
  return (
    <div className={`min-h-dvh min-[1120px]:pb-0 ${calm ? "" : "pb-28"}`}>
      {demo && (
        <p className="bg-glow-soft px-4 py-2 text-center text-xs font-medium text-ink">
          {t.demo.banner}
          {demoRole && (
            <>
              {" "}
              <span className="whitespace-nowrap">
                {t.demo.youAre}: {t.demo.roleShort[demoRole]} ·{" "}
                <a href="/demo" className="underline underline-offset-2">
                  {t.demo.change}
                </a>
              </span>
            </>
          )}
        </p>
      )}
      <header className="site-header glass sticky top-0 z-30 border-b border-line/60">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 md:px-8">
          <Link href="/" title={name} className="min-w-0 max-w-[60vw] truncate font-display text-lg min-[1120px]:max-w-[13rem] xl:max-w-[20rem]">
            {name}
          </Link>
          {!calm && (
          <nav className="hidden min-w-0 flex-1 items-center gap-1 min-[1120px]:flex" aria-label={t.nav.timeline}>
            <NavLink href="/" exact>
              {t.nav.timeline}
            </NavLink>
            <NavLink href="/wall">{t.nav.wall}</NavLink>
            <NavLink href="/voice">{t.nav.voice}</NavLink>
            <NavLink href="/people">{t.nav.people}</NavLink>
            <NavLink href="/places">{t.nav.places}</NavLink>
            <NavLink href="/shows">{t.nav.shows}</NavLink>
            <NavLink href="/ask">{t.nav.ask}</NavLink>
          </nav>
          )}
          <div className="ms-auto flex shrink-0 items-center gap-2">
            {calm ? (
              // In the selection there is no bar below: adding stays one tap away, on a phone too (app/add).
              <Link href="/add" aria-label={t.nav.add} className="btn-primary flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium md:px-4">
                <PlusIcon size={16} strokeWidth={2.2} />
                <span className="hidden md:inline">{t.nav.add}</span>
              </Link>
            ) : (
              <Link href="/add" className="btn-primary hidden items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium min-[1120px]:flex">
                <PlusIcon size={16} strokeWidth={2.2} />
                {t.nav.add}
              </Link>
            )}
            {/* The language, one tap away on every page (components/LangSwitch.tsx). */}
            <ThemeSwitch initial={theme} labels={{ toDark: t.theme.toDark, toLight: t.theme.toLight }} />
            <LangSwitch lang={lang} label={t.nav.language} />
            <UserMenu
              lang={lang}
              name={viewer.name}
              picture={face}
              admin={isAdmin(viewer)}
              pending={isAdmin(viewer) ? pendingRequests : 0}
              waiting={calm ? 0 : waiting}
              calm={calm}
              calmReady={calmReady}
              canLeave={canLeave}
              labels={{
                calmAll: t.calm.all,
                calmBack: t.calm.back,
                calmManage: t.calm.title,
                family: t.nav.family,
                settings: t.nav.settings,
                mine: t.mine.title,
                review: t.import.reviewTitle,
                places: t.nav.places,
                shows: t.nav.shows,
                voice: t.nav.voice,
                signOut: t.nav.signOut,
                pending: pendingRequests > 0 ? t.requests.pending(pendingRequests) : "",
              }}
            />
          </div>
        </div>
      </header>
      {!calm && <ReviewBanner count={waiting} text={t.import.waiting(waiting)} note={t.import.waitingNote} cta={t.import.review} />}

      <main className="overflow-x-clip">
        <Suspense fallback={children}>
          <RouteTransition>{children}</RouteTransition>
        </Suspense>
      </main>

      <ScrollBars />
      {!calm && (
      <nav className="hide-on-scroll safe-bottom fixed inset-x-3 bottom-3 z-30 min-[1120px]:hidden" aria-label={t.nav.timeline}>
        <div className="glass mx-auto grid h-16 max-w-md grid-cols-5 items-center rounded-[22px] border border-line/70 px-1 text-[10.5px] shadow-[var(--shadow-lift)]">
          <NavLink href="/" exact tab icon={<TimelineIcon />}>
            {t.nav.timeline}
          </NavLink>
          <NavLink href="/wall" tab icon={<WallIcon />}>
            {t.nav.wall}
          </NavLink>
          <Link href="/add" aria-label={t.nav.add} className="flex justify-center">
            <span className="btn-primary flex h-12 w-12 items-center justify-center rounded-2xl">
              <PlusIcon size={24} strokeWidth={2.2} />
            </span>
          </Link>
          <NavLink href="/people" tab icon={<PeopleIcon />}>
            {t.nav.people}
          </NavLink>
          <NavLink href="/ask" tab icon={<AskIcon />}>
            {t.nav.ask}
          </NavLink>
        </div>
      </nav>
      )}
    </div>
  );
}
