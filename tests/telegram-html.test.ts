import { describe, expect, it } from "vitest";
import { chatPhotosFromHtml, htmlPagesInOrder, plainText, readTelegramHtml, telegramDate } from "@/lib/import/telegram-html";
import { isTelegramExtra } from "@/lib/import/telegram";

/** A made-up chat in the shape Telegram for macOS writes (classes, titles, links as in a real export). */
const page = `<!DOCTYPE html><html><body><div class="page_wrap"><div class="history">
<div class="message service" id="message-1"><div class="body details">20 February 2024</div></div>
<div class="message default clearfix" id="message101"><div class="pull_left userpic_wrap"><img class="userpic" src="photos/author_1.jpg"></div><div class="body">
<div class="pull_right date details" title="20 February 2024, 11:14:21">11:14</div>
<div class="from_name">Ruth Adler</div>
<div class="text">Guten Morgen &amp; sch&ouml;n<br>dass du da bist &#128522;</div></div></div>
<div class="message default clearfix joined" id="message102"><div class="body">
<div class="pull_right date details" title="20 February 2024, 11:15:02">11:15</div>
<div class="media_wrap clearfix"><a class="photo_wrap clearfix pull_left" href="photos/photo_102_0.jpg"><img class="photo" src="photos/photo_102_0_thumb.jpg"></a></div></div></div>
<div class="message default clearfix" id="message103"><div class="pull_left userpic_wrap"><img class="userpic" src="photos/author_2.jpg"></div><div class="body">
<div class="pull_right date details" title="20 February 2024, 11:16:40">11:16</div>
<div class="from_name">Lena</div>
<div class="media_wrap clearfix"><a class="media clearfix pull_left block_link media_voice_message" href="voice_messages/103_file_103_0.ogg"><div class="fill pull_left"></div></a></div></div></div>
<div class="message default clearfix joined" id="message104"><div class="body">
<div class="pull_right date details" title="20 February 2024, 11:17:00">11:17</div>
<div class="media_wrap clearfix"><a class="video_file_wrap clearfix pull_left round" href="round_video_messages/104_video.mp4"><img class="video_file" src="thumbs/thumb_104_0.jpg"></a></div></div></div>
<div class="message default clearfix" id="message105"><div class="pull_left userpic_wrap"></div><div class="body">
<div class="pull_right date details" title="21 February 2024, 09:00:00">09:00</div>
<div class="from_name">Ruth Adler</div>
<div class="media_wrap clearfix"><a class="media clearfix pull_left block_link media_location" href="https://maps.google.com/?q=52.448142,13.284487"><div class="fill pull_left"></div></a></div></div></div>
<div class="message default clearfix joined" id="message106"><div class="body">
<div class="pull_right date details" title="21 February 2024, 09:01:00">09:01</div>
<div class="forwarded body"><div class="from_name">Someone Else</div><div class="text">Weitergeleitet</div></div></div></div>
</div></div></body></html>`;

describe("Telegram's HTML export", () => {
  it("reads both ways Telegram writes the time", () => {
    expect(telegramDate("20 February 2024, 11:14:21")).toBe("2024-02-20T11:14:21");
    expect(telegramDate("20.02.2024 11:14:21 UTC+01:00")).toBe("2024-02-20T11:14:21");
    expect(telegramDate("3 März 2022, 08:05")).toBe("2022-03-03T08:05:00");
    expect(telegramDate("whenever")).toBeNull();
  });

  it("turns the export's text into plain words", () => {
    expect(plainText("a &amp; b<br>c &#128522; &lt;3")).toBe("a & b\nc 😊 <3");
  });

  it("finds every message with sender, time, words and what it carries", () => {
    const chat = readTelegramHtml([page]);
    expect(chat.messages).toBe(6);
    expect(chat.first).toBe("2024-02-20");
    expect(chat.last).toBe("2024-02-21");
    expect(chat.all.map((m) => [m.from, m.at, m.media])).toEqual([
      ["Ruth Adler", "2024-02-20T11:14:21", null],
      ["Ruth Adler", "2024-02-20T11:15:02", "photo"],
      ["Lena", "2024-02-20T11:16:40", "voice"],
      ["Lena", "2024-02-20T11:17:00", "video"],
      ["Ruth Adler", "2024-02-21T09:00:00", null],
      ["Ruth Adler", "2024-02-21T09:01:00", null],
    ]);
    expect(chat.all[0].text).toBe("Guten Morgen & schön\ndass du da bist 😊".replace("schön", "sch&ouml;n"));
    expect(chat.voices).toEqual([{ file: "voice_messages/103_file_103_0.ogg", from: "Lena", sentAt: "2024-02-20T11:16:40" }]);
    expect(chat.locations.get(4)).toEqual({ lat: 52.448142, lng: 13.284487 });
  });

  it("gives the photo import each photo and video with its time and the words near it", () => {
    const photos = chatPhotosFromHtml(readTelegramHtml([page]));
    expect(photos).toEqual([
      { path: "photos/photo_102_0.jpg", takenAt: "2024-02-20T11:15:02", text: "Guten Morgen & sch&ouml;n\ndass du da bist 😊", from: "Ruth Adler" },
      { path: "round_video_messages/104_video.mp4", takenAt: "2024-02-20T11:17:00", text: "", from: "Lena" },
    ]);
  });

  it("keeps the pages of a long chat in order", () => {
    const files = ["ChatExport/messages10.html", "ChatExport/messages2.html", "ChatExport/messages.html", "ChatExport/photos/a.jpg"].map((path) => ({ path }));
    expect(htmlPagesInOrder(files).map((file) => file.path)).toEqual(["ChatExport/messages.html", "ChatExport/messages2.html", "ChatExport/messages10.html"]);
  });
});

describe("Telegram's HTML export: files and extras", () => {
  const files = `<div class="message default clearfix" id="message201"><div class="body">
<div class="pull_right date details" title="5 March 2024, 18:00:00">18:00</div>
<div class="from_name">Lena</div>
<div class="media_wrap clearfix"><a class="media clearfix pull_left block_link media_file" href="files/201_IMG_0042.JPG"><img class="thumb pull_left" src="thumbs/thumb_201_0.jpg"></a></div></div></div>
<div class="message default clearfix joined" id="message202"><div class="body">
<div class="pull_right date details" title="5 March 2024, 18:01:00">18:01</div>
<div class="media_wrap clearfix"><a class="media clearfix pull_left block_link media_file" href="files/202_kino_ticket.pdf"></a></div></div></div>
<div class="message default clearfix joined" id="message203"><div class="body">
<div class="pull_right date details" title="5 March 2024, 18:02:00">18:02</div>
<div class="media_wrap clearfix"><a class="media clearfix pull_left block_link media_file" href="files/203_beach.mov"></a></div>
<div class="text">Das Meer!</div></div></div>`;

  it("reads photos and videos sent as files, with their time and words", () => {
    const chat = readTelegramHtml([files]);
    expect(chat.all.map((m) => [m.file, m.media])).toEqual([
      ["files/201_IMG_0042.JPG", "photo"],
      ["files/202_kino_ticket.pdf", "other"],
      ["files/203_beach.mov", "video"],
    ]);
    expect(chatPhotosFromHtml(chat).map((p) => [p.path, p.takenAt, p.text])).toEqual([
      ["files/201_IMG_0042.JPG", "2024-03-05T18:00:00", ""],
      ["files/203_beach.mov", "2024-03-05T18:02:00", "Das Meer!"],
    ]);
  });

  it("leaves out the export's previews, link pictures and icons", () => {
    for (const path of ["Export/thumbs/thumb_1.jpg", "webpage_thumbs/x.jpg", "Export/stickers/a.webp", "images/back.png", "video_files/a.mp4_thumb.jpg", "css/style.css", "Export/photos/author_338840930.jpg", "photos/avatar.jpg"]) {
      expect(isTelegramExtra(path)).toBe(true);
    }
    for (const path of ["Export/photos/photo_1@20-02-2024_11-14-21.jpg", "files/201_IMG_0042.JPG", "video_files/a.mp4", "round_video_messages/b.mp4", "voice_messages/c.ogg"]) {
      expect(isTelegramExtra(path)).toBe(false);
    }
  });
});
