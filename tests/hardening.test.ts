import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Uploads on "your own computer" go to a folder of their own here (lib/storage.ts reads MEDIA_DIR when loaded).
const shared = vi.hoisted(() => {
  process.env.MEDIA_DIR = `${process.env.TMPDIR ?? "/tmp"}/hardening-test-${process.pid}`;
  return { db: null as unknown, viewer: null as unknown };
});
vi.mock("@/lib/db/client", async (original) => ({ ...(await original<typeof import("@/lib/db/client")>()), getDb: async () => shared.db }));
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("@/lib/auth")>()), currentMember: async () => shared.viewer }));

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { openLocalDb, type Db } from "@/lib/db/client";
import { accessRequests, inbox, loginTokens, members, memories } from "@/lib/db/schema";
import { issueLoginLink, LINKS_PER_HOUR } from "@/lib/login-link";
import { allowRequest, MAX_SENDERS, pendingRequest, REQUESTS_PER_HOUR, senderOf } from "@/lib/request-guard";
import { knownMarks, MAX_MARKS } from "@/lib/import/known-prints";
import { freshUploadPath } from "@/lib/media-access";
import { saveLocal } from "@/lib/storage";
import { hashToken } from "@/lib/ids";
import { PUT } from "@/app/api/upload/route";

const ROOT = process.cwd();
const source = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
/** One exported function's body, from its first line to its closing brace at the start of a line. */
const body = (file: string, name: string) => source(file).match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}\\n`))?.[0] ?? "";

let db: Db;
const env = { ...process.env };

beforeAll(async () => {
  db = await openLocalDb();
  shared.db = db;
  for (const key of ["BLOB_READ_WRITE_TOKEN", "VERCEL", "DEMO_MODE", "DEMO_PUBLIC"]) delete process.env[key];
  await db.insert(members).values([
    { id: "ruth0001", name: "Ruth", role: "owner", email: "ruth@example.org" },
    { id: "lena0001", name: "Lena", role: "member", email: "lena@example.org" },
    { id: "gone0001", name: "Gone", role: "member", email: "gone@example.org", revokedAt: new Date() },
  ]);
});
afterAll(() => {
  process.env = env;
});

describe("#1 the AI describes a photo only for whoever may change it", () => {
  it("checks edit rights (author or admin), not only that the viewer may see it", () => {
    const action = body("app/actions.ts", "aiDescribeMemory");
    expect(action).toContain("await editableMemory(db, viewer, id)");
    expect(action).not.toContain("mayTouch");
    // The check comes before the photo is read or the AI is asked.
    expect(action.indexOf("editableMemory")).toBeLessThan(action.indexOf("suggestForPhotos"));
  });
});

describe("#2 sign-in links by email (lib/login-link.ts)", () => {
  it("makes a link only for a member's own address, never for a blocked one", async () => {
    expect(await issueLoginLink(db, "nobody@example.org")).toBeNull();
    expect(await issueLoginLink(db, "gone@example.org")).toBeNull();
    const link = await issueLoginLink(db, "lena@example.org");
    expect(link?.memberId).toBe("lena0001");
    const [row] = await db.select().from(loginTokens).where(eq(loginTokens.id, hashToken(link!.token)));
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60 * 1000);
  });

  it("at most five an hour per member, then none (the answer stays the same)", async () => {
    await db.delete(loginTokens);
    const links = [];
    for (let i = 0; i < LINKS_PER_HOUR + 3; i++) links.push(await issueLoginLink(db, "ruth@example.org"));
    expect(links.filter(Boolean)).toHaveLength(LINKS_PER_HOUR);
    expect(await db.select().from(loginTokens).where(eq(loginTokens.memberId, "ruth0001"))).toHaveLength(LINKS_PER_HOUR);
    // Another member is not held back by Ruth's links.
    expect(await issueLoginLink(db, "lena@example.org")).not.toBeNull();
  });

  it("an hour later there are links again, and links long run out are cleared", async () => {
    await db.delete(loginTokens);
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await db.insert(loginTokens).values(Array.from({ length: LINKS_PER_HOUR }, (_, i) => ({ id: `old${i}`, memberId: "ruth0001", createdAt: old, expiresAt: old })));
    expect(await issueLoginLink(db, "ruth@example.org")).not.toBeNull();
    expect(await db.select().from(loginTokens).where(eq(loginTokens.memberId, "ruth0001"))).toHaveLength(1);
  });

  it("the action answers before it looks the address up, and sends only from after()", () => {
    const action = body("app/actions.ts", "sendLoginLink");
    const later = action.indexOf("after(");
    expect(later).toBeGreaterThan(0);
    expect(action.indexOf("issueLoginLink")).toBeGreaterThan(later);
    expect(action.indexOf("getDb()")).toBeGreaterThan(later);
    expect(action.indexOf("sendSignInLink")).toBeGreaterThan(later);
    expect(action.match(/return \{ status: "sent" \}/g)).toHaveLength(1);
  });
});

describe("#3 uploads (app/api/upload)", () => {
  const put = (file: string, type: string, bytes = 10) =>
    PUT(new Request(`http://127.0.0.1/api/upload?path=${encodeURIComponent(file)}`, { method: "PUT", body: new Uint8Array(bytes).fill(1), headers: { "content-type": type } }));

  beforeAll(async () => {
    await db.insert(memories).values({ id: "takenid01", kind: "photo", text: "", authorId: "ruth0001", fullPath: "m/takenid01/full.jpg", thumbPath: "m/takenid01/thumb.jpg" });
    await db.insert(inbox).values({ id: "waitid001", ownerId: "ruth0001", source: "files", fullPath: "m/waitid001/full.jpg", thumbPath: "m/waitid001/thumb.jpg", width: 10, height: 10, bytes: 10 });
  });

  it("only members", async () => {
    shared.viewer = null;
    expect((await put("m/freshid001/full.jpg", "image/jpeg")).status).toBe(401);
    shared.viewer = { id: "lena0001", name: "Lena", role: "member", lang: "de", picture: null, photo: null };
  });

  it("a new folder takes a photo once; the same file again is refused, never overwritten", async () => {
    expect((await put("m/freshid001/full.jpg", "image/jpeg", 10)).status).toBe(200);
    expect((await put("m/freshid001/full.jpg", "image/jpeg", 20)).status).toBe(409);
    expect(readFileSync(path.join(process.env.MEDIA_DIR!, "m/freshid001/full.jpg")).length).toBe(10);
  });

  it("never into a folder already used by a memory or a waiting photo", async () => {
    expect((await put("m/takenid01/full.jpg", "image/jpeg")).status).toBe(403);
    expect((await put("m/waitid001/best.jpg", "image/jpeg")).status).toBe(403);
    expect(existsSync(path.join(process.env.MEDIA_DIR!, "m/takenid01/full.jpg"))).toBe(false);
  });

  it("only JPEG, WebP or PNG as a picture (no SVG)", async () => {
    expect((await put("m/freshid002/full.png", "image/svg+xml")).status).toBe(415);
    expect((await put("m/freshid002/full.png", "image/gif")).status).toBe(415);
    expect((await put("m/freshid002/full.png", "image/png")).status).toBe(200);
  });

  it("freshUploadPath: only a folder nothing uses, only a safe path", async () => {
    expect(await freshUploadPath(db, "m/brandnew01/full.jpg")).toBe(true);
    expect(await freshUploadPath(db, "m/takenid01/live.mov")).toBe(false);
    expect(await freshUploadPath(db, "../etc/passwd")).toBe(false);
  });

  it("the server's own writes (the demo's files) still replace a file; only the browser's upload is exclusive", async () => {
    await saveLocal("m/demofile01/full.jpg", new Uint8Array([1, 2, 3]).buffer);
    await saveLocal("m/demofile01/full.jpg", new Uint8Array([1, 2, 3, 4]).buffer);
    expect(readFileSync(path.join(process.env.MEDIA_DIR!, "m/demofile01/full.jpg")).length).toBe(4);
    await expect(saveLocal("m/demofile01/full.jpg", new Uint8Array([1]).buffer, { exclusive: true })).rejects.toMatchObject({ code: "EEXIST" });
  });

  it("online (Blob), the browser's permission also needs a fresh folder and only the three picture types", () => {
    const route = source("app/api/upload/route.ts");
    const post = route.slice(route.indexOf("export async function POST"), route.indexOf("export async function PUT"));
    expect(post).toContain("freshUploadPath(");
    expect(post).toContain("IMAGE_TYPES");
    expect(route).toContain('const IMAGE_TYPES = ["image/jpeg", "image/webp", "image/png"]');
    // saveLocal itself replaces (the demo relies on it): the exclusive write is asked for only by the route.
    expect(source("lib/storage.ts")).toContain('options.exclusive ? { flag: "wx" } : undefined');
    expect(route).toContain("saveLocal(path, body, { exclusive: true })");
  });
});

describe("#4 the public demo never sends an email (lib/mail.ts)", () => {
  it("not even with a mail key set there by mistake", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    Object.assign(process.env, { DEMO_MODE: "1", DEMO_PUBLIC: "1", BREVO_API_KEY: "placeholder", BREVO_SENDER_EMAIL: "demo@example.org" });
    try {
      const { emailSignInAvailable, sendHtml, sendSignInLink } = await import("@/lib/mail");
      expect(emailSignInAvailable()).toBe(false);
      expect(await sendHtml("someone@example.org", "Hi", "<p>Hi</p>")).toBe(false);
      expect(await sendSignInLink("someone@example.org", "en", "Ruth", "https://example.org/login/x")).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
      // The local demo (not public) still offers it, to its outbox.
      delete process.env.DEMO_PUBLIC;
      expect(emailSignInAvailable()).toBe(true);
    } finally {
      for (const key of ["DEMO_MODE", "DEMO_PUBLIC", "BREVO_API_KEY", "BREVO_SENDER_EMAIL"]) delete process.env[key];
      fetchSpy.mockRestore();
    }
  });
});

describe("#5 asking to come in (lib/request-guard.ts)", () => {
  it("the sender: Vercel's x-real-ip, else the first x-forwarded-for", () => {
    expect(senderOf(new Headers({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.5");
    expect(senderOf(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
    expect(senderOf(new Headers())).toBe("unknown");
  });

  it("five an hour from one sender, others not held back, again after an hour", () => {
    const store = new Map<string, number[]>();
    const now = 1_000_000_000;
    const tries = Array.from({ length: REQUESTS_PER_HOUR + 2 }, () => allowRequest("a", now, store));
    expect(tries.filter(Boolean)).toHaveLength(REQUESTS_PER_HOUR);
    expect(allowRequest("b", now, store)).toBe(true);
    expect(allowRequest("a", now + 60 * 60 * 1000 + 1, store)).toBe(true);
  });

  it("remembers a bounded number of senders, however many addresses rotate", () => {
    const store = new Map<string, number[]>();
    const now = 2_000_000_000;
    for (let i = 0; i < MAX_SENDERS + 50; i++) allowRequest(`10.0.${i}`, now, store);
    expect(store.size).toBeLessThanOrEqual(MAX_SENDERS);
    // The newest sender is kept (and still counted).
    expect(store.has(`10.0.${MAX_SENDERS + 49}`)).toBe(true);
  });

  it("a device whose request is still waiting is known; after a 'no' it may ask again", async () => {
    await db.insert(accessRequests).values([
      { id: "reqwait01", name: "A", tokenHash: hashToken("waiting-token") },
      { id: "reqno0001", name: "B", tokenHash: hashToken("declined-token"), status: "declined" },
    ]);
    expect(await pendingRequest(db, "waiting-token")).toBe(true);
    expect(await pendingRequest(db, "declined-token")).toBe(false);
    expect(await pendingRequest(db, "unknown-token")).toBe(false);
    expect(await pendingRequest(db, undefined)).toBe(false);
  });

  it("the action: the hidden field first, then the waiting device (its cookie kept), then the sender's limit", () => {
    const action = body("app/actions.ts", "requestAccess");
    const trap = action.indexOf('formData.get("website")');
    const waiting = action.indexOf("pendingRequest(");
    const limit = action.indexOf("allowRequest(senderOf(");
    const insert = action.indexOf("db.insert(accessRequests)");
    expect(trap).toBeGreaterThan(0);
    expect(trap).toBeLessThan(action.indexOf("getDb()"));
    expect(waiting).toBeGreaterThan(trap);
    expect(limit).toBeGreaterThan(waiting);
    expect(insert).toBeGreaterThan(limit);
    // The only cookie written is the new request's, after its row.
    expect(action.match(/\.set\(REQUEST_COOKIE/g)).toHaveLength(1);
    expect(action.indexOf(".set(REQUEST_COOKIE")).toBeGreaterThan(insert);
  });

  it("the form's hidden field: out of reach for keyboards, screen readers and password managers", () => {
    const form = source("components/RequestForm.tsx");
    expect(form).toMatch(/<div aria-hidden="true" className="sr-only">\s*<input type="text" name="website" tabIndex=\{-1\} autoComplete="off"/);
  });
});

describe("#6 known photos are matched on the server (lib/import/known-prints.ts)", () => {
  const near = "00ff00ff00ff00ff";
  const nearCopy = "00ff00ff00ff00fe"; // one bit off: the same photo saved again
  const hidden = "123456789abcdef0";
  const waiting = "0f0f0f0f0f0f0f0f";
  const reach = { id: "lena0001", admin: false, closed: false };

  beforeAll(async () => {
    await db.insert(memories).values([
      { id: "phashseen1", kind: "photo", text: "", authorId: "ruth0001", fullPath: "m/phashseen1/full.jpg", thumbPath: "m/phashseen1/thumb.jpg", phash: near },
      { id: "phashhid01", kind: "photo", text: "", authorId: "ruth0001", fullPath: "m/phashhid01/full.jpg", thumbPath: "m/phashhid01/thumb.jpg", phash: hidden, hiddenAt: new Date() },
    ]);
    // Waiting in Ruth's "To review", not Lena's.
    await db.insert(inbox).values({ id: "phashwait1", ownerId: "ruth0001", source: "files", fullPath: "m/phashwait1/full.jpg", thumbPath: "m/phashwait1/thumb.jpg", width: 10, height: 10, bytes: 10, phash: waiting });
  });

  it("answers only which of the asked marks are copies, near ones too", async () => {
    expect(await knownMarks(db, reach, [nearCopy, "fedcba9876543210"])).toEqual([nearCopy]);
  });

  it("a photo waiting in another member's list still counts as a copy (no double import)", async () => {
    expect(await knownMarks(db, reach, [waiting])).toEqual([waiting]);
  });

  it("a photo hidden from this viewer is not said to be here; an admin is told", async () => {
    expect(await knownMarks(db, reach, [hidden])).toEqual([]);
    expect(await knownMarks(db, { id: "ruth0001", admin: true, closed: false }, [hidden])).toEqual([hidden]);
  });

  it("flat pictures and malformed marks are never copies", async () => {
    expect(await knownMarks(db, reach, ["0000000000000000", "ffffffffffffffff", "not-a-hash"])).toEqual([]);
  });

  it("the action takes at most MAX_MARKS well-formed marks; the browser no longer gets the place's list", () => {
    expect(MAX_MARKS).toBe(5000);
    const action = body("app/import-actions.ts", "knownFingerprints");
    expect(action).toContain("z.array(z.string().regex(HASH)).max(MAX_MARKS)");
    expect(action).toContain("knownMarks(");
    const client = source("components/import/bring-photos.ts");
    expect(client).toContain("knownFingerprints(batch.flatMap((item) => item.marks))");
    expect(client).not.toContain("await knownFingerprints()");
    // Copies inside one import are still skipped in the browser.
    expect(client).toContain("isDuplicate(mark, known)");
  });
});

describe("#8 the product site (site/)", () => {
  it("sends the same baseline headers as the app", () => {
    const site = JSON.parse(source("site/vercel.json")) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
    const sent = Object.fromEntries(site.headers[0].headers.map((header) => [header.key, header.value]));
    const app = source("next.config.ts");
    for (const key of ["X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy"]) {
      expect(app).toContain(`{ key: "${key}", value: "${sent[key]}" }`);
    }
    expect(sent["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
  });

  it("GitHub links work without JavaScript, and Fork goes to the fork page", () => {
    const repo = "https://github.com/reloways-admin/memory-app";
    for (const page of ["site/index.html", "site/ready.html", "site/datenschutz.html"]) {
      const html = source(page);
      expect(html).not.toContain('href="#"');
      for (const link of html.match(/<a [^>]*data-repo[^>]*>/g) ?? []) expect(link).toContain(`href="${repo}"`);
    }
    expect(source("site/index.html")).toMatch(new RegExp(`href="${repo}/fork" data-fork`));
  });
});
