/**
 * The demo place: a made-up person, Ruth Adler (1938–2021), with memories written by a made-up
 * family. Nothing here is about a real person; the pictures are drawn by demo/make_photos.py, and
 * the recordings are soft tones made by demo/make_audio.py (never a made-up voice).
 * Most words are German (the demo's main language); a few are Hebrew or English, to show how
 * a family writes in its own languages and how the app translates.
 */
export const DEMO = {
  settings: {
    name: "Ruth",
    names: { de: "Ruth", en: "Ruth", he: "רות" },
    fullName: "Ruth Adler",
    born: "1938-04-12",
    died: "2021-11-03",
    about:
      "Ruth hat gern gelacht, schlecht gesungen und jedem Gast etwas zu essen hingestellt. Hier sammeln wir, was wir von ihr behalten wollen.",
    defaultLang: "de" as const,
  },
  /** Who wrote: the demo's owner and three family members (they need no links in the demo). */
  members: [
    { id: "demoowner001", name: "Demo", role: "owner" as const },
    { id: "demolena0001", name: "Lena", role: "member" as const },
    { id: "demodaniel01", name: "Daniel", role: "member" as const },
    { id: "demomiriam01", name: "Miriam", role: "member" as const },
  ],
  people: [
    { id: "demokarl0001", name: "Karl", relation: "Ehemann" },
    { id: "demoanna0001", name: "Anna", relation: "Schwester" },
    { id: "demodanielp1", name: "Daniel", relation: "Sohn" },
    { id: "demolenap001", name: "Lena", relation: "Enkelin" },
    { id: "demomiriamp1", name: "Miriam", relation: "Freundin aus Haifa" },
  ],
  places: [
    { id: "demoluebeck1", name: "Lübeck" },
    { id: "demosylt0001", name: "Sylt" },
    { id: "demohaifa001", name: "Haifa" },
    { id: "demoberlin01", name: "Berlin" },
    { id: "demowald0001", name: "Schwarzwald" },
  ],
  memories: [
    { id: "demom0000001", photo: "old-house", date: "1945", approx: true, place: "demoluebeck1", people: ["demoanna0001"], by: "demolena0001",
      text: "Das Haus in der Glockengießerstraße. Ruth sagte immer, im Winter war es drinnen kälter als draußen." },
    { id: "demom0000002", photo: "field-1952", date: "1952-08", place: "demowald0001", people: ["demoanna0001"], by: "demolena0001",
      text: "Sommer bei der Tante im Schwarzwald. Sie hat jeden Tag Heidelbeeren gepflückt – und die Hälfte gleich gegessen." },
    { id: "demom0000003", kind: "story", title: "Wie sie Karl kennenlernte", date: "1959", place: "demoluebeck1", people: ["demokarl0001"], by: "demodaniel01",
      text: "Im Winter 1959 rutschte sie auf dem Eis vor der Stadtbibliothek aus. Ein junger Mann half ihr auf und trug ihre Bücher bis nach Hause.\n\nAm nächsten Tag stand er wieder vor der Bibliothek – ohne Grund, sagte er. Ein Jahr später waren sie verheiratet." },
    { id: "demom0000004", photo: "sea-1961", date: "1961-07-19", place: "demosylt0001", people: ["demokarl0001"], by: "demodaniel01",
      text: "Die erste gemeinsame Reise mit Karl. Sie war als Erste im Wasser, wie immer." },
    { id: "demom0000005", photo: "hills-1964", date: "1964-05", place: "demohaifa001", people: ["demomiriamp1"], by: "demomiriam01",
      text: "הטיול הראשון שלה לחיפה. היא התאהבה בכרמל, בים, ובאנשים – ובי, כך היא אמרה." },
    { id: "demom0000006", photo: "garden-1970", date: "1970-06-14", place: "demoluebeck1", people: ["demodanielp1", "demokarl0001"], by: "demodaniel01",
      text: "Mein fünfter Geburtstag im Garten. Der Kuchen ist umgefallen, alle haben trotzdem gegessen." },
    { id: "demom0000007", photo: "snow-1975", date: "1975-12-24", place: "demoluebeck1", people: ["demodanielp1", "demokarl0001"], by: "demodaniel01",
      text: "Heiligabend. Das Licht im Fenster brannte bis spät, damit alle den Weg finden." },
    { id: "demom0000008", photo: "kitchen-1979", date: "1979", place: "demoluebeck1", people: [], by: "demolena0001",
      text: "Ihre Küche. Auf dem Tisch stand immer etwas: Kuchen, Suppe, oder beides." },
    { id: "demom0000009", photo: "lake-1983", date: "1983-09-03", place: "demowald0001", people: ["demokarl0001"], by: "demodaniel01",
      text: "Am Titisee, der letzte lange Urlaub mit Karl." },
    { id: "demom0000010", photo: "city-1989", date: "1989-11-10", place: "demoberlin01", people: ["demodanielp1"], by: "demodaniel01",
      text: "Berlin, am Tag nach dem Mauerfall. Sie hat die ganze Nacht nicht geschlafen und allen Fremden Kaffee angeboten." },
    { id: "demom0000011", photo: "garden-1994", date: "1994-06", place: "demoluebeck1", people: ["demolenap001"], by: "demolena0001",
      text: "Ich helfe im Garten – vor allem beim Erdbeeren-Essen." },
    { id: "demom0000012", photo: "sea-1999", date: "1999-08-02", place: "demosylt0001", people: ["demolenap001", "demodanielp1"], by: "demolena0001",
      text: "Wieder auf Sylt, diesmal mit mir. Sie hat mir gezeigt, wo Opa ihr den Antrag gemacht hat." },
    { id: "demom0000013", photo: "hills-2003", date: "2003-04", place: "demohaifa001", people: ["demomiriamp1"], by: "demomiriam01",
      text: "Back in Haifa together after forty years. We talked until the sun came up, as if no time had passed." },
    { id: "demom0000014", photo: "snow-2008", date: "2008-01", place: "demowald0001", people: ["demodanielp1"], by: "demodaniel01",
      text: "Schnee bis zu den Fenstern. Sie wollte trotzdem spazieren gehen – und ist natürlich gegangen." },
    { id: "demom0000015", photo: "lake-2012", date: "2012-07-21", place: "demowald0001", people: ["demolenap001"], by: "demolena0001",
      text: "Ihr Lieblingsplatz am See, mit Thermoskanne und zwei Bechern. Einer war immer für den, der gerade vorbeikam." },
    { id: "demom0000016", photo: "kitchen-2016", date: "2016-12-23", place: "demoluebeck1", people: ["demolenap001", "demodanielp1"], by: "demolena0001",
      text: "Plätzchen backen. Das Rezept stand nirgends – nur in ihrem Kopf, und jetzt in unserem." },
    { id: "demom0000017", photo: "field-2019", date: "2019-08-15", place: "demowald0001", people: ["demolenap001"], by: "demolena0001",
      text: "Ein letzter Sommer auf dem Land. Sie hat jedem Traktor zugewinkt." },
    { id: "demom0000018", kind: "story", title: "Ihr Apfelkuchen", date: null, place: null, people: [], by: "demolena0001",
      text: "Mehl „nach Gefühl“, Butter „ordentlich“, Äpfel „so viele, wie da sind“. Wir haben es oft versucht. Er schmeckt nie ganz wie ihrer – aber fast." },
    // Recordings: soft tones stand in for voices (demo/make_audio.py), the demo never makes up a voice.
    { id: "demom0000019", kind: "audio", audio: "lied", own: true, title: "Ein Lied, schlecht gesungen – mit Absicht", date: "1987-12-24", place: "demoluebeck1", people: [], by: "demodaniel01",
      text: "Weihnachten 1987, von der alten Kassette. Sie wusste genau, dass sie falsch singt, und hat extra laut gesungen." },
    { id: "demom0000020", kind: "audio", audio: "geburtstag", own: true, title: "Geburtstagsgruß für Lena", date: "2019-08-12", place: null, people: ["demolenap001"], by: "demolena0001",
      text: "Eine Sprachnachricht zu meinem Geburtstag. Ich höre sie jedes Jahr am 12. August." },
    { id: "demom0000021", kind: "audio", audio: "mailbox", own: true, title: "Auf der Mailbox, Sonntag um zehn", date: "2014-03-09", place: null, people: [], by: "demolena0001",
      text: "„Ruf zurück, wenn du Zeit hast. Kein Stress.“ Jeden Sonntag." },
    { id: "demom0000022", kind: "audio", audio: "apfelkuchen", own: false, title: "Daniel erzählt von ihrem Apfelkuchen", date: "2022-05-11", place: "demoluebeck1", people: ["demodanielp1"], by: "demodaniel01",
      text: "Aufgenommen am Küchentisch, ein halbes Jahr danach." },
  ],
  comments: [
    { memory: "demom0000004", by: "demolena0001", text: "Ich habe dieses Foto noch nie gesehen. Sie sieht so glücklich aus." },
    { memory: "demom0000010", by: "demolena0001", text: "Sie hat mir davon so oft erzählt." },
    { memory: "demom0000005", by: "demodaniel01", text: "Diese Reise hat sie ihr Leben lang begleitet." },
  ],
  hearts: [
    { memory: "demom0000004", by: "demolena0001" },
    { memory: "demom0000004", by: "demomiriam01" },
    { memory: "demom0000016", by: "demodaniel01" },
  ],
  notes: [
    { by: "demolena0001", text: "Ich vermisse deine Stimme am Telefon, jeden Sonntag um zehn." },
    { by: "demomiriam01", text: "חברה שלי, אני עדיין שומרת את כל המכתבים שלך. הם בקופסה ליד המיטה." },
    { by: "demodaniel01", text: "Danke, dass du mir beigebracht hast, ohne Rezept zu backen. Es klappt immer noch nicht." },
    { by: "demolena0001", text: "Heute habe ich jemandem einen Becher Kaffee mitgebracht, einfach so. Das hätte dir gefallen." },
  ],
  slideshow: {
    id: "demoshow0001",
    title: "Ruth – ein Leben",
    memories: ["demom0000001", "demom0000002", "demom0000004", "demom0000005", "demom0000006", "demom0000007", "demom0000010", "demom0000012", "demom0000013", "demom0000015", "demom0000016", "demom0000017"],
  },
  cover: "demom0000004",
};
