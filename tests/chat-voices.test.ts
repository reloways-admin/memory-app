import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { chatNameOf, dayOfFile, readWhatsAppChat } from "@/lib/import/whatsapp";
import { exportPath, readTelegramVoices } from "@/lib/import/telegram";
import { zipEntries, zipFile } from "@/lib/import/zip";

/** A small ZIP, the way a phone writes one: the text compressed, the media stored. */
function makeZip(files: { name: string; data: Buffer; deflate?: boolean }[]): Blob {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const body = file.deflate ? deflateRawSync(file.data) : file.data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(file.deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(file.deflate ? 8 : 0, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, name, body);
    central.push(entry, name);
    offset += 30 + name.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([new Uint8Array(Buffer.concat([...parts, directory, end]))]);
}

describe("WhatsApp chat exports", () => {
  const iphone = [
    "[24.12.16, 18:02:11] Lena: Frohe Weihnachten!",
    "[12.08.19, 14:33:20] Ruth Adler: ‎<attached: 00000012-AUDIO-2019-08-12-14-33-20.opus>",
    "[12.08.19, 14:35:01] Lena: ‎<attached: 00000013-PHOTO-2019-08-12-14-35-01.jpg>",
    "[13.08.19, 09:10:00] Daniel: ‎<attached: 00000014-AUDIO-2019-08-13-09-10-00.opus>",
    "Eine zweite Zeile ohne Datum",
  ].join("\n");
  const files = ["_chat.txt", "00000012-AUDIO-2019-08-12-14-33-20.opus", "00000013-PHOTO-2019-08-12-14-35-01.jpg", "00000014-AUDIO-2019-08-13-09-10-00.opus"];

  it("finds the voice messages of an iPhone export, with sender and time", () => {
    const chat = readWhatsAppChat(iphone, files, "Familie");
    expect(chat.messages).toBe(4);
    expect(chat.first).toBe("2016-12-24");
    expect(chat.last).toBe("2019-08-13");
    expect(chat.voices).toEqual([
      { file: "00000012-AUDIO-2019-08-12-14-33-20.opus", from: "Ruth Adler", sentAt: "2019-08-12T14:33:20" },
      { file: "00000014-AUDIO-2019-08-13-09-10-00.opus", from: "Daniel", sentAt: "2019-08-13T09:10:00" },
    ]);
  });

  it("reads an Android export in any language, month first when the files say so", () => {
    const android = [
      "8/12/19, 2:33 PM - Ruth: PTT-20190812-WA0007.opus (file attached)",
      "8/3/19, 9:05 AM - Mum: PTT-20190803-WA0002.opus (Datei angehängt)",
      "8/3/19, 9:06 AM - Mum: IMG-20190803-WA0003.jpg (הקובץ מצורף)",
    ].join("\n");
    const chat = readWhatsAppChat(android, ["PTT-20190812-WA0007.opus", "PTT-20190803-WA0002.opus", "IMG-20190803-WA0003.jpg"]);
    expect(chat.voices).toEqual([
      { file: "PTT-20190812-WA0007.opus", from: "Ruth", sentAt: "2019-08-12T14:33:00" },
      { file: "PTT-20190803-WA0002.opus", from: "Mum", sentAt: "2019-08-03T09:05:00" },
    ]);
    expect(chat.first).toBe("2019-08-03");
  });

  it("reads Hebrew names and day-first dates", () => {
    const hebrew = "12.8.2019, 14:33 - רות: PTT-20190812-WA0007.opus (הקובץ מצורף)";
    expect(readWhatsAppChat(hebrew, ["PTT-20190812-WA0007.opus"]).voices[0]).toEqual({ file: "PTT-20190812-WA0007.opus", from: "רות", sentAt: "2019-08-12T14:33:00" });
  });

  it("knows a file's day and the chat's name", () => {
    expect(dayOfFile("PTT-20190812-WA0007.opus")).toEqual({ day: "2019-08-12", time: null });
    expect(dayOfFile("00000012-AUDIO-2019-08-12-14-33-20.opus")).toEqual({ day: "2019-08-12", time: "14:33:20" });
    expect(chatNameOf("WhatsApp Chat - Familie.zip")).toBe("Familie");
    expect(chatNameOf("WhatsApp-Chat mit Lena.zip")).toBe("Lena");
    expect(chatNameOf("WhatsApp Chat with Mum.txt")).toBe("Mum");
    expect(chatNameOf("צ'אט WhatsApp עם משפחה.zip")).toBe("משפחה");
    expect(chatNameOf("export.zip")).toBeNull();
  });

  it("keeps every message, with its words, its file and the lines that follow it", () => {
    const chat = readWhatsAppChat(iphone, files, "Familie");
    expect(chat.all).toHaveLength(4);
    expect(chat.all[0]).toEqual({ i: 0, from: "Lena", at: "2016-12-24T18:02:11", text: "Frohe Weihnachten!", file: null, media: null });
    expect(chat.all[1]).toMatchObject({ from: "Ruth Adler", at: "2019-08-12T14:33:20", text: "", file: "00000012-AUDIO-2019-08-12-14-33-20.opus", media: "voice" });
    expect(chat.all[2]).toMatchObject({ from: "Lena", text: "", file: "00000013-PHOTO-2019-08-12-14-35-01.jpg", media: "photo" });
    expect(chat.all[3]).toMatchObject({ from: "Daniel", media: "voice", text: "Eine zweite Zeile ohne Datum" });
    const android = readWhatsAppChat("12/08/2019, 14:35 - Mum: IMG-20190812-WA0003.jpg (file attached)\nAm See", ["IMG-20190812-WA0003.jpg"]);
    expect(android.all[0]).toMatchObject({ text: "Am See", media: "photo", at: "2019-08-12T14:35:00" });
  });

  it("ignores text that isn't a chat", () => {
    expect(readWhatsAppChat("hello\nworld", []).voices).toEqual([]);
  });
});

describe("Telegram exports", () => {
  it("finds voice messages in result.json", () => {
    const json = JSON.stringify({
      name: "Familie",
      messages: [
        { type: "message", date: "2016-12-24T18:02:11", from: "Lena", text: "Frohe Weihnachten" },
        { type: "message", date: "2019-08-12T14:33:20", from: "Ruth", media_type: "voice_message", file: "voice_messages/audio_1@12-08-2019_14-33-20.ogg", duration_seconds: 9 },
        { type: "message", date: "2019-08-13T10:00:00", from: "Daniel", media_type: "voice_message", file: "(File not included. Change data exporting settings to download.)" },
      ],
    });
    const chat = readTelegramVoices(json);
    expect(chat.name).toBe("Familie");
    expect(chat.messages).toBe(3);
    expect(chat.voices).toEqual([{ file: "voice_messages/audio_1@12-08-2019_14-33-20.ogg", from: "Ruth", sentAt: "2019-08-12T14:33:20" }]);
    expect(chat.all.map((message) => [message.from, message.text, message.media])).toEqual([
      ["Lena", "Frohe Weihnachten", null],
      ["Ruth", "", "voice"],
      ["Daniel", "", null],
    ]);
    expect(exportPath("ChatExport_2019/voice_messages/audio_1@12-08-2019_14-33-20.ogg")).toBe("voice_messages/audio_1@12-08-2019_14-33-20.ogg");
    expect(readTelegramVoices("not json").voices).toEqual([]);
  });
});

describe("the ZIP reader", () => {
  it("lists the files and opens stored and compressed ones", async () => {
    const text = Buffer.from("[12.08.19, 14:33:20] Ruth: hallo\n".repeat(50), "utf8");
    const sound = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const zip = makeZip([
      { name: "_chat.txt", data: text, deflate: true },
      { name: "00000012-AUDIO-2019-08-12-14-33-20.opus", data: sound },
    ]);
    const entries = await zipEntries(zip);
    expect(entries?.map((entry) => entry.name)).toEqual(["_chat.txt", "00000012-AUDIO-2019-08-12-14-33-20.opus"]);
    expect(await (await zipFile(zip, entries![0])).text()).toBe(text.toString("utf8"));
    expect(Buffer.from(await (await zipFile(zip, entries![1])).arrayBuffer())).toEqual(sound);
    expect(await zipEntries(new Blob(["not a zip at all, just words"]))).toBeNull();
  });
});
