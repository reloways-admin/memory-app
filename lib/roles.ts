/**
 * Where someone stands around the person remembered, read from the words of their relation
 * ("Mutter", "אחות", "best friend"), for the family tree on the People page
 * (components/PeopleTree.tsx). No one enters anything more: the roles offered by the picker
 * (lib/i18n/messages.ts, card.groups) are known in all three languages.
 *
 * Only a role someone chose is placed: nothing is guessed from other words, which stay among
 * "more people". And the tree shows only what is there: no empty place ("no children yet") is
 * ever drawn.
 */
export type Place =
  | "grandparents"
  | "parents"
  | "auntsUncles"
  | "siblings"
  | "cousins"
  | "partners"
  | "exPartners"
  | "children"
  | "niecesNephews"
  | "grandchildren"
  | "moreFamily"
  | "friends"
  | "work"
  | "around"
  | "other";

const ROLES: Record<Exclude<Place, "other">, string[]> = {
  grandparents: ["grandmother", "grandfather", "grandma", "grandpa", "oma", "opa", "großmutter", "großvater", "grossmutter", "grossvater", "סבתא", "סבא"],
  parents: ["mother", "father", "mum", "mom", "dad", "stepmother", "stepfather", "mutter", "vater", "mama", "papa", "stiefmutter", "stiefvater", "אמא", "אבא", "אם", "אב", "אמא חורגת", "אבא חורג"],
  auntsUncles: ["aunt", "uncle", "tante", "onkel", "דודה", "דוד"],
  siblings: ["sister", "brother", "half-sister", "half-brother", "schwester", "bruder", "halbschwester", "halbbruder", "אחות", "אח", "אחות למחצה", "אח למחצה"],
  cousins: ["cousin", "cousine", "בת דודה", "בן דוד"],
  partners: [
    "wife", "husband", "partner", "girlfriend", "boyfriend", "fiancée", "fiancee", "fiancé", "fiance", "spouse",
    "ehefrau", "ehemann", "partnerin", "freundin", "freund", "verlobte", "verlobter", "lebenspartner", "lebenspartnerin", "ehepartner", "ehepartnerin",
    "בת זוג", "בן זוג", "רעיה", "בעל", "ארוסה", "ארוס",
  ],
  exPartners: ["ex-partner", "ex-girlfriend", "ex-boyfriend", "ex-partnerin", "ex-freundin", "ex-freund", "ex-frau", "ex-mann", "בת זוג לשעבר", "בן זוג לשעבר"],
  children: ["daughter", "son", "tochter", "sohn", "בת", "בן"],
  niecesNephews: ["niece", "nephew", "nichte", "neffe", "אחיינית", "אחיין"],
  grandchildren: ["granddaughter", "grandson", "enkelin", "enkel", "נכדה", "נכד"],
  moreFamily: [
    "godmother", "godfather", "godchild", "mother-in-law", "father-in-law", "sister-in-law", "brother-in-law",
    "patentante", "patenonkel", "patenkind", "schwiegermutter", "schwiegervater", "schwägerin", "schwager",
    "סנדקית", "סנדק", "חמות", "חם", "גיסה", "גיס",
  ],
  friends: [
    "best friend", "close friend", "childhood friend", "school friend", "friend from university", "flatmate", "friend from sports", "friend from travels",
    "beste freundin", "bester freund", "gute freundin", "guter freund", "kindheitsfreund/in", "schulfreund/in", "studienfreund/in", "mitbewohner/in", "sportfreund/in",
    "החברה הכי טובה", "החבר הכי טוב", "חברה קרובה", "חבר קרוב", "חברת ילדות", "חבר ילדות", "מבית הספר", "מהלימודים", "מהצבא", "שותף/ה לדירה", "מהספורט", "מהטיולים",
  ],
  work: [
    "colleague", "boss", "employee", "business partner", "teacher", "student", "classmate", "client",
    "kollegin", "kollege", "chef/in", "mitarbeiter/in", "geschäftspartner/in", "lehrer/in", "schüler/in", "klassenkamerad/in", "kunde/kundin",
    "עבדנו יחד", "מנהל/ת", "עובד/ת", "שותף/ה לעסק", "מורה", "תלמיד/ה", "למדנו יחד", "לקוח/ה",
  ],
  around: ["neighbour", "neighbor", "from the community", "from the club", "carer", "doctor", "nachbarin", "nachbar", "aus der gemeinde", "aus dem verein", "pfleger/in", "arzt/ärztin", "שכנה", "שכן", "מהקהילה", "מהמועדון", "מטפל/ת", "רופא/ה"],
};

const EXACT = new Map<string, Place>();
for (const [place, words] of Object.entries(ROLES) as [Place, string[]][]) for (const word of words) EXACT.set(word, place);

function clean(text: string): string {
  return text.toLocaleLowerCase().replace(/[׳’']/g, "'").replace(/\s+/g, " ").trim();
}

/** The place for a relation's words: a role from the picker (in any language), else "other". */
export function placeOf(relation: string | null | undefined): Place {
  const text = clean(relation ?? "");
  if (!text) return "other";
  const exact = EXACT.get(text);
  if (exact) return exact;
  // Several roles ("Schwester, Freundin"): the first one that is known.
  for (const part of text.split(/[,;/·]| und | and | ו(?=[֐-׿])/)) {
    const found = EXACT.get(part.trim());
    if (found) return found;
  }
  return "other";
}

type Word = string | { f: string; m: string };
type RoleWords = Record<"en" | "de", Word> & { he: Word | null };

/**
 * Every role the picker offers, as each language writes it (f / m where a language tells a woman
 * from a man), so a chosen role reads right in every language without a translation: a German
 * "Partner" is "בן זוג" in Hebrew and "Partner" in English. Words someone wrote themselves are not
 * here and are translated as before (lib/translate.ts).
 */
const ROLE_WORDS: RoleWords[] = [
  { en: { f: "Mother", m: "Father" }, de: { f: "Mutter", m: "Vater" }, he: { f: "אמא", m: "אבא" } },
  { en: { f: "Sister", m: "Brother" }, de: { f: "Schwester", m: "Bruder" }, he: { f: "אחות", m: "אח" } },
  { en: { f: "Daughter", m: "Son" }, de: { f: "Tochter", m: "Sohn" }, he: { f: "בת", m: "בן" } },
  { en: { f: "Grandmother", m: "Grandfather" }, de: { f: "Oma", m: "Opa" }, he: { f: "סבתא", m: "סבא" } },
  { en: { f: "Granddaughter", m: "Grandson" }, de: { f: "Enkelin", m: "Enkel" }, he: { f: "נכדה", m: "נכד" } },
  { en: { f: "Aunt", m: "Uncle" }, de: { f: "Tante", m: "Onkel" }, he: { f: "דודה", m: "דוד" } },
  { en: "Cousin", de: { f: "Cousine", m: "Cousin" }, he: { f: "בת דודה", m: "בן דוד" } },
  { en: { f: "Niece", m: "Nephew" }, de: { f: "Nichte", m: "Neffe" }, he: { f: "אחיינית", m: "אחיין" } },
  { en: { f: "Stepmother", m: "Stepfather" }, de: { f: "Stiefmutter", m: "Stiefvater" }, he: { f: "אמא חורגת", m: "אבא חורג" } },
  { en: { f: "Half-sister", m: "Half-brother" }, de: { f: "Halbschwester", m: "Halbbruder" }, he: { f: "אחות למחצה", m: "אח למחצה" } },
  { en: { f: "Godmother", m: "Godfather" }, de: { f: "Patentante", m: "Patenonkel" }, he: { f: "סנדקית", m: "סנדק" } },
  { en: "Godchild", de: "Patenkind", he: null },
  { en: { f: "Mother-in-law", m: "Father-in-law" }, de: { f: "Schwiegermutter", m: "Schwiegervater" }, he: { f: "חמות", m: "חם" } },
  { en: { f: "Sister-in-law", m: "Brother-in-law" }, de: { f: "Schwägerin", m: "Schwager" }, he: { f: "גיסה", m: "גיס" } },
  { en: { f: "Wife", m: "Husband" }, de: { f: "Ehefrau", m: "Ehemann" }, he: { f: "רעיה", m: "בעל" } },
  { en: "Partner", de: { f: "Partnerin", m: "Partner" }, he: { f: "בת זוג", m: "בן זוג" } },
  { en: { f: "Girlfriend", m: "Boyfriend" }, de: { f: "Freundin", m: "Freund" }, he: { f: "בת זוג", m: "בן זוג" } },
  { en: { f: "Fiancée", m: "Fiancé" }, de: { f: "Verlobte", m: "Verlobter" }, he: { f: "ארוסה", m: "ארוס" } },
  { en: "Ex-partner", de: { f: "Ex-Partnerin", m: "Ex-Partner" }, he: { f: "בת זוג לשעבר", m: "בן זוג לשעבר" } },
  { en: { f: "Ex-girlfriend", m: "Ex-boyfriend" }, de: { f: "Ex-Freundin", m: "Ex-Freund" }, he: { f: "בת זוג לשעבר", m: "בן זוג לשעבר" } },
  { en: "Best friend", de: { f: "Beste Freundin", m: "Bester Freund" }, he: { f: "החברה הכי טובה", m: "החבר הכי טוב" } },
  { en: "Close friend", de: { f: "Gute Freundin", m: "Guter Freund" }, he: { f: "חברה קרובה", m: "חבר קרוב" } },
  { en: "Childhood friend", de: "Kindheitsfreund/in", he: { f: "חברת ילדות", m: "חבר ילדות" } },
  { en: "School friend", de: "Schulfreund/in", he: "מבית הספר" },
  { en: "Friend from university", de: "Studienfreund/in", he: "מהלימודים" },
  { en: "From the army", de: "Aus der Armee", he: "מהצבא" },
  { en: "Flatmate", de: "Mitbewohner/in", he: "שותף/ה לדירה" },
  { en: "Friend from sports", de: "Sportfreund/in", he: "מהספורט" },
  { en: "Friend from travels", de: "Reisefreund/in", he: "מהטיולים" },
  { en: "Colleague", de: { f: "Kollegin", m: "Kollege" }, he: "עבדנו יחד" },
  { en: "Boss", de: "Chef/in", he: "מנהל/ת" },
  { en: "Employee", de: "Mitarbeiter/in", he: "עובד/ת" },
  { en: "Business partner", de: "Geschäftspartner/in", he: "שותף/ה לעסק" },
  { en: "Teacher", de: "Lehrer/in", he: "מורה" },
  { en: "Student", de: "Schüler/in", he: "תלמיד/ה" },
  { en: "Classmate", de: "Klassenkamerad/in", he: "למדנו יחד" },
  { en: "Client", de: "Kunde/Kundin", he: "לקוח/ה" },
  { en: "Neighbour", de: { f: "Nachbarin", m: "Nachbar" }, he: { f: "שכנה", m: "שכן" } },
  { en: "From the community", de: "Aus der Gemeinde", he: "מהקהילה" },
  { en: "From the club", de: "Aus dem Verein", he: "מהמועדון" },
  { en: "Carer", de: "Pfleger/in", he: "מטפל/ת" },
  { en: "Doctor", de: "Arzt/Ärztin", he: "רופא/ה" },
];

type Match = { role: RoleWords; lang: "en" | "de" | "he"; gender: "f" | "m" | null };
const MATCHES = new Map<string, Match[]>();
for (const role of ROLE_WORDS) {
  for (const lang of ["en", "de", "he"] as const) {
    const word = role[lang];
    const add = (text: string, gender: Match["gender"]) => {
      const key = clean(text);
      MATCHES.set(key, [...(MATCHES.get(key) ?? []), { role, lang, gender }]);
    };
    if (typeof word === "string") add(word, null);
    else if (word) {
      add(word.f, "f");
      add(word.m, "m");
    }
  }
}

/**
 * A chosen role in another language (or the same one): null for words someone wrote themselves.
 * The same words can be two roles (בת זוג: a partner or a girlfriend), and then the first one counts;
 * or one role read two ways ("Partner": anyone in English, a man in German), and then it is read in
 * `hint`, the place's main language, else in the language that tells a woman from a man.
 */
export function roleIn(relation: string | null | undefined, lang: "en" | "de" | "he", hint?: string): string | null {
  const found = MATCHES.get(clean(relation ?? ""));
  if (!found) return null;
  const same = found.filter((match) => match.role === found[0].role);
  const match = same.find((one) => one.lang === hint) ?? same.find((one) => one.gender) ?? same[0];
  const word = match.role[lang];
  if (!word) return null;
  if (typeof word === "string") return word;
  return match.gender ? word[match.gender] : `${word.f} / ${word.m}`;
}

/** The rows of the tree, top to bottom, and the groups at its side. */
export const TREE_ROWS: { places: Place[]; generation: number }[] = [
  { places: ["grandparents"], generation: 2 },
  { places: ["parents", "auntsUncles"], generation: 1 },
  { places: ["siblings", "cousins", "partners", "exPartners"], generation: 0 },
  { places: ["children", "niecesNephews"], generation: -1 },
  { places: ["grandchildren"], generation: -2 },
];
export const SIDE_GROUPS: Place[] = ["friends", "work", "around", "moreFamily", "other"];
