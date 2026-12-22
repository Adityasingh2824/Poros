import { destinations } from "./travel.ts";
import { placeId } from "./places.ts";

// Short local stories. The scripts are original. Each has a published page for
// background, and none has had an editor's final check.
// Narration may only play once its voice rights are cleared. The recordings in
// tests/narration use a desktop system voice with no distribution clearance, so
// they play in test mode only. Set rights to "cleared" with evidence, per file.
export type Story = {
  title: string;
  text: string;
  source: { label: string; url: string };
  reviewedBy: string | null;
  narration: { src: string; rights: "demo" | "cleared" } | null;
};
const sources: Record<string, [string, string]> = {
  japan: ["GO TOKYO", "https://www.gotokyo.org/en/spot/73"],
  italy: ["Colosseum Archaeological Park", "https://colosseo.it/en/marvels/the-cavea-of-the-colosseum-and-the-belvedere-terrace/"],
  indonesia: ["Wikipedia, Ubud Palace", "https://en.wikipedia.org/wiki/Ubud_Palace"],
  france: ["Eiffel Tower", "https://www.toureiffel.paris/en/news/130-years/1889-2019-130-years-amazement"],
  switzerland: ["Lucerne Tourism", "https://www.luzern.com/en/highlights/lake-lucerne/chapel-bridge/"],
  thailand: ["Atlas Obscura", "https://www.atlasobscura.com/places/wat-arun"],
  australia: ["Sydney Opera House", "https://www.sydneyoperahouse.com/our-story/the-spherical-solution"],
  singapore: ["Gardens by the Bay", "https://www.gardensbythebay.com.sg/en/attractions/ocbc-skyway.html"],
  uae: ["Visit Dubai", "https://www.visitdubai.com/en/places-to-visit/abra-creek-crossing"],
  greece: ["UNESCO World Heritage Centre", "https://whc.unesco.org/en/list/404/"],
};
export const stories: Record<string, Story> = Object.fromEntries(
  destinations.map((d) => [
    placeId(d.id, d.sights[0]),
    {
      title: d.sights[0],
      text: d.story,
      source: { label: sources[d.id][0], url: sources[d.id][1] },
      reviewedBy: null,
      narration: { src: "/audio/" + d.id + ".mp3", rights: "demo" },
    },
  ]),
);
export const canPlay = (s: Story | undefined, sandbox: boolean) =>
  !!s?.narration && (s.narration.rights === "cleared" || sandbox);

// A small phrasebook for moments on the plan. Not yet checked by fluent speakers.
export const phraseKeys = ["thanks", "food", "address", "steps"] as const;
export type PhraseKey = (typeof phraseKeys)[number];
export const english: Record<PhraseKey, string> = {
  thanks: "Thank you",
  food: "I don’t eat meat or fish.",
  address: "Please take me to this address.",
  steps: "Is there an entrance without steps?",
};
type Phrase = [string, string?];
type Language = { lang: string; name: string; phrases: Record<PhraseKey, Phrase> };
const book = (lang: string, name: string, thanks: Phrase, food: Phrase, address: Phrase, steps: Phrase): Language => ({
  lang,
  name,
  phrases: { thanks, food, address, steps },
});
const ja = book("ja", "Japanese", ["ありがとうございます", "Arigatō gozaimasu"], ["肉と魚を食べません。", "Niku to sakana o tabemasen"], ["この住所までお願いします。", "Kono jūsho made onegai shimasu"], ["段差のない入口はありますか？", "Dansa no nai iriguchi wa arimasu ka"]);
const it = book("it", "Italian", ["Grazie"], ["Non mangio carne né pesce."], ["Mi porti a questo indirizzo, per favore."], ["C’è un ingresso senza gradini?"]);
const id = book("id", "Indonesian", ["Terima kasih"], ["Saya tidak makan daging atau ikan."], ["Tolong antar saya ke alamat ini."], ["Apakah ada pintu masuk tanpa tangga?"]);
const fr = book("fr", "French", ["Merci"], ["Je ne mange ni viande ni poisson."], ["Emmenez-moi à cette adresse, s’il vous plaît."], ["Y a-t-il une entrée sans marches ?"]);
const de = book("de", "German", ["Danke"], ["Ich esse weder Fleisch noch Fisch."], ["Bitte bringen Sie mich zu dieser Adresse."], ["Gibt es einen stufenlosen Eingang?"]);
const th = book("th", "Thai", ["ขอบคุณ", "Khop khun"], ["ฉันไม่กินเนื้อสัตว์และปลา", "Chan mai kin nuea sat lae pla"], ["กรุณาพาฉันไปที่อยู่นี้", "Karuna pha chan pai thi yu ni"], ["มีทางเข้าที่ไม่มีบันไดไหม", "Mi thang khao thi mai mi bandai mai"]);
const ar = book("ar", "Arabic", ["شكراً", "Shukran"], ["لا آكل اللحم ولا السمك", "La akul al-lahm wala as-samak"], ["خذني إلى هذا العنوان من فضلك", "Khudhni ila hadha al-unwan min fadlak"], ["هل يوجد مدخل بدون درج؟", "Hal yujad madkhal bidun daraj"]);
const el = book("el", "Greek", ["Ευχαριστώ", "Efcharistó"], ["Δεν τρώω κρέας ούτε ψάρι.", "Den tróo kréas oúte psári"], ["Πηγαίνετέ με σε αυτή τη διεύθυνση, παρακαλώ.", "Pigaíneté me se aftí ti diéfthynsi, parakaló"], ["Υπάρχει είσοδος χωρίς σκαλιά;", "Ypárchei eísodos chorís skaliá"]);
const es = book("es", "Spanish", ["Gracias"], ["No como carne ni pescado."], ["Lléveme a esta dirección, por favor."], ["¿Hay una entrada sin escalones?"]);
const pt = book("pt", "Portuguese", ["Obrigado / Obrigada"], ["Não como carne nem peixe."], ["Leve-me a este endereço, por favor."], ["Há uma entrada sem degraus?"]);
const sw = book("sw", "Swahili", ["Asante"], ["Sili nyama wala samaki."], ["Nipeleke kwenye anwani hii, tafadhali."], ["Je, kuna mlango usio na ngazi?"]);
const spoken: Record<string, Language> = {
  JP: ja, IT: it, ID: id, FR: fr, DE: de, AT: de, TH: th, AE: ar, GR: el, CY: el, ES: es, MX: es, AR: es, CL: es, CO: es, PE: es, PT: pt, BR: pt, KE: sw, TZ: sw,
};
const englishSpoken = ["AU", "NZ", "GB", "IE", "US", "CA", "SG"];
// Lucerne is in German-speaking Switzerland. Other Swiss cities may differ.
export const languageFor = (code: string, city: string) =>
  code === "CH" ? (["g2659811", "cCH"].includes(city) ? de : undefined) : spoken[code];
export const usesEnglish = (code: string) => englishSpoken.includes(code);
