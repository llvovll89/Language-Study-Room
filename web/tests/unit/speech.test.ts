/* 발음 듣기 글과 음성 고르기 단위 테스트: node --test web/tests/unit (Node 22 type stripping) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { jaSpeech, pickVoice, speechText } from "../../app/lib/speech.ts";

test("일본어: 가나가 섞인 말은 한자가 들어간 원문으로 읽는다 (단어 경계와 악센트)", () => {
  assert.equal(jaSpeech("大丈夫です", "だいじょうぶです"), "大丈夫です");
  assert.equal(jaSpeech("ちょっと待ってください", "ちょっとまってください"), "ちょっと待ってください");
  assert.equal(jaSpeech("辛い", "からい"), "辛い");
});

test("일본어: 한자만 있는 말은 읽는 법이 여러 개라 가나 읽기로 읽는다", () => {
  assert.equal(jaSpeech("四", "よん / し"), "よん / し");
  assert.equal(jaSpeech("右", "みぎ"), "みぎ");
  // 가나 읽기가 없으면 원문
  assert.equal(jaSpeech("おはようございます", ""), "おはようございます");
});

test("일본어: '/'로 나눈 말은 칸마다 따로 고른다", () => {
  assert.equal(jaSpeech("ゼロ / 零", "ぜろ / れい"), "ゼロ / れい");
  assert.equal(jaSpeech("前 / 後ろ", "まえ / うしろ"), "まえ / 後ろ");
});

test("'/'는 읽지 않고 쉼표로 쉬어 읽는다", () => {
  assert.equal(speechText("ぜろ / れい", "ja-JP"), "ぜろ、れい");
  assert.equal(speechText("右边 / 左边", "zh-CN"), "右边，左边");
  assert.equal(speechText("Hello. / Good afternoon.", "en-US"), "Hello., Good afternoon.");
  assert.equal(speechText("小份 / 中份 / 大份", "zh-CN"), "小份，中份，大份");
});

test("자리표 기호(～ ~ ○)는 읽지 않는다", () => {
  assert.equal(speechText("～です", "ja-JP"), "です");
  assert.equal(speechText("~ years old", "en-US"), " years old");
  assert.equal(speechText("CCに○○様を追加しました。", "ja-JP"), "CCに様を追加しました。");
});

const v = (name: string, lang: string, voiceURI: string) => ({ name, lang, voiceURI }) as SpeechSynthesisVoice;

test("음성: 그 언어의 고급 음성(premium > enhanced)이 있으면 고른다", () => {
  const voices = [
    v("Kyoko", "ja-JP", "com.apple.voice.compact.ja-JP.Kyoko"),
    v("Kyoko (Enhanced)", "ja-JP", "com.apple.voice.enhanced.ja-JP.Kyoko"),
    v("Otoya (Premium)", "ja-JP", "com.apple.voice.premium.ja-JP.Otoya"),
  ];
  assert.equal(pickVoice(voices, "ja-JP")?.name, "Otoya (Premium)");
  assert.equal(pickVoice(voices.slice(0, 2), "ja-JP")?.name, "Kyoko (Enhanced)");
});

test("음성: 고급 음성이 없으면 고르지 않는다 (기기 기본 음성)", () => {
  assert.equal(pickVoice([v("Kyoko", "ja-JP", "com.apple.voice.compact.ja-JP.Kyoko")], "ja-JP"), undefined);
  assert.equal(pickVoice([], "zh-CN"), undefined);
});

test("음성: 언어와 지역이 정확히 같아야 한다 (광둥어·대만 음성은 보통화 대신 쓰지 않음)", () => {
  const voices = [
    v("Sinji (Enhanced)", "zh-HK", "com.apple.voice.enhanced.zh-HK.Sinji"),
    v("Meijia (Enhanced)", "zh-TW", "com.apple.voice.enhanced.zh-TW.Meijia"),
  ];
  assert.equal(pickVoice(voices, "zh-CN"), undefined);
  // 일부 기기는 lang을 zh_CN처럼 밑줄로 준다
  assert.equal(pickVoice([v("Tingting (Enhanced)", "zh_CN", "com.apple.voice.enhanced.zh-CN.Tingting")], "zh-CN")?.name, "Tingting (Enhanced)");
});
