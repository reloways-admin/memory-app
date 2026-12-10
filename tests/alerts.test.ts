import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { accessRequests, members, memories, notes, settings } from "@/lib/db/schema";
import { alertAdmins, arrivalsPath } from "@/lib/alerts";
import { alertDue, alertEmail, arrivalsTotal, type Arrivals } from "@/lib/alert-mail";

const some: Arrivals = { photos: 12, videos: 0, voices: 1, stories: 0, moments: 0, wall: 2, authors: [{ name: "Lena", n: 14 }, { name: "Daniel", n: 1 }], requests: [] };
const urls = { url: "https://example.org", requestsUrl: "https://example.org/family?tab=requests", offUrl: "https://example.org/news/off/abc?what=alerts" };

describe("the admins' email when something new comes in (lib/alert-mail.ts)", () => {
  it("goes out at most once an hour", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    expect(alertDue(null, now)).toBe(true);
    expect(alertDue(new Date("2026-12-04T11:00:00Z"), now)).toBe(true);
    expect(alertDue(new Date("2026-12-04T11:30:00Z"), now)).toBe(false);
  });

  it("counts memories and notes on the wall", () => {
    expect(arrivalsTotal(some)).toBe(15);
  });

  it("says what came in and who added it, in the admin's language, with a link to stop it", () => {
    const de = alertEmail("de", "Ruth", some, urls);
    expect(de.subject).toBe("15 neue Erinnerungen · Ruth");
    expect(de.lines).toEqual(["12 Fotos", "1 Aufnahme oder Sprachnachricht", "2 Notizen an der Pinnwand"]);
    expect(alertEmail("he", "רות", { ...some, photos: 2, videos: 1 }, urls).lines.slice(0, 2)).toEqual(["2 תמונות", "סרטון אחד"]);
    expect(de.html).toContain("Hinzugefügt von Lena (14), Daniel (1)");
    expect(de.html).toContain('href="https://example.org/news/off/abc?what=alerts"');
    expect(de.html).not.toContain("Zu den Anfragen");
    const he = alertEmail("he", "רות", { ...some, photos: 1, voices: 0, wall: 0 }, urls);
    expect(he.subject).toBe("נוסף זיכרון חדש · רות");
    expect(he.html).toContain('dir="rtl"');
  });

  it("names who asks to come in, with a way to the requests", () => {
    const asked = { ...some, requests: [{ name: "Anna", relation: "Cousine" }, { name: "Karl", relation: null }] };
    const de = alertEmail("de", "Ruth", asked, urls);
    expect(de.subject).toBe("15 neue Erinnerungen und 2 neue Anfragen zum Beitreten · Ruth");
    expect(de.html).toContain("Anna (Cousine)");
    expect(de.html).toContain('href="https://example.org/family?tab=requests"');
    // Hebrew writes "ו-" before a number.
    expect(alertEmail("he", "רות", asked, urls).subject).toBe("נוספו 15 זיכרונות חדשים ו-2 בקשות חדשות להצטרף · רות");
    expect(alertEmail("he", "רות", { ...asked, requests: [asked.requests[0]] }, urls).subject).toBe("נוספו 15 זיכרונות חדשים ובקשה חדשה להצטרף · רות");
    // Only a request: the button goes to the requests.
    const only = alertEmail("en", "Ruth", { photos: 0, videos: 0, voices: 0, stories: 0, moments: 0, wall: 0, authors: [], requests: [{ name: "Anna", relation: null }] }, urls);
    expect(only.subject).toBe("1 new request to join · Ruth");
    expect(only.html).toContain('<a href="https://example.org/family?tab=requests" style="display:inline-block');
    expect(only.html).not.toContain("Added to the memories");
  });

  it("never lets a name break the email", () => {
    const mail = alertEmail("en", "Ruth", { ...some, authors: [{ name: "<b>Eve</b>", n: 1 }], requests: [{ name: "<img src=x>", relation: null }] }, urls);
    expect(mail.html).toContain("&lt;b&gt;Eve&lt;/b&gt; (1)");
    expect(mail.html).toContain("&lt;img src=x&gt;");
    expect(mail.html).not.toContain("<b>Eve</b>");
    expect(mail.html).not.toContain("<img src=x>");
  });
});

describe("who gets it and when (lib/alerts.ts)", () => {
  let db: Db;
  const sent: { to: string; subject: string; html: string }[] = [];
  const send = async (to: string, subject: string, html: string) => {
    sent.push({ to, subject, html });
    return true;
  };
  const at = (time: string) => new Date(`2026-12-04T${time}:00Z`);
  let n = 0;
  const addPhoto = (authorId: string, time: string, hidden = false) =>
    db.insert(memories).values({ id: `alertphoto${String(++n).padStart(4, "0")}`, kind: "photo", authorId, createdAt: at(time), hiddenAt: hidden ? at(time) : null });

  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(settings).values({ id: 1, name: "Ruth", defaultLang: "de" });
    await db.insert(members).values([
      { id: "alertowner001", name: "Owner", role: "owner", email: "owner@example.org", lang: "he" },
      { id: "alertadmin001", name: "Admin", role: "admin", email: "admin@example.org" },
      { id: "alertadmin002", name: "Quiet", role: "admin", email: "quiet@example.org", alertEmail: false },
      { id: "alertadmin003", name: "Nomail", role: "admin" },
      { id: "alertmember01", name: "Lena", role: "member", email: "lena@example.org" },
    ]);
  });

  it("sends each admin what others added, right away, in their language; never members, never what they added", async () => {
    await addPhoto("alertmember01", "10:00");
    await addPhoto("alertmember01", "10:00");
    await addPhoto("alertowner001", "10:00");
    await addPhoto("alertmember01", "10:00", true); // hidden from the family: not news
    expect(await alertAdmins(db, { now: at("10:01"), site: "https://example.org", send })).toEqual({ sent: 2 });
    const owner = sent.find((mail) => mail.to === "owner@example.org")!;
    const admin = sent.find((mail) => mail.to === "admin@example.org")!;
    expect(owner.subject).toBe("נוספו 2 זיכרונות חדשים · Ruth");
    expect(owner.html).toContain("Lena (2)");
    // The button leads straight to what came in: Lena's two photos together, or "Updates" for more people.
    expect(owner.html).toContain('href="https://example.org/activity/added?by=alertmember01&amp;from=2026-12-04T10%3A00%3A00.000Z&amp;to=2026-12-04T10%3A00%3A01.000Z"');
    // The admin also sees the owner's photo; the place's language when they chose none.
    expect(admin.subject).toBe("3 neue Erinnerungen · Ruth");
    expect(admin.html).toMatch(/\/news\/off\/[A-Za-z0-9_-]{40,64}\?what=alerts/);
    expect(admin.html).toContain('href="https://example.org/activity"');
    expect(sent.map((mail) => mail.to)).not.toContain("quiet@example.org");
    expect(sent.map((mail) => mail.to)).not.toContain("lena@example.org");
  });

  it("holds what comes in within the hour, and sends it all with the next email", async () => {
    sent.length = 0;
    await addPhoto("alertmember01", "10:20");
    await db.insert(notes).values({ id: "alertnote0001", memberId: "alertmember01", text: "Danke", createdAt: at("10:30") });
    expect(await alertAdmins(db, { now: at("10:31"), site: "https://example.org", send })).toEqual({ sent: 0 });
    // Nothing new since: the daily run sends what the hour held back.
    expect(await alertAdmins(db, { now: at("17:00"), site: "https://example.org", send })).toEqual({ sent: 2 });
    const owner = sent.find((mail) => mail.to === "owner@example.org")!;
    expect(owner.subject).toBe("נוספו 2 זיכרונות חדשים · Ruth");
    expect(owner.html).toContain("פתק אחד בקיר הפתקים");
    expect(owner.html).toContain('href="https://example.org/activity"');
    // And nothing twice.
    sent.length = 0;
    expect(await alertAdmins(db, { now: at("19:00"), site: "https://example.org", send })).toEqual({ sent: 0 });
  });

  it("tells about a request to come in", async () => {
    sent.length = 0;
    await db.insert(accessRequests).values({ id: "alertrequest1", name: "Anna", relation: "Cousine", tokenHash: "alert-hash-1", createdAt: at("20:00") });
    expect(await alertAdmins(db, { now: at("20:00"), site: "https://example.org", send })).toEqual({ sent: 2 });
    expect(sent.find((mail) => mail.to === "admin@example.org")!.subject).toBe("1 neue Anfrage zum Beitreten · Ruth");
  });

  it("tries again with the next one when an email can't go", async () => {
    await addPhoto("alertmember01", "21:30");
    const failed = async () => false;
    expect(await alertAdmins(db, { now: at("21:30"), site: "https://example.org", send: failed })).toEqual({ sent: 0 });
    const admin = (await db.select({ last: members.alertSentAt }).from(members).where(eq(members.id, "alertadmin001")))[0];
    expect(admin.last?.toISOString()).toBe(at("20:00").toISOString());
    sent.length = 0;
    expect(await alertAdmins(db, { now: at("21:31"), site: "https://example.org", send })).toEqual({ sent: 2 });
    // One memory: the button opens it.
    expect(sent[0].html).toMatch(/href="https:\/\/example\.org\/m\/alertphoto\d{4}"/);
  });

  it("never tells about what someone shared as personal", async () => {
    sent.length = 0;
    await db.insert(memories).values({ id: "alertpersonal1", kind: "photo", authorId: "alertmember01", createdAt: at("23:00"), calm: "personal" });
    await db.insert(notes).values({ id: "alertnote0002", memberId: "alertmember01", text: "Nur für mich", personal: true, createdAt: at("23:00") });
    expect(await alertAdmins(db, { now: at("23:00"), site: "https://example.org", send })).toEqual({ sent: 0 });
  });

  it("leads to the wall when only notes came in", async () => {
    sent.length = 0;
    await db.insert(notes).values({ id: "alertnote0003", memberId: "alertmember01", text: "Für dich", createdAt: at("23:30") });
    expect(await alertAdmins(db, { now: at("23:30"), site: "https://example.org", send })).toEqual({ sent: 2 });
    expect(sent[0].html).toContain('href="https://example.org/wall"');
  });
});

describe("where the button leads (lib/alerts.ts: arrivalsPath)", () => {
  const at = (day: number) => new Date(Date.UTC(2026, 11, day, 10));
  const batch = (author: string | null, n: number, first = at(4), last = at(4)) => ({ author, n, first, last, one: "onememory001" });
  it("opens one memory, a batch, the wall or Updates", () => {
    expect(arrivalsPath([batch("lena", 1)], 0)).toBe("/m/onememory001");
    expect(arrivalsPath([batch("lena", 3)], 0)).toBe("/activity/added?by=lena&from=2026-12-04T10%3A00%3A00.000Z&to=2026-12-04T10%3A00%3A01.000Z");
    expect(arrivalsPath([], 2)).toBe("/wall");
    expect(arrivalsPath([batch("lena", 1)], 1)).toBe("/activity");
    expect(arrivalsPath([batch("lena", 1), batch("anna", 1)], 0)).toBe("/activity");
    // Without a member, or over a week (the batch page's longest), "Updates".
    expect(arrivalsPath([batch(null, 2)], 0)).toBe("/activity");
    expect(arrivalsPath([batch("lena", 2, at(1), at(9))], 0)).toBe("/activity");
  });
});
