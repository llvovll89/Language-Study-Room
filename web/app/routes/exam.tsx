import { useEffect, useState, type ReactNode } from "react";
import { Link, useFetcher } from "react-router";
import { Footer, TabBar, TopBar } from "~/components/chrome";
import { QuizDialog } from "~/components/quiz";
import { buildExam, type ExamSource, type QLang, type Question } from "~/lib/quiz";
import type { StagePayload } from "~/lib/sections";
import { LANG_LABEL, stageLabel, useStages } from "~/lib/stages";
import { useSettings } from "~/state/settings";
import type { Route } from "./+types/exam";

/* 랜덤 시험 (v2.5): 난이도(단계)와 문항 수를 골라 여러 주제에서 무작위 출제
   - 콘텐츠는 이 페이지 데이터에 넣지 않고, 미리 받아 둔 단계 목록 데이터(/basic.data 등)를 fetcher로 불러온다
   - 단계마다 fetcher를 따로 둔다 (하나로 load를 다시 부르면 앞 요청이 취소됨)
   - 불러오기에 실패하면 React Router가 이 route의 ErrorBoundary를 그린다 */
const LEVELS = ["basic", "intermediate", "advanced"] as const;
type Level = (typeof LEVELS)[number];
const COUNTS = [10, 20, 30] as const;
interface TopicInfo { title: string; path: string; stageShort: string }

export const meta: Route.MetaFunction = () => [
  { title: "랜덤 시험 · 네 언어 공부노트" },
  { name: "description", content: "기본, 중급, 심화 중 난이도를 골라 여러 주제에서 무작위로 문제를 풉니다." },
];

/** 페이지 틀: 상단 바, 본문, footer, 아래 탭 */
const Shell = ({ children }: { children: ReactNode }) => (
  <>
    <TopBar />
    <main id="main" className="exam max-w-2xl mx-auto px-4 md:px-8 pt-6 md:pt-12 pb-[calc(96px+env(safe-area-inset-bottom))] md:pb-[120px]">
      <h1 className="text-[28px] md:text-4xl font-bold tracking-[-.02em] mb-2">랜덤 시험</h1>
      {children}
    </main>
    <Footer />
    <TabBar />
  </>
);

/** JS가 없을 때 (prerender HTML): 안내와 단계 링크 */
const StageLinks = ({ className = "" }: { className?: string }) => {
  const stages = useStages().filter(st => (LEVELS as readonly string[]).includes(st.slug));
  return (
    <ul className={`flex flex-wrap gap-2 list-none p-0 m-0 ${className}`}>
      {stages.map(st => (
        <li key={st.slug}><Link to={`/${st.slug}`} className="inline-flex items-center rounded-full border border-line bg-sheet px-4 min-h-10 text-sm font-medium">{stageLabel(st.id)} {st.short}</Link></li>
      ))}
    </ul>
  );
};

const choiceCls = (on: boolean) =>
  `rounded-full px-4 min-h-10 text-sm font-medium border ${on ? "bg-ink text-paper border-ink" : "border-line-2 bg-raised text-ink-2"}`;

export default function ExamPage(){
  const { show, tts, ready } = useSettings();
  const stages = useStages();
  const [levels, setLevels] = useState<Record<Level, boolean>>({ basic: true, intermediate: false, advanced: false });
  const [count, setCount] = useState<number>(COUNTS[0]);
  const [pending, setPending] = useState<Level[] | null>(null);
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const fetchers: Record<Level, ReturnType<typeof useFetcher<StagePayload>>> = {
    basic: useFetcher<StagePayload>({ key: "exam-basic" }),
    intermediate: useFetcher<StagePayload>({ key: "exam-intermediate" }),
    advanced: useFetcher<StagePayload>({ key: "exam-advanced" }),
  };
  const langs: QLang[] = (["ja", "zh", "en"] as const).filter(l => show[l]);
  const chosen = LEVELS.filter(l => levels[l]);
  const canStart = ready && langs.length > 0 && chosen.length > 0 && !pending;

  // 고른 단계 데이터가 모두 도착하면 출제한다
  const loaded = pending?.every(l => fetchers[l].state === "idle" && fetchers[l].data);
  useEffect(() => {
    if(!pending || !loaded) return;
    const sources: ExamSource[] = pending.flatMap(l => fetchers[l].data!.stage.sections.map(section => ({ section, stageSlug: l })));
    setPending(null);
    const qs = buildExam(sources, { langs, tts, count });
    if(qs.length) setQuestions(qs);
  }, [pending, loaded]);

  // 섹션 id → 단계·주제 (문제 위 표시와 결과의 주제 링크)
  const topicOf = (secId: string): TopicInfo | undefined => {
    for(const l of LEVELS){
      const t = fetchers[l].data?.parts.flatMap(p => p.topics).find(x => x.id === secId);
      if(t) return { title: t.title, path: t.path, stageShort: stages.find(s => s.slug === l)?.short ?? l };
    }
    return undefined;
  };
  const label = (q: Question) => { const t = topicOf(q.id.split(":")[0]); return t ? `${t.stageShort} › ${t.title}` : ""; };
  const result = (wrongIds: string[]) => {
    const wrong = questions?.filter(q => wrongIds.includes(q.id)) ?? [];
    if(!wrong.length) return null;
    return (
      <div className="w-full text-left mt-2">
        <h2 className="text-sm font-bold mb-2">틀린 문제</h2>
        <ul className="exam-wrong list-none p-0 m-0 grid gap-1.5">
          {wrong.map(q => {
            const t = topicOf(q.id.split(":")[0]);
            return (
              <li key={q.id} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-xl border border-line bg-sheet px-4 py-2.5">
                <span className="text-ink">{q.source.ko}</span>
                {t && <Link to={t.path} className="text-sm text-ink-2 underline underline-offset-2">{t.stageShort} › {t.title}</Link>}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const start = () => {
    if(!canStart) return;
    setPending(chosen);
    // 이미 받은 단계는 다시 받지 않는다 (같은 빌드 안에서 데이터는 같고, 다시 받기가 실패하면 풀던 시험 화면이 오류 화면으로 바뀐다)
    for(const l of chosen) if(!fetchers[l].data) fetchers[l].load(`/${l}`);
  };

  if(!ready){
    return (
      <Shell>
        <div className="exam-nojs mt-4">
          <p className="text-ink-2 leading-relaxed mb-4">시험은 JavaScript가 켜져 있어야 볼 수 있어요. 단계 페이지에서 주제를 골라 공부할 수 있습니다.</p>
          <StageLinks />
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="text-ink-2 leading-relaxed mb-8">난이도를 고르면 그 단계의 모든 주제에서 무작위로 문제를 냅니다. 틀린 문제는 각 주제의 오답 노트에 저장됩니다.</p>

      <fieldset className="mb-6 border-0 p-0 m-0">
        <legend className="text-sm font-bold mb-2.5">난이도</legend>
        <div className="flex flex-wrap gap-2">
          {LEVELS.map(l => {
            const st = stages.find(s => s.slug === l);
            return (
              <button key={l} type="button" id={`exam-${l}`} role="switch" aria-checked={levels[l]}
                onClick={() => setLevels(v => ({ ...v, [l]: !v[l] }))} className={choiceCls(levels[l])}>
                {st ? st.short : l}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mb-6 border-0 p-0 m-0">
        <legend className="text-sm font-bold mb-2.5">문항 수</legend>
        <div role="radiogroup" aria-label="문항 수" className="flex flex-wrap gap-2">
          {COUNTS.map(n => (
            <button key={n} type="button" role="radio" aria-checked={count === n} onClick={() => setCount(n)} className={choiceCls(count === n)}>
              {n}문항
            </button>
          ))}
        </div>
      </fieldset>

      <p className="text-sm text-muted mb-6">
        {langs.length ? `공부할 언어로 켠 ${langs.map(l => LANG_LABEL[l]).join(", ")}에서 출제됩니다` : "보기 설정에서 공부할 언어를 하나 이상 켜 주세요"}
      </p>

      <button type="button" onClick={start} disabled={!canStart}
        className="exam-start rounded-full bg-ink text-paper px-6 min-h-12 font-medium disabled:opacity-40">
        {pending ? "준비 중…" : "시험 시작"}
      </button>

      {questions && <QuizDialog questions={questions} onClose={() => setQuestions(null)} label={label} result={result} />}
    </Shell>
  );
}

/** 단계 데이터를 불러오지 못했을 때 (오프라인인데 저장된 데이터도 없음 등) */
export function ErrorBoundary(){
  return (
    <Shell>
      <p className="exam-error text-ink font-bold mt-4 mb-2" role="alert">시험 문제를 불러오지 못했어요</p>
      <p className="text-ink-2 leading-relaxed mb-4">인터넷 연결을 확인하고 다시 시도해 주세요.</p>
      <div className="flex flex-wrap gap-2 items-center">
        <Link to="/exam" reloadDocument className="rounded-full bg-ink text-paper px-5 min-h-10 inline-flex items-center text-sm font-medium">다시 시도</Link>
        <StageLinks />
      </div>
    </Shell>
  );
}
