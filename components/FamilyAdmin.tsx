"use client";

import { useState, useTransition } from "react";
import { inviteMember, newInviteLink, removeMember, renameMember, setBlocked, updateSettings } from "@/app/actions";
import { SITE_TIME_ZONE, type Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";
import Link from "next/link";
import { Avatar } from "./Avatar";
import { RelationPicker } from "./RelationPicker";

type Row = {
  id: string;
  name: string;
  role: "owner" | "admin" | "member";
  /** The address they can also sign in with (Google or an email link); null: only a personal link. */
  email: string | null;
  revoked: boolean;
  lastSeen: string | null;
  devices: number;
  face: string | null;
  /** Their card on the People page and who they are there (in the reader's language), if any. */
  personId: string | null;
  relation: string | null;
  /** Added nothing here, so can be removed altogether (not only blocked). */
  removable: boolean;
};

type SettingsForm = {
  name: string;
  names: Record<Lang, string>;
  fullName: string;
  born: string;
  died: string;
  about: string;
  defaultLang: string;
};

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

function LinkBox({ token, name, lang }: { token: string; name: string; lang: Lang }) {
  const t = MESSAGES[lang];
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/join/${token}`;
  return (
    <div className="mt-3 rounded-xl border border-glow bg-glow-soft p-4 text-sm">
      <p className="mb-2">{t.family.linkOnce}</p>
      <p className="break-all rounded-lg bg-card px-3 py-2 font-mono text-xs" dir="ltr">
        {url}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          }}
          className="btn-primary rounded-full px-4 py-1.5 font-medium"
        >
          {copied ? t.family.copied : t.family.copy}
        </button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button
            type="button"
            onClick={() => navigator.share({ title: name, url }).catch(() => {})}
            className="rounded-full border border-line bg-card px-4 py-1.5"
          >
            {t.family.share}
          </button>
        )}
      </div>
    </div>
  );
}

/** The management page's two forms, one per tab: who comes in ("members"), and who this place is for ("settings"). */
export function FamilyAdmin({
  lang,
  viewer,
  members,
  settings,
  who,
  show,
  cards = [],
}: {
  lang: Lang;
  viewer: { id: string; role: "owner" | "admin" | "member" };
  members: Row[];
  settings: SettingsForm;
  who: string;
  show: "members" | "settings";
  /** The cards on the People page nobody has said is them yet, with all their names: whose card an invitee is. */
  cards?: { id: string; name: string; names: string[] }[];
}) {
  const t = MESSAGES[lang];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [role, setRole] = useState<"member" | "admin">("member");
  const [relation, setRelation] = useState("");
  // Their card: chosen, or found by the name in any language (lib/my-card.ts: cardForInvitee does the same).
  const [card, setCard] = useState("");
  const typed = name.trim().toLocaleLowerCase();
  const byName = typed ? cards.find((one) => one.names.some((other) => other.trim().toLocaleLowerCase() === typed)) : undefined;
  const linked = card ? cards.find((one) => one.id === card) : byName;
  // The invitation's language: the place's main language unless chosen otherwise.
  const [inviteLang, setInviteLang] = useState(settings.defaultLang);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [form, setForm] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  // Fixing how someone's name is written (app/actions.ts renameMember): whose, and the name typed.
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: SITE_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });

  const canManage = (row: Row) =>
    row.role === "owner" ? row.id === viewer.id : row.role === "admin" ? viewer.role === "owner" : true;

  return (
    <div className="mt-8 space-y-12">
      {show === "members" && (
      <section>
        <h2 className="text-lg font-medium">{t.family.members}</h2>
        <p className="mb-5 text-sm text-soft">{t.family.membersHelp}</p>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
          {members.map((row) => (
            <li key={row.id} className="p-4">
              <div className="flex items-start gap-3">
                <Avatar name={row.name} src={row.face} size={44} className={row.revoked ? "opacity-40" : ""} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5">
                    <bdi className={`font-display text-lg ${row.revoked ? "text-faint line-through" : ""}`}>{row.name}</bdi>
                    {row.relation && row.personId ? (
                      <Link href={`/people/${row.personId}`} dir="auto" className="text-sm text-soft hover:text-ink">
                        {row.relation}
                      </Link>
                    ) : (
                      <span className="text-sm text-faint">{t.family.noRelation}</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-faint">
                    {t.family.access}: {t.family.roles[row.role]} ·{" "}
                    {row.lastSeen ? `${t.family.lastSeen}: ${when.format(new Date(row.lastSeen))}` : t.family.never}
                    {row.devices > 0 ? ` · ${t.family.devices(row.devices)}` : ""}
                  </p>
                  <p className="text-xs text-faint">{row.email ? <bdi dir="ltr">{row.email}</bdi> : t.family.noEmail}</p>
                </div>
                {canManage(row) && (
                  <span className="flex shrink-0 flex-col items-end gap-1 text-sm sm:flex-row sm:gap-3">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        setRenaming(row.id);
                        setNewName(row.name);
                        setRemoving(null);
                      }}
                      className="text-soft hover:text-ink"
                    >
                      {t.family.rename}
                    </button>
                    {!row.revoked && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            const result = await newInviteLink(row.id);
                            if (result) setLinks((all) => ({ ...all, [row.id]: result.token }));
                          })
                        }
                        className="text-soft hover:text-ink"
                      >
                        {t.family.makeLink}
                      </button>
                    )}
                    {row.id !== viewer.id && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => start(() => setBlocked(row.id, !row.revoked))}
                        className="text-faint hover:text-red-600"
                      >
                        {row.revoked ? t.family.restore : t.family.revoke}
                      </button>
                    )}
                    {row.id !== viewer.id && row.removable && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setRemoving(row.id);
                          setRenaming(null);
                        }}
                        className="text-faint hover:text-red-600"
                      >
                        {t.family.remove}
                      </button>
                    )}
                  </span>
                )}
              </div>
              {renaming === row.id && (
                <form
                  className="mt-3 rounded-[14px] bg-raised px-4 py-3 text-sm"
                  onSubmit={(event) => {
                    event.preventDefault();
                    start(async () => {
                      const result = await renameMember(row.id, newName);
                      if (result.ok) setRenaming(null);
                    });
                  }}
                >
                  <label htmlFor={`rename-${row.id}`} className="block font-medium">
                    {t.family.rename}
                  </label>
                  <p className="mt-0.5 text-xs text-soft">{t.family.renameHelp}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                      id={`rename-${row.id}`}
                      value={newName}
                      onChange={(event) => setNewName(event.target.value)}
                      maxLength={80}
                      autoComplete="off"
                      dir="auto"
                      className="field min-w-0 flex-1 basis-48"
                    />
                    <button type="submit" disabled={pending || !newName.trim() || newName.trim() === row.name} className="btn-primary rounded-full px-4 py-1.5 font-medium disabled:opacity-50">
                      {t.common.save}
                    </button>
                    <button type="button" onClick={() => setRenaming(null)} className="text-soft hover:text-ink">
                      {t.common.cancel}
                    </button>
                  </div>
                </form>
              )}
              {removing === row.id && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[14px] bg-raised px-4 py-3 text-sm">
                  <span className="font-medium">{t.family.removeConfirm(row.name)}</span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        await removeMember(row.id);
                        setRemoving(null);
                      })
                    }
                    className="ms-auto rounded-full bg-red-600 px-4 py-1.5 font-medium text-white disabled:opacity-50"
                  >
                    {t.family.removeYes}
                  </button>
                  <button type="button" onClick={() => setRemoving(null)} className="text-soft hover:text-ink">
                    {t.common.cancel}
                  </button>
                </div>
              )}
              {links[row.id] && <LinkBox token={links[row.id]} name={row.name} lang={lang} />}
            </li>
          ))}
        </ul>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            start(async () => {
              setNote(null);
              const result = await inviteMember(name, role, email, relation, inviteLang, card || null);
              if (!result) return;
              if ("error" in result) {
                setNote(result.error === "taken" ? t.me.emailTaken : t.signin.invalidEmail);
                return;
              }
              setLinks((all) => ({ ...all, [result.id]: result.token }));
              if (result.emailed) setNote(t.family.emailed);
              setName("");
              setEmail("");
              setRelation("");
              setCard("");
              setInviteLang(settings.defaultLang);
            });
          }}
          className="mt-6 space-y-5 rounded-[22px] bg-card p-5 ring-1 ring-line md:p-6"
        >
          <h3 className="text-lg font-semibold tracking-tight">{t.family.invite}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              dir="auto"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t.family.name}
              aria-label={t.family.name}
              maxLength={80}
              className="field"
            />
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t.family.email}
              aria-label={t.family.email}
              type="email"
              dir="ltr"
              maxLength={200}
              className="field"
            />
          </div>
          {cards.length > 0 && (
            <label className="block max-w-sm">
              <span className="mb-1 block text-sm text-soft">{t.family.cardLabel}</span>
              <select value={card} onChange={(event) => setCard(event.target.value)} className="field">
                <option value="">{t.family.cardAuto}</option>
                {cards.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-faint">{linked ? t.family.cardWillLink(linked.name) : t.family.cardHelp}</span>
            </label>
          )}
          <div>
            <p className="text-sm font-medium">{t.family.relationLabel(who)}</p>
            <p className="mb-3 mt-0.5 text-xs text-faint">{t.family.relationHelp}</p>
            <RelationPicker lang={lang} value={relation} onChange={setRelation} label={t.family.relationLabel(who)} />
          </div>
          <label className="block max-w-xs">
            <span className="mb-1 block text-sm text-soft">{t.family.inviteLang}</span>
            <select value={inviteLang} onChange={(event) => setInviteLang(event.target.value)} className="field">
              {LANGS.map((code) => (
                <option key={code} value={code}>
                  {MESSAGES[code].langName}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-faint">{t.family.inviteLangHelp}</span>
          </label>
          {viewer.role === "owner" && (
            <label className="block max-w-xs">
              <span className="mb-1 block text-sm text-soft">{t.family.access}</span>
              <select value={role} onChange={(event) => setRole(event.target.value as "member" | "admin")} className="field">
                <option value="member">{t.family.roles.member}</option>
                <option value="admin">{t.family.roles.admin}</option>
              </select>
            </label>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
              {t.family.invite}
            </button>
            {note && <p className="text-sm text-soft">{note}</p>}
          </div>
        </form>
      </section>
      )}

      {show === "settings" && (
      <section>
        <h2 className="text-lg font-medium">{t.family.settings}</h2>
        <p className="mb-5 mt-1 text-sm text-soft">{t.family.personNameHelp}</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSaved(false);
            start(async () => {
              // The main name is the one in the place's default language (or any one given).
              const main = form.names[form.defaultLang as Lang]?.trim() || LANGS.map((code) => form.names[code].trim()).find(Boolean) || form.name;
              const result = await updateSettings({ ...form, name: main });
              setSaved(result.ok);
            });
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {LANGS.map((code) => (
              <label key={code} className="block">
                <span className="mb-1 block text-sm text-soft">
                  {t.family.personName} · {MESSAGES[code].langName}
                </span>
                <input
                  value={form.names[code]}
                  onChange={(event) => setForm({ ...form, names: { ...form.names, [code]: event.target.value } })}
                  maxLength={80}
                  dir={MESSAGES[code].dir}
                  className="field"
                />
              </label>
            ))}
            <label className="block">
              <span className="mb-1 block text-sm text-soft">{t.family.fullName}</span>
              <input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} maxLength={160} className="field" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-soft">{t.family.born}</span>
              <input value={form.born} onChange={(event) => setForm({ ...form, born: event.target.value })} placeholder={t.family.dateHelp} maxLength={20} dir="ltr" className="field" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-soft">{t.family.died}</span>
              <input value={form.died} onChange={(event) => setForm({ ...form, died: event.target.value })} placeholder={t.family.dateHelp} maxLength={20} dir="ltr" className="field" />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm text-soft">{t.family.about}</span>
            <textarea dir="auto" value={form.about} onChange={(event) => setForm({ ...form, about: event.target.value })} rows={4} maxLength={4000} className="field words" />
          </label>
          <label className="block max-w-xs">
            <span className="mb-1 block text-sm text-soft">{t.family.defaultLang}</span>
            <select value={form.defaultLang} onChange={(event) => setForm({ ...form, defaultLang: event.target.value })} className="field">
              {LANGS.map((code) => (
                <option key={code} value={code}>
                  {MESSAGES[code].langName}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-3">
            <button type="submit" disabled={pending || !LANGS.some((code) => form.names[code].trim())} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
              {pending ? t.common.saving : t.common.save}
            </button>
            {saved && <span className="text-sm text-soft">{t.common.saved}</span>}
          </div>
        </form>
      </section>
      )}
    </div>
  );
}
