/* 발음 듣기 (Web Speech API). 기존 runtime.js의 speak와 같은 규칙
   일부 환경은 speechSynthesis만 있고 SpeechSynthesisUtterance가 없으므로 둘 다 확인하고,
   음성 엔진 오류가 화면(문제 풀기 등)을 깨뜨리지 않게 막는다 */
export const canSpeak = () =>
  typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

const SLASH = /\s*\/\s*/;
const KANA = /[぀-ヿ]/;

/** 일본어 듣기 글 (v2.4.3)
   - 가나가 섞인 말은 원문: 가나만 넘기면 엔진이 단어 경계와 동음이의어를 몰라 악센트가 틀린다
   - 한자만 있는 말(四, 右)은 가나 읽기: 읽는 법이 여러 개라 원문으로는 잘못 읽을 수 있다
   - "ゼロ / 零"처럼 나눈 말은 칸마다 따로 고른다 */
export const jaSpeech = (ja: string, kana: string) => {
  if(!kana) return ja;
  const one = (j: string, k: string) => (KANA.test(j) ? j : k);
  const js = ja.split(SLASH), ks = kana.split(SLASH);
  return js.length === ks.length ? js.map((j, i) => one(j, ks[i])).join(" / ") : one(ja, kana);
};

const PAUSE: Record<string, string> = { "ja-JP": "、", "zh-CN": "，" };

/** 엔진에 넘길 글: 자리표 기호는 빼고, "A / B"의 '/'는 읽지 않고 쉼표로 쉬어 읽게 한다 */
export const speechText = (text: string, lang: string) =>
  text.replace(/[～~○]/g, "").split(SLASH).join(PAUSE[lang] ?? ", ");

/** 그 언어의 고급 음성(premium > enhanced)이 기기에 있으면 고른다. 없으면 undefined (기기가 고름)
   iOS 웹에는 compact 음성만 보이는 경우가 많아, 있을 때만 쓰는 보강이다 */
export const pickVoice = (voices: readonly SpeechSynthesisVoice[], lang: string) => {
  const same = voices.filter(v => v.lang.replace("_", "-") === lang);
  for(const tier of ["premium", "enhanced"]){
    const v = same.find(x => x.voiceURI.toLowerCase().includes(tier));
    if(v) return v;
  }
  return undefined;
};

export const speak = (text: string, lang: string) => {
  if(!canSpeak()) return;
  try{
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(speechText(text, lang));
    u.lang = lang;
    u.rate = 0.9;
    const voice = typeof speechSynthesis.getVoices === "function" ? pickVoice(speechSynthesis.getVoices(), lang) : undefined;
    if(voice) u.voice = voice;
    speechSynthesis.speak(u);
  }catch{
    /* 음성 엔진 오류는 무시 (소리만 안 남) */
  }
};
