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
import { AskIcon, BellIcon, PeopleIcon, PlusIcon, TimelineIcon, WallIcon } from "./Icons";
import { NavMore } from "./NavMore";
import { HomeLink } from "./HomeLink";
import { NavProgress } from "./NavProgress";
import type { Theme } from "@/lib/theme";
import { productUrl } from "@/lib/product";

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
  news = 0,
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
  /** For admins: what others did since they last opened "Updates" (lib/activity.ts), on the bell. */
  news?: number;
  demo?: boolean;
  /** In the public demo: which door the visitor came in by (lib/demo.ts), to change it. */
  demoRole?: DemoRole | null;
  children: React.ReactNode;
}) {
  // In the demo: the product's own page, where a visitor can make a place of their own (PRODUCT_URL).
  const product = demo ? productUrl() : null;
  return (
    <div data-shell className={`min-h-dvh min-[1120px]:pb-0 ${calm ? "" : "pb-28"}`}>
      {demo && (
        <p data-chrome className="bg-glow-soft px-4 py-2 text-center text-xs font-medium text-ink">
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
          {product && (
            <>
              {" "}
              <span className="whitespace-nowrap">
                ·{" "}
                <a href={product} className="underline underline-offset-2">
                  {t.demo.makeOwn}
                </a>
              </span>
            </>
          )}
        </p>
      )}
      {/* A line at the top while the next page is on its way (a slow page no longer looks stuck). */}
      <Suspense fallback={null}>
        <NavProgress label={t.common.opening} />
      </Suspense>
      <header data-chrome className="site-header glass sticky top-0 z-30 border-b border-line/60">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 md:px-8">
          {/* Always to the top of the timeline, not back to the memory last opened (components/HomeLink.tsx). */}
          <HomeLink title={name} className="min-w-0 max-w-[60vw] truncate font-display text-lg min-[1120px]:max-w-[13rem] xl:max-w-[20rem]">
            {name}
          </HomeLink>
          {!calm && (
          <nav className="hidden min-w-0 flex-1 items-center gap-1 min-[1120px]:flex" aria-label={t.nav.timeline}>
            <NavLink href="/" exact>
              {t.nav.timeline}
            </NavLink>
            <NavLink href="/wall">{t.nav.wall}</NavLink>
            <NavLink href="/people">{t.nav.people}</NavLink>
            <NavLink href="/ask">{t.nav.ask}</NavLink>
            {/* The pages used less often, so the bar fits in every language (components/NavMore.tsx). */}
            <NavMore
              label={t.nav.more}
              links={[
                { href: "/voice", label: t.nav.voice },
                { href: "/places", label: t.nav.places },
                { href: "/shows", label: t.nav.shows },
                { href: "/poster", label: t.nav.poster },
              ]}
            />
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
            {/* For admins: what's new on the site (app/activity), with how many things since they last looked. */}
            {isAdmin(viewer) && !calm && (
              <Link
                href="/activity"
                aria-label={news > 0 ? `${t.activity.title}: ${t.activity.newCount(news)}` : t.activity.title}
                title={t.activity.title}
                className="relative grid h-9 w-9 place-items-center rounded-full text-soft ring-1 ring-line hover:text-ink"
              >
                <BellIcon size={18} />
                {news > 0 && (
                  <span className="absolute -end-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-glow px-1 text-[11px] font-bold tabular-nums text-glow-ink ring-2 ring-paper">
                    {news > 99 ? "99+" : news}
                  </span>
                )}
              </Link>
            )}
            {/* The language and light or dark are in the person's menu, so the bar stays short. */}
            <UserMenu
              lang={lang}
              theme={theme}
              name={viewer.name}
              picture={face}
              admin={isAdmin(viewer)}
              pending={isAdmin(viewer) ? pendingRequests : 0}
              waiting={calm ? 0 : waiting}
              calm={calm}
              calmReady={calmReady}
              canLeave={canLeave}
              labels={{
                opening: t.common.opening,
                calmAll: t.calm.all,
                calmBack: t.calm.back,
                calmManage: t.calm.title,
                family: t.nav.family,
                settings: t.nav.settings,
                mine: t.mine.title,
                review: t.import.reviewTitle,
                places: t.nav.places,
                shows: t.nav.shows,
                poster: t.nav.poster,
                voice: t.nav.voice,
                signOut: t.nav.signOut,
                pending: pendingRequests > 0 ? t.requests.pending(pendingRequests) : "",
                activity: t.activity.title,
                language: t.nav.language,
                toDark: t.theme.toDark,
                toLight: t.theme.toLight,
              }}
            />
          </div>
        </div>
      </header>
      {!calm && <ReviewBanner count={waiting} text={t.import.waiting(waiting)} note={t.import.waitingNote} cta={t.import.review} />}

      <main className="overflow-x-clip">
        {/* No fallback of its own: with the page as its fallback, every page was built and sent twice
            (the home page's timeline too: twice the work, twice the size). Every page here is made per
            visit (the layout reads cookies), so the wait is only for the page itself. */}
        <Suspense fallback={null}>
          <RouteTransition>{children}</RouteTransition>
        </Suspense>
      </main>

      <ScrollBars />
      {!calm && (
      <nav data-chrome className="hide-on-scroll safe-bottom fixed inset-x-3 bottom-3 z-30 min-[1120px]:hidden" aria-label={t.nav.timeline}>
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
