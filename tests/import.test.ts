import { describe, expect, it } from "vitest";
import { dateFromFileName, looksLikeScreenshot } from "../lib/import/filename-date";
import { exportPath, readTelegramExport } from "../lib/import/telegram";
import { dhashFromGrey, hashDistance, isDuplicate, isMeaningful } from "../lib/import/phash";

const today = new Date("2026-11-30T12:00:00");

describe("dateFromFileName", () => {
  it("reads Telegram, WhatsApp, phone and screenshot names", () => {
    expect(dateFromFileName("photos/photo_12@12-05-2019_14-33-20.jpg", today)).toEqual({ day: "2019-05-12", takenAt: "2019-05-12T14:33:20" });
    expect(dateFromFileName("IMG-20190512-WA0001.jpg", today)).toEqual({ day: "2019-05-12", takenAt: null });
    expect(dateFromFileName("IMG_20190512_143320.jpg", today)).toEqual({ day: "2019-05-12", takenAt: "2019-05-12T14:33:20" });
    expect(dateFromFileName("PXL_20210801_091502123.jpg", today)?.takenAt).toBe("2021-08-01T09:15:02");
    expect(dateFromFileName("Screenshot 2023-03-04 at 10.11.12.png", today)?.takenAt).toBe("2023-03-04T10:11:12");
    expect(dateFromFileName("2018-07-01.jpg", today)).toEqual({ day: "2018-07-01", takenAt: null });
  });

  it("refuses impossible or future dates and plain names", () => {
    expect(dateFromFileName("IMG_20191332_101010.jpg", today)).toBeNull();
    expect(dateFromFileName("IMG_20300101_101010.jpg", today)).toBeNull();
    expect(dateFromFileName("DSC01234.JPG", today)).toBeNull();
    expect(dateFromFileName("holiday.jpg", today)).toBeNull();
  });

  it("knows screenshot names", () => {
    expect(looksLikeScreenshot("Bildschirmfoto 2023-01-01 um 10.00.00.png")).toBe(true);
    expect(looksLikeScreenshot("IMG_1234.jpg")).toBe(false);
  });
});

describe("readTelegramExport", () => {
  const json = JSON.stringify({
    name: "Family",
    messages: [
      { id: 1, type: "message", date: "2019-05-12T14:33:20", from: "Lena", photo: "photos/photo_1@12-05-2019_14-33-20.jpg", text: "" },
      { id: 2, type: "message", date: "2019-05-12T14:34:00", from: "Lena", text: [{ type: "plain", text: "Am See " }, "mit Oma"] },
      { id: 3, type: "message", date: "2019-05-13T09:00:00", from: "Daniel", photo: "photos/photo_2@13-05-2019_09-00-00.jpg", text: "Frühstück" },
      { id: 4, type: "message", date: "2019-05-14T09:00:00", from: "Daniel", file: "files/IMG_1.JPG", mime_type: "image/jpeg", text: "" },
      { id: 5, type: "message", date: "2019-05-15T09:00:00", from: "Daniel", file: "files/doc.pdf", mime_type: "application/pdf", text: "" },
      { id: 6, type: "message", date: "2019-05-16T09:00:00", from: "Daniel", photo: "(File not included. Change data exporting settings to download.)", text: "" },
      { id: 7, type: "service", date: "2019-05-16T10:00:00", action: "pin_message" },
    ],
  });

  it("finds photos with their dates and words, and only photos", () => {
    const photos = readTelegramExport(json);
    expect(photos.map((photo) => photo.path)).toEqual([
      "photos/photo_1@12-05-2019_14-33-20.jpg",
      "photos/photo_2@13-05-2019_09-00-00.jpg",
      "files/IMG_1.JPG",
    ]);
    expect(photos[0]).toMatchObject({ takenAt: "2019-05-12T14:33:20", text: "Am See mit Oma", from: "Lena" });
    expect(photos[1].text).toBe("Frühstück");
    expect(photos[2].text).toBe("");
  });

  it("reads a whole-account export and survives bad input", () => {
    const account = JSON.stringify({ chats: { list: [{ messages: JSON.parse(json).messages }] } });
    expect(readTelegramExport(account)).toHaveLength(3);
    expect(readTelegramExport("not json")).toEqual([]);
    expect(readTelegramExport("{}")).toEqual([]);
  });

  it("matches the browser's paths to the export's", () => {
    expect(exportPath("ChatExport_2024-01-01/photos/photo_1@12-05-2019_14-33-20.jpg")).toBe("photos/photo_1@12-05-2019_14-33-20.jpg");
    expect(exportPath("photo_1.jpg")).toBe("photo_1.jpg");
  });
});

describe("photo fingerprints", () => {
  const grey = Array.from({ length: 72 }, (_, i) => (i * 37) % 255);
  const hash = dhashFromGrey(grey);

  it("makes 16 hex digits and finds near copies", () => {
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    expect(hashDistance(hash, hash)).toBe(0);
    const near = grey.slice();
    near[0] = 254;
    expect(hashDistance(hash, dhashFromGrey(near))).toBeLessThanOrEqual(2);
    expect(isDuplicate(hash, ["0000000000000000", hash])).toBe(true);
    expect(hashDistance("0000000000000000", "ffffffffffffffff")).toBe(64);
  });

  it("ignores flat pictures", () => {
    expect(isMeaningful("0000000000000000")).toBe(false);
    expect(isMeaningful(hash)).toBe(true);
  });
});
