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

/** The rows of the tree, top to bottom, and the groups at its side. */
export const TREE_ROWS: { places: Place[]; generation: number }[] = [
  { places: ["grandparents"], generation: 2 },
  { places: ["parents", "auntsUncles"], generation: 1 },
  { places: ["siblings", "cousins", "partners", "exPartners"], generation: 0 },
  { places: ["children", "niecesNephews"], generation: -1 },
  { places: ["grandchildren"], generation: -2 },
];
export const SIDE_GROUPS: Place[] = ["friends", "work", "around", "moreFamily", "other"];
