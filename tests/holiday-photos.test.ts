import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { holidaySuggestions } from "@/lib/holiday-data";

/**
 * "To review" shows each holiday's photos in a window, each with ✓ / ✗
 * (components/import/HolidaysSection.tsx), so a suggestion carries all of them, not only the six
 * small ones on its card.
 */
let db: Db;
beforeAll(async () => {
  db = await openLocalDb();
});

describe("a holiday's photos", () => {
  it("come with all their ids, while the card keeps six small ones", async () => {
    const days = ["2025-12-24", "2025-12-24", "2025-12-25", "2025-12-25", "2025-12-25", "2025-12-26", "2025-12-26", "2025-12-26"];
    const photos = days.map((day, i) => ({ id: `xmas${i}`, day, thumb: `/m/xmas${i}/thumb.jpg` }));
    const [christmas] = await holidaySuggestions(db, null, photos, { lang: "en", withSaved: true });
    expect(christmas.key).toBe("christmas:2025-12-24");
    expect(christmas.count).toBe(8);
    expect([...christmas.ids].sort()).toEqual(photos.map((photo) => photo.id).sort());
    expect(christmas.thumbs).toHaveLength(6);
  });
});
