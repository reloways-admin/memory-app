/**
 * The demo place: a made-up person, Ruth Adler (1938–2021), with memories written by a made-up
 * family. Nothing here is about a real person. The photos were made with an image AI for the demo
 * (demo/photos/ruth-NN.jpg), the same made-up family from 1943 to 2021; the recordings are soft
 * tones made by demo/make_audio.py (never a made-up voice).
 * Most words are German (the demo's main language); a few are Hebrew or English, to show how a
 * family writes in its own languages. Every text comes with its translations (`tr`), so the
 * public demo needs no AI to show it in all three languages (lib/ai/demo.ts).
 */
import type { DemoMemory } from "@/lib/demo-seed";

const L = "demoluebeck1";
const SYLT = "demosylt0001";
const HAIFA = "demohaifa001";
const BERLIN = "demoberlin01";
const WALD = "demowald0001";
const TRAVE = "demotrave001";
const RUTH = "demoruthp001";
const KARL = "demokarl0001";
const ANNA = "demoanna0001";
const DANIEL = "demodanielp1";
const LENA = "demolenap001";
const MIRIAM = "demomiriamp1";
const BY_LENA = "demolena0001";
const BY_DANIEL = "demodaniel01";
const BY_MIRIAM = "demomiriam01";

type Words = { de?: string; en?: string; he?: string };

/** A photo of the demo: ruth-NN.jpg, 1280 × 853 unless said; its words in the language written first. */
function photo(n: number, date: string | null, place: string | null, people: string[], by: string, text: Words, more: Partial<DemoMemory> = {}): DemoMemory {
  const nn = String(n).padStart(2, "0");
  const source = text.de ?? text.he ?? text.en ?? "";
  return { id: `demop00000${nn}`, photo: `ruth-${nn}`, size: [1280, 853], date, place, people, by, text: source, tr: { text }, ...more };
}

const memories: DemoMemory[] = [
  photo(1, "1943", L, [RUTH, ANNA], BY_LENA, {
    de: "Ruth und Anna auf den Stufen in der Glockengießerstraße. Anna hat sie immer an der Hand gehalten.",
    en: "Ruth and Anna on the steps in Glockengießerstraße. Anna always held her hand.",
    he: "רות ואנה על המדרגות ברחוב גלוקנגיסרשטראסה. אנה תמיד החזיקה לה את היד.",
  }, { approx: true, calm: "in", reprint: true }),
  photo(2, "1945", L, [RUTH, ANNA], BY_LENA, {
    de: "Der kalte Winter 1945. Die Mützen hatte ihre Mutter aus einem alten Pullover gestrickt.",
    en: "The cold winter of 1945. Their mother knitted the hats from an old sweater.",
    he: "החורף הקר של 1945. אמא שלהן סרגה את הכובעים מסוודר ישן.",
  }, { reprint: true }),
  photo(3, "1947", L, [RUTH], BY_DANIEL, {
    de: "Am liebsten las sie auf dem Fensterbrett, wo das Licht am längsten blieb.",
    en: "Her favourite place to read was the window sill, where the light stayed longest.",
    he: "המקום האהוב עליה לקרוא היה אדן החלון, שם האור נשאר הכי הרבה זמן.",
  }, { approx: true, reprint: true }),
  photo(4, "1949-07", TRAVE, [RUTH, ANNA], BY_LENA, {
    de: "Travemünde, Sommer 1949. Die Ostsee war eiskalt, sie sind trotzdem jeden Tag hinein.",
    en: "Travemünde, summer 1949. The Baltic was ice cold; they went in every day anyway.",
    he: "טראוומינדה, קיץ 1949. הים הבלטי היה קר כקרח, והן נכנסו בכל יום בכל זאת.",
  }, { calm: "in" }),
  photo(5, "1952-08", WALD, [RUTH, ANNA], BY_LENA, {
    de: "Sommer bei der Tante im Schwarzwald. Sie hat jeden Tag Heidelbeeren gepflückt – und die Hälfte gleich gegessen.",
    en: "Summer at their aunt's in the Black Forest. She picked blueberries every day, and ate half of them right away.",
    he: "קיץ אצל הדודה ביער השחור. היא קטפה אוכמניות כל יום, ואכלה חצי מהן מיד.",
  }),
  photo(6, "1954-05", L, [RUTH], BY_DANIEL, {
    de: "Mit sechzehn ihr erstes eigenes Fahrrad. Sie fuhr damit überall hin, auch dorthin, wo sie nicht durfte.",
    en: "At sixteen, her first bicycle of her own. She rode it everywhere, including where she wasn't allowed.",
    he: "בגיל שש־עשרה, האופניים הראשונים שלה. היא רכבה עליהם לכל מקום, גם למקומות שאסור היה.",
  }),
  photo(7, "1956-11", L, [RUTH, ANNA], BY_LENA, {
    de: "Tanzabend im Gemeindesaal. Anna hat geführt, Ruth hat gelacht.",
    en: "A dance evening at the parish hall. Anna led, Ruth laughed.",
    he: "ערב ריקודים באולם הקהילה. אנה הובילה, רות צחקה.",
  }),
  photo(8, "1958", L, [RUTH], BY_LENA, {
    de: "Ihr erster Apfelkuchen in der eigenen Küche. Das Rezept hat sie nie aufgeschrieben.",
    en: "Her first apple cake in her own kitchen. She never wrote the recipe down.",
    he: "עוגת התפוחים הראשונה שלה במטבח משלה. את המתכון היא אף פעם לא כתבה.",
  }),
  photo(9, "1959-07", L, [RUTH, KARL], BY_DANIEL, {
    de: "Der Sommer nach dem Winter an der Bibliothek: Karl hat sie zum Jahrmarkt eingeladen. Er hat dreimal danebengeworfen und ihr trotzdem eine Rose geschenkt.",
    en: "The summer after that winter at the library: Karl took her to the fair. He missed three times and gave her a rose anyway.",
    he: "הקיץ שאחרי החורף ליד הספרייה: קרל הזמין אותה ליריד. הוא החטיא שלוש פעמים ונתן לה ורד בכל זאת.",
  }, { calm: "in" }),
  photo(11, "1960-06-18", L, [RUTH, KARL], BY_DANIEL, {
    de: "Hochzeit, 18. Juni 1960. Der Organist war krank, also haben alle selbst gesungen.",
    en: "Their wedding, 18 June 1960. The organist was ill, so everyone sang themselves.",
    he: "החתונה, 18 ביוני 1960. הנגן היה חולה, אז כולם שרו בעצמם.",
  }, { calm: "in" }),
  photo(10, "1961-07-19", SYLT, [RUTH, KARL], BY_DANIEL, {
    de: "Die erste gemeinsame Reise mit Karl. Sie war als Erste im Wasser, wie immer.",
    en: "The first trip together with Karl. She was first in the water, as always.",
    he: "הטיול המשותף הראשון עם קרל. היא נכנסה ראשונה למים, כמו תמיד.",
  }, { calm: "in" }),
  photo(12, "1964-05", HAIFA, [RUTH, MIRIAM], BY_MIRIAM, {
    he: "הטיול הראשון שלה לחיפה. היא התאהבה בכרמל, בים ובאנשים – ובי, כך היא אמרה.",
    de: "Ihre erste Reise nach Haifa. Sie verliebte sich in den Karmel, ins Meer und in die Menschen – und in mich, sagte sie.",
    en: "Her first trip to Haifa. She fell in love with the Carmel, the sea and the people – and with me, she said.",
  }, { calm: "in", text: "הטיול הראשון שלה לחיפה. היא התאהבה בכרמל, בים ובאנשים – ובי, כך היא אמרה." }),
  photo(54, "1965-05", L, [KARL], BY_DANIEL, {
    de: "Papas erstes Auto. Er hat es jeden Samstag gewaschen, auch wenn es geregnet hat.",
    en: "Dad's first car. He washed it every Saturday, even when it rained.",
    he: "המכונית הראשונה של אבא. הוא רחץ אותה כל שבת, גם כשירד גשם.",
  }),
  photo(13, "1966-03-14", L, [RUTH, DANIEL], BY_DANIEL, {
    de: "Ich, drei Tage alt. Sie hat später erzählt, dass sie die ganze Nacht nur geschaut hat.",
    en: "Me, three days old. She later said she spent the whole night just looking.",
    he: "אני, בן שלושה ימים. אחר כך היא סיפרה שכל הלילה היא רק הסתכלה.",
  }),
  photo(14, "1968-06", L, [KARL, DANIEL], BY_DANIEL, {
    de: "Papa hat mir das Laufen beigebracht. Mama hat fotografiert und dabei so gelacht, dass das Bild fast verwackelt ist.",
    en: "Dad taught me to walk. Mum took the picture and laughed so hard it almost came out blurred.",
    he: "אבא לימד אותי ללכת. אמא צילמה וצחקה כל כך שהתמונה כמעט יצאה מטושטשת.",
  }),
  photo(15, "1970-06-14", L, [KARL, DANIEL], BY_DANIEL, {
    de: "Mein Job im Garten: gießen. Die Hälfte ging auf meine Schuhe.",
    en: "My job in the garden: watering. Half of it went on my shoes.",
    he: "התפקיד שלי בגינה: להשקות. חצי מהמים הלך על הנעליים שלי.",
  }),
  photo(16, "1972-08", SYLT, [RUTH, KARL, DANIEL], BY_DANIEL, {
    de: "Strandkorb Nummer 112, jedes Jahr derselbe.",
    en: "Beach chair number 112, the same one every year.",
    he: "כיסא חוף מספר 112, אותו אחד כל שנה.",
  }, { calm: "in" }),
  photo(17, "1974-03-14", L, [RUTH, DANIEL], BY_DANIEL, {
    de: "Mein achter Geburtstag. Der Kuchen hatte neun Kerzen – eine zum Wachsen, sagte sie.",
    en: "My eighth birthday. The cake had nine candles – one to grow on, she said.",
    he: "יום ההולדת השמיני שלי. על העוגה היו תשעה נרות – אחד לגדול, היא אמרה.",
  }),
  photo(18, "1975-12-24", L, [RUTH, KARL, DANIEL], BY_DANIEL, {
    de: "Heiligabend. Das Licht im Fenster brannte bis spät, damit alle den Weg finden.",
    en: "Christmas Eve. The light in the window stayed on late, so everyone would find their way.",
    he: "ערב חג המולד. האור בחלון דלק עד מאוחר, כדי שכולם ימצאו את הדרך.",
  }),
  photo(55, "1976-07", L, [DANIEL], BY_DANIEL, {
    de: "Bruno, der Hund vom Nachbarn. Offiziell gehörte er nie zu uns.",
    en: "Bruno, the neighbours' dog. Officially he was never ours.",
    he: "ברונו, הכלב של השכנים. רשמית הוא אף פעם לא היה שלנו.",
  }),
  photo(19, "1977-08", WALD, [RUTH, KARL, DANIEL], BY_DANIEL, {
    de: "Wanderung zum Feldberg. Sie hatte für jeden ein Butterbrot dabei – und drei extra für Fremde.",
    en: "A hike up the Feldberg. She brought a sandwich for everyone – and three extra for strangers.",
    he: "טיול רגלי לפלדברג. היא הביאה כריך לכל אחד – ועוד שלושה לזרים.",
  }),
  photo(20, "1979", L, [RUTH], BY_LENA, {
    de: "Ihre Küche. Auf dem Tisch stand immer etwas: Kuchen, Suppe, oder beides.",
    en: "Her kitchen. There was always something on the table: cake, soup, or both.",
    he: "המטבח שלה. על השולחן תמיד היה משהו: עוגה, מרק, או שניהם.",
  }, { calm: "in" }),
  photo(21, "1981-05", L, [RUTH, ANNA], BY_LENA, {
    de: "Mit Anna im Café am Markt. Worüber sie gelacht haben, wollte keine von beiden je verraten.",
    en: "With Anna at the café by the market. Neither of them would ever say what they were laughing about.",
    he: "עם אנה בבית הקפה ליד השוק. אף אחת מהן לא הסכימה לגלות על מה הן צחקו.",
  }),
  photo(22, "1983-09-03", WALD, [RUTH, KARL], BY_DANIEL, {
    de: "Am Titisee, der letzte lange Urlaub mit Karl.",
    en: "At Lake Titisee, the last long holiday with Karl.",
    he: "באגם טיטיזה, החופשה הארוכה האחרונה עם קרל.",
  }),
  photo(23, "1984-06", L, [RUTH, DANIEL], BY_DANIEL, {
    de: "Abitur. Sie hat das Zeugnis gerahmt, bevor ich es überhaupt lesen konnte.",
    en: "School-leaving exams. She framed the certificate before I could even read it.",
    he: "בגרות. היא מסגרה את התעודה עוד לפני שהספקתי לקרוא אותה.",
  }),
  photo(24, "1986", L, [RUTH], BY_LENA, {
    de: "Familienfeier. Sie hat absichtlich falsch gesungen, und alle mussten mitsingen.",
    en: "A family party. She sang off-key on purpose, and everyone had to join in.",
    he: "מסיבה משפחתית. היא שרה בכוונה מזויף, וכולם היו צריכים לשיר איתה.",
  }, { calm: "personal" }),
  photo(25, "1987-12-24", L, [RUTH, KARL], BY_DANIEL, {
    de: "Weihnachten 1987, mit dem alten Liederbuch. Die Aufnahme von diesem Abend gibt es auch.",
    en: "Christmas 1987, with the old songbook. There is a recording of this evening too.",
    he: "חג המולד 1987, עם ספר השירים הישן. יש גם הקלטה מהערב הזה.",
  }),
  photo(26, "1989-11-10", BERLIN, [RUTH, DANIEL], BY_DANIEL, {
    de: "Berlin, am Tag nach dem Mauerfall. Sie hat die ganze Nacht nicht geschlafen und allen Fremden Kaffee angeboten.",
    en: "Berlin, the day after the Wall came down. She didn't sleep all night and offered coffee to every stranger.",
    he: "ברלין, יום אחרי נפילת החומה. היא לא ישנה כל הלילה והציעה קפה לכל זר.",
  }, { calm: "in" }),
  photo(27, "1991-06-22", L, [RUTH, DANIEL], BY_DANIEL, {
    de: "Meine Hochzeit. Sie hat die erste Rede gehalten, ungeplant und viel zu lang.",
    en: "My wedding. She gave the first speech, unplanned and far too long.",
    he: "החתונה שלי. היא נאמה ראשונה, בלי הכנה והרבה יותר מדי ארוך.",
  }),
  photo(28, "1992-08-20", L, [RUTH, LENA], BY_LENA, {
    de: "Mein erster Tag bei Oma. Sie hat mich angeschaut, als hätte sie auf mich gewartet.",
    en: "My first day with Grandma. She looked at me as if she had been waiting for me.",
    he: "היום הראשון שלי אצל סבתא. היא הסתכלה עליי כאילו חיכתה לי.",
  }),
  photo(29, "1994-06", L, [RUTH, LENA], BY_LENA, {
    de: "Ich helfe im Garten – vor allem beim Blumenpflücken.",
    en: "Helping in the garden – mostly with picking the flowers.",
    he: "עוזרת בגינה – בעיקר בקטיף פרחים.",
  }),
  photo(30, "1996-07", SYLT, [RUTH, LENA], BY_LENA, {
    de: "Die größte Sandburg der Insel, sagte sie. Die Flut war anderer Meinung.",
    en: "The biggest sandcastle on the island, she said. The tide disagreed.",
    he: "ארמון החול הגדול ביותר באי, היא אמרה. הגאות חשבה אחרת.",
  }, { calm: "in" }),
  photo(31, "1997-12-20", L, [RUTH, LENA], BY_LENA, {
    de: "Plätzchen ausstechen. Die Sterne waren meine, die schiefen auch.",
    en: "Cutting out biscuits. The stars were mine, the crooked ones too.",
    he: "חיתוך עוגיות. הכוכבים היו שלי, גם העקומים.",
  }),
  photo(32, "1999-08-02", SYLT, [RUTH, DANIEL, LENA], BY_LENA, {
    de: "Wieder auf Sylt, diesmal mit mir. Sie hat mir gezeigt, wo Opa ihr den Antrag gemacht hat.",
    en: "Back on Sylt, with me this time. She showed me where Grandpa proposed to her.",
    he: "שוב בזילט, הפעם איתי. היא הראתה לי איפה סבא הציע לה נישואים.",
  }),
  photo(33, "2001-04-12", L, [RUTH], BY_DANIEL, {
    de: "Ihr 63. Geburtstag. Wer ist der Mann rechts am Rand? Bis wir es wissen, bleibt das Foto in der Familie.",
    en: "Her 63rd birthday. Who is the man at the right edge? Until we know, the photo stays in the family.",
    he: "יום ההולדת ה־63 שלה. מי האיש בקצה הימני? עד שנדע, התמונה נשארת במשפחה.",
  }, { hidden: true }),
  photo(34, "2003-04", HAIFA, [RUTH, MIRIAM], BY_MIRIAM, {
    en: "Back in Haifa together after forty years. We talked until the sun came up, as if no time had passed.",
    de: "Nach vierzig Jahren wieder zusammen in Haifa. Wir haben geredet, bis die Sonne aufging, als wäre keine Zeit vergangen.",
    he: "שוב יחד בחיפה אחרי ארבעים שנה. דיברנו עד שהשמש עלתה, כאילו לא עבר זמן.",
  }, { calm: "in", text: "Back in Haifa together after forty years. We talked until the sun came up, as if no time had passed." }),
  photo(35, "2005-01", L, [RUTH, LENA], BY_LENA, {
    de: "Sie hat mir Stricken beigebracht. Mein erster Schal war zwei Meter lang und hatte drei Löcher.",
    en: "She taught me to knit. My first scarf was two metres long and had three holes.",
    he: "היא לימדה אותי לסרוג. הצעיף הראשון שלי היה באורך שני מטרים ועם שלושה חורים.",
  }),
  photo(36, "2008-01", WALD, [RUTH, DANIEL], BY_DANIEL, {
    de: "Schnee bis zu den Fenstern. Sie wollte trotzdem spazieren gehen – und ist natürlich gegangen.",
    en: "Snow up to the windows. She still wanted to go for a walk – and of course she went.",
    he: "שלג עד החלונות. היא בכל זאת רצתה לצאת לטיול – וכמובן שיצאה.",
  }),
  photo(37, "2008-04-12", L, [RUTH, DANIEL, LENA], BY_LENA, {
    de: "Ihr 70. Geburtstag im Garten. Sie wollte keine Geschenke, nur alle am Tisch.",
    en: "Her 70th birthday in the garden. She wanted no presents, only everyone at the table.",
    he: "יום ההולדת ה־70 שלה בגינה. היא לא רצתה מתנות, רק את כולם סביב השולחן.",
  }),
  photo(38, "2009-10", L, [RUTH, ANNA], BY_LENA, {
    de: "Mit Anna an der Trave. Siebzig Jahre Schwestern, und immer noch Geheimnisse.",
    en: "With Anna by the river Trave. Seventy years as sisters, and still secrets.",
    he: "עם אנה ליד נהר טראווה. שבעים שנה אחיות, ועדיין סודות.",
  }),
  photo(39, "2010-06", L, [RUTH, LENA], BY_LENA, {
    de: "Mein Abschluss. Oma hat lauter geklatscht als alle anderen zusammen.",
    en: "My graduation. Grandma clapped louder than everyone else together.",
    he: "הסיום שלי. סבתא מחאה כפיים חזק יותר מכל השאר ביחד.",
  }),
  photo(40, "2012-07-21", WALD, [RUTH, LENA], BY_LENA, {
    de: "Ihr Lieblingsplatz am See, mit Thermoskanne und zwei Bechern. Einer war immer für den, der gerade vorbeikam.",
    en: "Her favourite spot by the lake, with a flask and two mugs. One was always for whoever happened by.",
    he: "המקום האהוב עליה ליד האגם, עם תרמוס ושני ספלים. אחד תמיד היה למי שעבר שם.",
  }, { calm: "in" }),
  photo(41, "2013-05", L, [RUTH, LENA], BY_LENA, {
    de: "Ihr erstes Selfie. Danach wollte sie nur noch so fotografieren.",
    en: "Her first selfie. After that she only wanted to take pictures this way.",
    he: "הסלפי הראשון שלה. אחרי זה היא רצתה לצלם רק ככה.",
  }, { calm: "in", size: [1280, 960] }),
  photo(42, "2014-03-09", L, [RUTH], BY_LENA, {
    de: "Sonntagmorgen: Tee, Zeitung, und um zehn der Anruf bei mir.",
    en: "Sunday morning: tea, the paper, and at ten the call to me.",
    he: "בוקר יום ראשון: תה, עיתון, ובעשר השיחה אליי.",
  }),
  photo(43, "2015-08", SYLT, [RUTH], BY_DANIEL, {
    de: "Wieder im Strandkorb, mit Decke. Sie sagte, das Meer sei das Einzige, das sich nie ändert.",
    en: "In the beach chair again, with a blanket. She said the sea is the only thing that never changes.",
    he: "שוב בכיסא החוף, עם שמיכה. היא אמרה שהים הוא הדבר היחיד שלא משתנה אף פעם.",
  }),
  photo(44, "2016-12-23", L, [RUTH, DANIEL, LENA], BY_LENA, {
    de: "Plätzchen backen. Das Rezept stand nirgends – nur in ihrem Kopf, und jetzt in unserem.",
    en: "Baking biscuits. The recipe was written nowhere – only in her head, and now in ours.",
    he: "אפיית עוגיות. המתכון לא היה כתוב בשום מקום – רק בראש שלה, ועכשיו בשלנו.",
  }, { calm: "in" }),
  photo(45, "2017-06", L, [RUTH], BY_LENA, {
    de: "Ihre Rosen. Jede hatte einen Namen, und sie hat mit allen geredet.",
    en: "Her roses. Each one had a name, and she talked to all of them.",
    he: "הוורדים שלה. לכל אחד היה שם, והיא דיברה עם כולם.",
  }),
  photo(46, "2018-04-12", L, [RUTH, ANNA, DANIEL, LENA], BY_DANIEL, {
    de: "Ihr 80. Geburtstag. Die ganze Familie an einem Tisch, zum letzten Mal so vollständig.",
    en: "Her 80th birthday. The whole family at one table, the last time so complete.",
    he: "יום ההולדת ה־80 שלה. כל המשפחה סביב שולחן אחד, בפעם האחרונה כל כך שלמה.",
  }),
  photo(48, "2019-08-12", L, [RUTH, LENA], BY_LENA, {
    de: "Mein Geburtstag. Das Geschenk war ein Buch, mit einem Brief darin, den ich erst später lesen sollte.",
    en: "My birthday. The present was a book with a letter inside, which I was to read only later.",
    he: "יום ההולדת שלי. המתנה הייתה ספר, ובתוכו מכתב שהייתי אמורה לקרוא רק אחר כך.",
  }),
  photo(47, "2019-08-15", WALD, [RUTH, LENA], BY_LENA, {
    de: "Ein letzter Sommer auf dem Land. Sie hat jedem Traktor zugewinkt.",
    en: "One last summer in the countryside. She waved at every tractor.",
    he: "קיץ אחרון בכפר. היא נופפה לכל טרקטור.",
  }, { calm: "in" }),
  photo(49, "2020-04", L, [RUTH], BY_DANIEL, {
    de: "Frühjahr 2020. Wir standen im Garten, sie am Fenster – und sie hat trotzdem Kuchen herausgereicht.",
    en: "Spring 2020. We stood in the garden, she at the window – and she still handed out cake.",
    he: "אביב 2020. אנחנו עמדנו בגינה, היא בחלון – ובכל זאת הגישה עוגה החוצה.",
  }, { calm: "personal" }),
  photo(50, "2020-11", L, [RUTH], BY_LENA, {
    de: "Videoanruf. Sie hat jedes Mal gefragt, ob wir sie gut sehen – mit dem Gesicht ganz nah an der Kamera.",
    en: "A video call. Every time she asked if we could see her well – with her face right up to the camera.",
    he: "שיחת וידאו. בכל פעם היא שאלה אם רואים אותה טוב – עם הפנים צמודות למצלמה.",
  }),
  photo(51, "2021-04", L, [RUTH], BY_LENA, {
    de: "Ihr letzter Frühling auf der Gartenbank. Sie sagte: Jetzt muss ich nichts mehr tun, nur noch die Sonne spüren.",
    en: "Her last spring on the garden bench. She said: now I don't have to do anything, just feel the sun.",
    he: "האביב האחרון שלה על הספסל בגינה. היא אמרה: עכשיו אני לא צריכה לעשות כלום, רק להרגיש את השמש.",
  }, { calm: "in" }),
  photo(52, "2021-09", L, [RUTH], BY_LENA, {
    de: "Ihre Hände im alten Album. Sie wollte, dass ich die Namen hinten auf jedes Foto schreibe.",
    en: "Her hands in the old album. She wanted me to write the names on the back of every photo.",
    he: "הידיים שלה באלבום הישן. היא רצתה שאכתוב את השמות מאחורי כל תמונה.",
  }, { onlyFor: [BY_LENA] }),
  photo(53, null, L, [], BY_DANIEL, {
    de: "Die Hochzeit ihrer Eltern, ein Abzug aus der Schublade. Ein Datum steht nirgends.",
    en: "Her parents' wedding, a print from the drawer. There is no date anywhere.",
    he: "החתונה של ההורים שלה, הדפסה מהמגירה. אין תאריך בשום מקום.",
  }, { guess: 1934 }),
  photo(56, "1985-09", L, [RUTH, KARL], BY_DANIEL, {
    de: "Auf einer Familienhochzeit. Papa konnte eigentlich nicht tanzen – mit ihr hat er es trotzdem jedes Mal versucht.",
    en: "At a family wedding. Dad couldn't really dance, but with her he tried every single time.",
    he: "בחתונה משפחתית. אבא לא ממש ידע לרקוד, אבל איתה הוא ניסה בכל פעם מחדש.",
  }),
  photo(57, "1963", L, [RUTH], BY_DANIEL, {
    de: "An der Ausleihe der Stadtbibliothek. Sie kannte jedes Buch – und wusste genau, wer es zu spät zurückbrachte.",
    en: "At the lending desk of the town library. She knew every book, and exactly who brought it back late.",
    he: "בדלפק ההשאלה של הספרייה העירונית. היא הכירה כל ספר, וידעה בדיוק מי החזיר אותו באיחור.",
  }, { approx: true }),
  photo(58, "1993-07", TRAVE, [RUTH, LENA], BY_LENA, {
    de: "Mein erster Sommer an der Ostsee, auf Omas Arm. Sie hat mir jedes Schiff einzeln gezeigt.",
    en: "My first summer by the Baltic, on Grandma's arm. She showed me every single ship.",
    he: "הקיץ הראשון שלי ליד הים הבלטי, על הידיים של סבתא. היא הראתה לי כל אונייה בנפרד.",
  }, { calm: "in" }),
  photo(59, "2002-02", L, [RUTH], BY_LENA, {
    de: "Jeden Monat ein Brief nach Haifa, auf dünnem blauem Luftpostpapier. Miriam hat jeden einzelnen aufgehoben.",
    en: "A letter to Haifa every month, on thin blue airmail paper. Miriam kept every single one.",
    he: "מכתב לחיפה בכל חודש, על נייר דואר אוויר כחול ודק. מרים שמרה כל אחד מהם.",
  }),
  photo(60, "2011-05", L, [RUTH, LENA], BY_LENA, {
    de: "Mit 73 noch einmal aufs Rad, an der Trave entlang. Sie war schneller als ich – und hat mich das nie vergessen lassen.",
    en: "Back on a bike at 73, along the Trave. She was faster than me, and never let me forget it.",
    he: "בגיל 73 שוב על אופניים, לאורך הטראווה. היא הייתה מהירה ממני, ולא נתנה לי לשכוח את זה אף פעם.",
  }, { calm: "in" }),

  // Words only.
  {
    id: "demom0000003", kind: "story", title: "Wie sie Karl kennenlernte", date: "1959", place: L, people: [RUTH, KARL], by: BY_DANIEL,
    text: "Im Winter 1959 rutschte sie auf dem Eis vor der Stadtbibliothek aus. Ein junger Mann half ihr auf und trug ihre Bücher bis nach Hause.\n\nAm nächsten Tag stand er wieder vor der Bibliothek – ohne Grund, sagte er. Ein Jahr später waren sie verheiratet.",
    tr: {
      title: { en: "How she met Karl", he: "איך היא הכירה את קרל" },
      text: {
        en: "In the winter of 1959 she slipped on the ice outside the town library. A young man helped her up and carried her books all the way home.\n\nThe next day he was standing outside the library again – for no reason, he said. A year later they were married.",
        he: "בחורף 1959 היא החליקה על הקרח מול ספריית העיר. בחור צעיר עזר לה לקום ונשא את הספרים שלה עד הבית.\n\nלמחרת הוא שוב עמד מול הספרייה – בלי סיבה, כך אמר. שנה אחר כך הם התחתנו.",
      },
    },
  },
  {
    id: "demom0000018", kind: "story", title: "Ihr Apfelkuchen", date: null, place: null, people: [RUTH], by: BY_LENA,
    text: "Mehl „nach Gefühl“, Butter „ordentlich“, Äpfel „so viele, wie da sind“. Wir haben es oft versucht. Er schmeckt nie ganz wie ihrer – aber fast.",
    tr: {
      title: { en: "Her apple cake", he: "עוגת התפוחים שלה" },
      text: {
        en: "Flour “by feel”, butter “a good amount”, apples “as many as there are”. We've tried many times. It never tastes quite like hers – but almost.",
        he: "קמח „לפי התחושה”, חמאה „כמו שצריך”, תפוחים „כמה שיש”. ניסינו הרבה פעמים. היא אף פעם לא יוצאת בדיוק כמו שלה – אבל כמעט.",
      },
    },
  },

  // Recordings: soft tones stand in for voices (demo/make_audio.py), the demo never makes up a voice.
  {
    id: "demom0000019", kind: "audio", audio: "lied", own: true, title: "Ein Lied, schlecht gesungen – mit Absicht", date: "1987-12-24", place: L, people: [RUTH], by: BY_DANIEL,
    text: "Weihnachten 1987, von der alten Kassette. Sie wusste genau, dass sie falsch singt, und hat extra laut gesungen.",
    transcript: "(Sie singt, laut und mit Absicht falsch. Alle lachen. Dann sagt sie:) So, und jetzt alle zusammen!",
    tr: {
      title: { en: "A song, badly sung – on purpose", he: "שיר, מזויף – בכוונה" },
      text: { en: "Christmas 1987, from the old cassette. She knew perfectly well she sang off-key, and sang extra loud.", he: "חג המולד 1987, מהקלטת הישנה. היא ידעה היטב שהיא שרה מזויף, ושרה חזק במיוחד." },
      transcript: { en: "(She sings, loudly and off-key on purpose. Everyone laughs. Then she says:) Right, and now all together!", he: "(היא שרה, בקול רם ומזויף בכוונה. כולם צוחקים. ואז היא אומרת:) נו, ועכשיו כולם ביחד!" },
    },
  },
  {
    id: "demom0000020", kind: "audio", audio: "geburtstag", own: true, title: "Geburtstagsgruß für Lena", date: "2019-08-12", place: null, people: [RUTH, LENA], by: BY_LENA,
    text: "Eine Sprachnachricht zu meinem Geburtstag. Ich höre sie jedes Jahr am 12. August.",
    transcript: "Alles Gute, meine Lena! Ich bin so stolz auf dich. Komm bald, der Kuchen wartet.",
    tr: {
      title: { en: "Birthday wishes for Lena", he: "ברכת יום הולדת ללנה" },
      text: { en: "A voice message for my birthday. I listen to it every year on 12 August.", he: "הודעה קולית ליום ההולדת שלי. אני שומעת אותה כל שנה ב־12 באוגוסט." },
      transcript: { en: "Happy birthday, my Lena! I'm so proud of you. Come soon, the cake is waiting.", he: "מזל טוב, לנה שלי! אני כל כך גאה בך. בואי בקרוב, העוגה מחכה." },
    },
  },
  {
    id: "demom0000021", kind: "audio", audio: "mailbox", own: true, title: "Auf der Mailbox, Sonntag um zehn", date: "2014-03-09", place: null, people: [RUTH], by: BY_LENA,
    text: "„Ruf zurück, wenn du Zeit hast. Kein Stress.“ Jeden Sonntag.",
    transcript: "Hallo, ich bin's. Ruf zurück, wenn du Zeit hast. Kein Stress.",
    tr: {
      title: { en: "On the voicemail, Sunday at ten", he: "בתא הקולי, יום ראשון בעשר" },
      text: { en: "“Call back when you have time. No stress.” Every Sunday.", he: "„תחזרי אליי כשיש לך זמן. בלי לחץ.” כל יום ראשון." },
      transcript: { en: "Hello, it's me. Call back when you have time. No stress.", he: "הלו, זאת אני. תחזרי אליי כשיש לך זמן. בלי לחץ." },
    },
  },
  {
    id: "demom0000022", kind: "audio", audio: "apfelkuchen", own: false, title: "Daniel erzählt von ihrem Apfelkuchen", date: "2022-05-11", place: L, people: [DANIEL], by: BY_DANIEL,
    text: "Aufgenommen am Küchentisch, ein halbes Jahr danach.",
    transcript: "Sie hat nie gewogen. Sie hat die Hand in die Mehldose gesteckt und gesagt: so viel.",
    tr: {
      title: { en: "Daniel talks about her apple cake", he: "דניאל מספר על עוגת התפוחים שלה" },
      text: { en: "Recorded at the kitchen table, half a year after.", he: "הוקלט ליד שולחן המטבח, חצי שנה אחרי." },
      transcript: { en: "She never weighed anything. She put her hand into the flour tin and said: this much.", he: "היא אף פעם לא שקלה. היא הכניסה את היד לקופסת הקמח ואמרה: כמה שצריך." },
    },
  },

  // Conversations from chats (lib/thread.ts): a photo in them that is a memory here points at it.
  {
    id: "demochat0001", kind: "chat", chatApp: "whatsapp", chatName: "Familie", title: "Plätzchen backen", date: "2016-12-22", place: L, people: [RUTH, LENA, DANIEL], by: BY_LENA, text: "", calm: "in",
    thread: [
      { at: "2016-12-22T17:02:00", from: "Ruth", own: true, text: "Kommt ihr morgen backen? Ich habe Butter für ein ganzes Regiment gekauft." },
      { at: "2016-12-22T17:05:00", from: "Lena", own: false, text: "Ja! Um drei. Papa bringt die Ausstecher mit." },
      { at: "2016-12-22T17:06:00", from: "Ruth", own: true, text: "Sag ihm, er soll die Sterne nicht wieder vergessen 😄" },
      { at: "2016-12-23T18:40:00", from: "Lena", own: false, photo: { full: "m/demop0000044/full.jpg", thumb: "m/demop0000044/thumb.jpg", width: 1280, height: 853, memoryId: "demop0000044" } },
      { at: "2016-12-23T18:41:00", from: "Ruth", own: true, text: "Die schönsten Sterne seit Jahren." },
    ],
    tr: {
      title: { en: "Baking biscuits", he: "אופים עוגיות" },
      messages: [
        { en: "Are you coming to bake tomorrow? I bought butter for a whole regiment.", he: "אתם באים מחר לאפות? קניתי חמאה לגדוד שלם." },
        { en: "Yes! At three. Dad is bringing the cutters.", he: "כן! בשלוש. אבא מביא את החותכנים." },
        { en: "Tell him not to forget the stars again 😄", he: "תגידי לו שלא ישכח שוב את הכוכבים 😄" },
        {},
        { en: "The most beautiful stars in years.", he: "הכוכבים הכי יפים מזה שנים." },
      ],
    },
  },
  {
    id: "demochat0002", kind: "chat", chatApp: "telegram", chatName: "Miriam", title: "Zurück aus Haifa", date: "2003-04-27", place: null, people: [RUTH, MIRIAM], by: BY_MIRIAM, text: "",
    thread: [
      { at: "2003-04-27T21:10:00", from: "Ruth", own: true, text: "Bin gut zu Hause angekommen. Ich vermisse schon dein Meer." },
      { at: "2003-04-27T21:14:00", from: "Miriam", own: false, text: "גם הים מתגעגע אלייך. הנה, שלא תשכחי:" },
      { at: "2003-04-27T21:14:00", from: "Miriam", own: false, photo: { full: "m/demop0000034/full.jpg", thumb: "m/demop0000034/thumb.jpg", width: 1280, height: 853, memoryId: "demop0000034" } },
      { at: "2003-04-27T21:20:00", from: "Ruth", own: true, text: "Vierzig Jahre, und du lachst immer noch genauso." },
      { at: "2003-04-27T21:22:00", from: "Miriam", own: false, text: "בפעם הבאה – לא עוד ארבעים שנה. מבטיחה?" },
      { at: "2003-04-27T21:23:00", from: "Ruth", own: true, text: "Versprochen." },
    ],
    tr: {
      title: { en: "Back from Haifa", he: "חזרה מחיפה" },
      messages: [
        { en: "Got home safely. I already miss your sea.", he: "הגעתי הביתה בשלום. אני כבר מתגעגעת לים שלך." },
        { de: "Das Meer vermisst dich auch. Hier, damit du es nicht vergisst:", en: "The sea misses you too. Here, so you won't forget:" },
        {},
        { en: "Forty years, and you still laugh exactly the same.", he: "ארבעים שנה, ואת עדיין צוחקת בדיוק אותו דבר." },
        { de: "Nächstes Mal – nicht noch einmal vierzig Jahre. Versprochen?", en: "Next time – not another forty years. Promise?" },
        { en: "Promised.", he: "מבטיחה." },
      ],
    },
  },
];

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
    /** The quiet selection is on, and finding faces too, the site naming by itself the faces it is sure of (lib/calm.ts, lib/faces.ts). */
    calmOn: true,
    facesOn: true,
    facesAuto: true,
  },
  /**
   * Who wrote: the demo's owner and three family members. In the public demo the door lets a
   * visitor be the owner (an admin), Daniel (let see everything) or Miriam (the selection only).
   */
  members: [
    { id: "demoowner001", name: "Demo", names: { de: "Demo", en: "Demo", he: "דמו" }, role: "owner" as const },
    { id: "demolena0001", name: "Lena", names: { de: "Lena", en: "Lena", he: "לנה" }, role: "member" as const, fullView: true },
    { id: "demodaniel01", name: "Daniel", names: { de: "Daniel", en: "Daniel", he: "דניאל" }, role: "member" as const, fullView: true },
    { id: "demomiriam01", name: "Miriam", names: { de: "Miriam", en: "Miriam", he: "מרים" }, role: "member" as const },
  ],
  people: [
    { id: RUTH, name: "Ruth", relation: "", names: { de: "Ruth", en: "Ruth", he: "רות" } },
    { id: KARL, name: "Karl", relation: "Ehemann", names: { de: "Karl", en: "Karl", he: "קרל" }, tr: { en: "Husband", he: "בעל" } },
    { id: ANNA, name: "Anna", relation: "Schwester", names: { de: "Anna", en: "Anna", he: "אנה" }, tr: { en: "Sister", he: "אחות" } },
    { id: DANIEL, name: "Daniel", relation: "Sohn", names: { de: "Daniel", en: "Daniel", he: "דניאל" }, tr: { en: "Son", he: "בן" } },
    { id: LENA, name: "Lena", relation: "Enkelin", names: { de: "Lena", en: "Lena", he: "לנה" }, tr: { en: "Granddaughter", he: "נכדה" } },
    { id: MIRIAM, name: "Miriam", relation: "Freundin aus Haifa", names: { de: "Miriam", en: "Miriam", he: "מרים" }, tr: { en: "Friend from Haifa", he: "חברה מחיפה" } },
  ],
  places: [
    { id: L, name: "Lübeck", names: { de: "Lübeck", en: "Lübeck", he: "ליבק" } },
    { id: SYLT, name: "Sylt", names: { de: "Sylt", en: "Sylt", he: "זילט" } },
    { id: HAIFA, name: "Haifa", names: { de: "Haifa", en: "Haifa", he: "חיפה" } },
    { id: BERLIN, name: "Berlin", names: { de: "Berlin", en: "Berlin", he: "ברלין" } },
    { id: WALD, name: "Schwarzwald", names: { de: "Schwarzwald", en: "Black Forest", he: "היער השחור" } },
    { id: TRAVE, name: "Travemünde", names: { de: "Travemünde", en: "Travemünde", he: "טראוומינדה" } },
  ],
  memories,
  /**
   * When things were added, in days before each reset (lib/demo-seed.ts), so the place looks lived in
   * and not written today: the memories in the order above, a few on an evening, from 120 days ago to
   * 9 days ago; each comment, heart, note and suggestion its own `ago`. Only three are from this week
   * (a comment, a note, a suggestion), so the admin's bell starts small (lib/activity.ts).
   */
  added: { from: 120, to: 9, together: 4 },
  comments: [
    { memory: "demop0000010", by: BY_LENA, ago: 96, text: "Ich habe dieses Foto noch nie gesehen. Sie sieht so glücklich aus.", tr: { en: "I had never seen this photo. She looks so happy.", he: "אף פעם לא ראיתי את התמונה הזאת. היא נראית כל כך מאושרת." } },
    { memory: "demop0000026", by: BY_LENA, ago: 71, text: "Sie hat mir davon so oft erzählt.", tr: { en: "She told me about it so many times.", he: "היא סיפרה לי על זה כל כך הרבה פעמים." } },
    { memory: "demop0000012", by: BY_DANIEL, ago: 58, text: "Diese Reise hat sie ihr Leben lang begleitet.", tr: { en: "That trip stayed with her all her life.", he: "הטיול הזה ליווה אותה כל החיים." } },
    { memory: "demop0000044", by: BY_MIRIAM, ago: 33, text: "את העוגיות האלה היא שלחה לי כל שנה בדואר. הן תמיד הגיעו שבורות וטעימות.", tr: { de: "Diese Plätzchen hat sie mir jedes Jahr mit der Post geschickt. Sie kamen immer zerbrochen an – und köstlich.", en: "She sent me these biscuits by post every year. They always arrived broken, and delicious." } },
    { memory: "demop0000051", by: BY_DANIEL, ago: 1, text: "Mein Lieblingsfoto von ihr.", tr: { en: "My favourite photo of her.", he: "התמונה האהובה עליי שלה." } },
  ],
  hearts: [
    { memory: "demop0000010", by: BY_LENA, ago: 96 },
    { memory: "demop0000010", by: BY_MIRIAM, ago: 90 },
    { memory: "demop0000044", by: BY_DANIEL, ago: 31 },
    { memory: "demop0000051", by: BY_LENA, ago: 24 },
    { memory: "demop0000051", by: BY_MIRIAM, ago: 19 },
    { memory: "demop0000034", by: BY_LENA, ago: 47 },
  ],
  notes: [
    { by: BY_LENA, ago: 84, text: "Ich vermisse deine Stimme am Telefon, jeden Sonntag um zehn.", tr: { en: "I miss your voice on the phone, every Sunday at ten.", he: "אני מתגעגעת לקול שלך בטלפון, כל יום ראשון בעשר." } },
    { by: BY_MIRIAM, ago: 52, text: "חברה שלי, אני עדיין שומרת את כל המכתבים שלך. הם בקופסה ליד המיטה.", tr: { de: "Meine Freundin, ich bewahre noch alle deine Briefe auf. Sie liegen in einer Schachtel neben dem Bett.", en: "My friend, I still keep all your letters. They're in a box by the bed." } },
    { by: BY_DANIEL, ago: 17, text: "Danke, dass du mir beigebracht hast, ohne Rezept zu backen. Es klappt immer noch nicht.", tr: { en: "Thank you for teaching me to bake without a recipe. It still doesn't work.", he: "תודה שלימדת אותי לאפות בלי מתכון. זה עדיין לא מצליח." } },
    { by: BY_LENA, ago: 2, text: "Heute habe ich jemandem einen Becher Kaffee mitgebracht, einfach so. Das hätte dir gefallen.", tr: { en: "Today I brought someone a cup of coffee, just like that. You would have liked that.", he: "היום הבאתי למישהו כוס קפה, סתם ככה. זה היה מוצא חן בעינייך." } },
  ],
  /**
   * Someone a member suggested to invite, waiting for an admin (app/suggest, Manage → Requests).
   * The address is a made-up one; the public demo never sends email.
   */
  suggestions: [
    {
      id: "demosugg0001",
      name: "Sophie",
      email: "sophie@example.com",
      relation: "Lenas Freundin aus dem Chor",
      message: "Sie hat Ruth oft besucht und hat noch Fotos vom 80. Geburtstag.",
      by: BY_LENA,
      lang: "de",
      ago: 4,
    },
  ],
  /** Days the family named (lib/events.ts). */
  events: [
    { day: "1960-06-18", title: "Hochzeit von Ruth und Karl", names: { de: "Hochzeit von Ruth und Karl", en: "Ruth and Karl's wedding", he: "החתונה של רות וקרל" } },
    { day: "2008-04-12", title: "Ruths 70. Geburtstag", names: { de: "Ruths 70. Geburtstag", en: "Ruth's 70th birthday", he: "יום ההולדת ה־70 של רות" } },
    { day: "2018-04-12", title: "Ruths 80. Geburtstag", names: { de: "Ruths 80. Geburtstag", en: "Ruth's 80th birthday", he: "יום ההולדת ה־80 של רות" } },
  ],
  slideshow: {
    id: "demoshow0001",
    title: "Ruth – ein Leben",
    /** Shown to everyone (lib/slideshows.ts), so each door of the demo finds it on Slideshows. */
    visibility: "all" as const,
    memories: ["demop0000001", "demop0000004", "demop0000009", "demop0000011", "demop0000012", "demop0000016", "demop0000020", "demop0000026", "demop0000030", "demop0000034", "demop0000041", "demop0000044", "demop0000047", "demop0000051"],
  },
  /** The photo at the top of the home page, and the person remembered's own card on People. */
  cover: "demop0000051",
  subject: RUTH,
  /** The photo chosen for invitations (demo/photos/ruth-invite.jpg): the one shown before coming in, at the door. */
  invite: "ruth-invite",
};
