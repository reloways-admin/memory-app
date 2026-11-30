/**
 * The date a phone, a camera or a chat app wrote into a photo's file name, for photos whose own
 * date (EXIF) is missing, as in photos from chats. Only patterns that are unambiguous are read.
 */
export type NameDate = {
  /** "YYYY-MM-DDTHH:MM:SS" when the time is in the name too, else null. */
  takenAt: string | null;
  /** "YYYY-MM-DD". */
  day: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

function make(y: number, mo: number, d: number, h?: number, mi?: number, s?: number, today = new Date()): NameDate | null {
  if (y < 1900 || y > today.getFullYear() || mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate()) return null;
  const day = `${y}-${pad(mo)}-${pad(d)}`;
  if (new Date(`${day}T00:00:00`).getTime() > today.getTime() + 86_400_000) return null;
  const hasTime = h !== undefined && mi !== undefined && h < 24 && mi < 60 && (s ?? 0) < 60;
  return { day, takenAt: hasTime ? `${day}T${pad(h)}:${pad(mi)}:${pad(s ?? 0)}` : null };
}

/** Reads a date from a file name (with or without folders and extension), or null. */
export function dateFromFileName(name: string, today = new Date()): NameDate | null {
  const base = name.split(/[\\/]/).pop() ?? name;
  let m: RegExpExecArray | null;
  // Telegram: photo_12@12-05-2019_14-33-20.jpg
  if ((m = /@(\d{2})-(\d{2})-(\d{4})_(\d{2})-(\d{2})-(\d{2})/.exec(base))) {
    return make(+m[3], +m[2], +m[1], +m[4], +m[5], +m[6], today);
  }
  // WhatsApp: IMG-20190512-WA0001.jpg
  if ((m = /(?:IMG|VID|PTT|AUD|STK)-(\d{4})(\d{2})(\d{2})-WA\d+/i.exec(base))) {
    return make(+m[1], +m[2], +m[3], undefined, undefined, undefined, today);
  }
  // Phones and cameras: IMG_20190512_143320, PXL_20190512_143320123, 20190512_143320, 20190512-143320
  if ((m = /(?:^|[^0-9])(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/.exec(base))) {
    return make(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], today);
  }
  // Screenshots and many apps: 2019-05-12 14.33.20, 2019-05-12_14-33-20, 2019-05-12 at 14.33.20
  if ((m = /(\d{4})-(\d{2})-(\d{2})(?:[ _T](?:at |um |à )?(\d{2})[.:-](\d{2})(?:[.:-](\d{2}))?)?/.exec(base))) {
    return m[4] !== undefined
      ? make(+m[1], +m[2], +m[3], +m[4], +m[5], m[6] !== undefined ? +m[6] : 0, today)
      : make(+m[1], +m[2], +m[3], undefined, undefined, undefined, today);
  }
  return null;
}

/** File names that say "screenshot" in the languages people use here. */
export function looksLikeScreenshot(name: string): boolean {
  return /screen ?shot|bildschirmfoto|צילום מסך|capture d.écran/i.test(name);
}
