# v2.5 랜덤 시험 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/exam`에서 난이도(기본·중급·심화)와 문항 수를 골라, 이미 미리 받아 둔 단계 데이터로 여러 주제를 섞은 시험을 본다.

**Architecture:** 출제는 순수 함수 `buildExam`(`app/lib/quiz.ts`)이 맡는다. `/exam` route는 콘텐츠 loader 없이, 단계별 `useFetcher` 3개로 단계 페이지 데이터(`/basic.data?_routes=routes/stage`)를 불러와 출제하고, 기존 `QuizDialog`를 확장 prop으로 재사용한다. 서비스 워커는 `_routes` 쿼리를 무시해 precache로 오프라인을 지원한다.

**Tech Stack:** React 19, React Router 8.5.3 (ssr:false + prerender), TypeScript, Tailwind v4, workbox(generateSW), Playwright, node:test

**Spec:** `docs/superpowers/specs/2026-12-03-random-exam-design.md`

## Global Constraints
- 콘텐츠(`@data`) 값 import는 `app/lib/content.server.ts`에서만. 컴포넌트·`lib/quiz.ts`는 type import만
- 새 경로는 `allPaths`에 추가. `exam`은 `SLUGS`에 넣지 않음
- 난이도 = slug `basic` / `intermediate` / `advanced`만. 여행·TOEIC 제외
- 문항 수 선택지 10, 20, 30. 기본값: 난이도 `basic`, 문항 수 10
- 문제 id 형식 `섹션id:항목:유형:언어` 유지 (오답 노트 `tri.wrong` 호환)
- 미리 받기(precache) 양을 늘리지 않음. 클라이언트 번들에 데이터 넣지 않음
- 문구(정확히): 제목 `랜덤 시험`, 시작 버튼 `시험 시작`, 준비 중 `준비 중…`, 실패 `시험 문제를 불러오지 못했어요`, JS 없음 `시험은 JavaScript가 켜져 있어야 볼 수 있어요`, 결과 목록 제목 `틀린 문제`
- named export, 한국어 주석, 반복 카드 요소는 `app.css` class, 레이아웃은 Tailwind utility
- 작업 끝: `npm run test:all` 전부 통과 (실패하면 고치고 다시)

## Review Focus
1. 공부할 언어를 모두 끔 → 시작 버튼 비활성 + 안내 (Task 2 E2E)
2. 난이도를 모두 해제 → 시작 버튼 비활성, 하나는 항상 남지 않아도 됨 (Task 2 E2E)
3. 시험 진행 중 새 버전 감지 → 기존 `dialog[open]` 미룸 규칙으로 미뤄짐 (QuizDialog 재사용으로 자동, Task 3에서 `dialog.quiz-dialog` 클래스 유지 확인)
4. 한 단계 데이터 요청 실패 → 출제하지 않고 실패 문구 (Task 2 E2E, route 가로채기)
5. 고른 문항 수보다 후보가 적음(예: 언어 1개 + 작은 단계) → 만든 만큼만 출제, 진행 표시가 실제 수와 맞음 (Task 1 단위)

---

### Task 1: `buildExam` 출제 함수

**Files:**
- Modify: `web/app/lib/quiz.ts`
- Test: `web/tests/unit/quiz.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ExamSource { section: Section; stageSlug: string }
  export interface ExamOptions { langs: QLang[]; tts: boolean; count: number; rng?: Rng }
  export const buildExam = (sources: ExamSource[], opt: ExamOptions): Question[]
  ```
- 후보: `quizzable(s) && !englishOnly(s)`인 섹션의 모든 (섹션, 항목 index). 후보를 섞고 앞에서부터 `makeQuestion`으로 만든다. 유형·언어 규칙은 `buildQuiz`와 같다(뜻/외국어/(tts)듣기 중 무작위, concept는 `rng() < 0.6`이면 cloze 먼저). 이 규칙을 `pickTypes(sec, tts, rng): QType[]` 같은 내부 함수로 뽑아 `buildQuiz`와 공유해도 된다 (동작 불변, 기존 테스트로 확인).

- [ ] **Step 1: 실패하는 테스트 작성** (`quiz.test.ts`에 추가, 기존 `seeded`, `STAGES` 사용)
  - `buildExam: 고른 단계의 섹션에서만, 같은 항목은 한 번만 나온다` — sources = 기본+중급 섹션, count 30 → 모든 `q.id.split(":")[0]`이 sources 섹션 id에 있음, `${sec}:${item}` 중복 없음
  - `buildExam: count만큼 나오고, 후보가 적으면 만든 만큼만` — count 10 → 길이 10; sources = `s1-greet` 섹션 하나, count 999 → 길이 ≤ 그 섹션 항목 수 && > 0
  - `buildExam: 켠 언어만, TTS가 없으면 듣기 문제 없음` — langs `["zh"]`, tts false, count 30 → 모든 `q.lang === "zh"`, `q.type !== "listen"`
  - `buildExam: 같은 seed면 같은 시험` — 두 번 `rng: seeded(7)` → `deepEqual`
  - `buildExam: 여러 단계를 고르면 각 단계에서 나온다` — 기본+중급+심화, count 60, seeded(3) → 세 단계 섹션 id 접두어(`s1-`, `s2-`, `s3-`) 모두 등장
  - `buildExam: 글자표·표·영어 전용 섹션은 후보가 아니다` — sources = TOEIC 섹션 + `s1-kana` → 길이 0

- [ ] **Step 2: 실패 확인** — Run: `node --test web/tests/unit/quiz.test.ts` (루트에서) → `buildExam` export 없음으로 FAIL
- [ ] **Step 3: `buildExam` 구현** (`web/app/lib/quiz.ts`)
- [ ] **Step 4: 통과 확인** — Run: `npm run web:unit` → 모든 테스트 PASS (기존 `buildQuiz` 테스트 포함)
- [ ] **Step 5: Commit** — `git add web/app/lib/quiz.ts web/tests/unit/quiz.test.ts && git commit -m "v2.5: buildExam 출제 함수"`

### Task 2: `/exam` 페이지, 데이터 불러오기, 오프라인, 홈 입구

**Files:**
- Create: `web/app/routes/exam.tsx`
- Modify: `web/app/routes.ts` (`route("exam", "routes/exam.tsx")`를 `:stage` 앞에), `web/app/lib/topics.ts` (`allPaths`에 `"/exam"`을 `"/"` 다음에), `web/app/routes/home.tsx` (단계 카드 섹션 위에 `/exam` 카드), `web/scripts/sw.mjs` (`ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^_routes$/]`)
- Test: `web/tests/unit/topics.test.ts`, `web/tests/e2e/exam.spec.ts`(새로), `web/tests/e2e/pwa.spec.ts`

**Interfaces:**
- Consumes: `buildExam`, `ExamSource` (Task 1), `StagePayload`(`app/lib/sections.ts`), `useSettings`, `useStages`, `stageLabel`
- Produces: `exam.tsx`의 상태 `questions: Question[] | null`, 섹션 id → `{ title, path, stageShort }` 조회 맵 `topicOf` (Task 3이 문제 표시와 결과 링크에 씀). 이 Task에서는 문제가 만들어지면 기존 `QuizDialog`를 그대로 연다 (Task 3에서 export·확장 — 이 Task에서 `QuizDialog`에 `export`만 붙임)
- 마크업 (E2E가 씀): 난이도 토글 `button[role=switch]` 3개 `#exam-basic` `#exam-intermediate` `#exam-advanced`, 문항 수 `[role=radio]` 3개 이름 `10문항` `20문항` `30문항`, 시작 `.exam-start`, 오류 `.exam-error`, JS 없음 안내 `.exam-nojs`, 홈 카드 `a.exam-card[href="/exam"]`
- 데이터: `useFetcher<StagePayload>({ key: "exam-basic" })` 식으로 단계마다 하나. 시작 → 고른 slug만 `fetcher.load("/" + slug)`. 고른 것이 모두 `state === "idle" && data`면 `buildExam` 실행 후 `questions` 설정. 하나라도 실패(에러 또는 data 없음 + idle)면 `.exam-error`. 같은 단계를 다시 시작하면 이미 받은 data를 다시 써도 됨
- JS 없음: `useSettings().ready`가 false일 때 `.exam-nojs` 안내 + 기본·중급·심화 링크를 렌더 (prerender HTML에 들어감), ready면 고르기 화면

- [ ] **Step 1: 실패하는 테스트 작성**
  - unit `topics.test.ts`: 기존 개수 단언을 `1 + 1 + SLUGS.length + topics`로 바꾸고 `assert.ok(paths.includes("/exam"))`
  - e2e `exam.spec.ts`:
    - `JS 없이도 시험 페이지 안내와 단계 링크, 홈의 시험 입구가 HTML에 있다` (nojs 프로젝트에서만): `/exam` → `.exam-nojs` 보임, `a[href="/basic"]` `a[href="/intermediate"]` `a[href="/advanced"]` 존재; `/` → `a.exam-card[href="/exam"]`
    - `기본+중급 10문항으로 시작하면 시험이 열린다`: `/exam` → `#exam-intermediate` 켬 → `10문항` 확인 → `.exam-start` → `dialog.quiz-dialog .quiz-progress` = `1 / 10`
    - `공부할 언어를 모두 끄거나 난이도를 모두 끄면 시작할 수 없다`: 설정에서 ja·zh·en 끔 → `.exam-start` disabled; 다시 켜고 `#exam-basic` 끔 → disabled
    - `단계 데이터를 못 불러오면 출제하지 않고 안내한다`: `page.route("**/basic.data*", r => r.abort())` → 시작 → `.exam-error` 텍스트 `시험 문제를 불러오지 못했어요`, `dialog.quiz-dialog` 없음
  - e2e `pwa.spec.ts` (Chrome): `오프라인: 시험 페이지에서 세 난이도 시험을 시작할 수 있다` — `/` 열고 SW 제어 대기(기존 오프라인 테스트와 같은 방식) → `context.setOffline(true)` → `/exam` → 세 난이도 켜고 시작 → `.quiz-progress` = `1 / 10`
- [ ] **Step 2: 실패 확인** — Run: `npm run web:unit` (topics FAIL), `npm run web:build && cd web && npx playwright test tests/e2e/exam.spec.ts tests/e2e/pwa.spec.ts` → 새 테스트 FAIL
- [ ] **Step 3: 구현** — 위 파일들. 고르기 화면 스타일은 설정 패널 `Chip`(`chrome.tsx`)과 문제 풀기 버튼(`rounded-full bg-ink text-paper`)을 따른다. 언어 안내 문구는 `QuizLauncher`의 `공부할 언어로 켠 … 에서 출제됩니다`와 같은 형식
- [ ] **Step 4: 통과 확인** — Run: `npm run web:unit` PASS, `npm run web:build && cd web && npx playwright test tests/e2e/exam.spec.ts tests/e2e/pwa.spec.ts` PASS (미리 받기 목록 테스트 포함). 빌드 로그의 `sw.js: N개 파일 precache (… KB)`가 v2.4.3과 같은 수준(약 900KB)인지 확인
- [ ] **Step 5: Commit** — `git commit -m "v2.5: /exam 페이지, 단계 데이터 불러오기, 오프라인, 홈 입구"`

### Task 3: 문제 표시(단계·주제)와 결과의 틀린 문제 목록

**Files:**
- Modify: `web/app/components/quiz.tsx`, `web/app/routes/exam.tsx`
- Test: `web/tests/e2e/exam.spec.ts`

**Interfaces:**
- Consumes: `topicOf` (Task 2), `QuizDialog` (export됨)
- Produces: `QuizDialog` props 추가 — `label?: (q: Question) => string` (`.quiz-type` 끝에 ` · ${label(q)}`로 붙음), `result?: (wrongIds: string[]) => ReactNode` (결과 화면 닫기 버튼 위에 렌더). 둘 다 없으면 지금과 똑같이 그린다
- exam 결과: 제목 `틀린 문제`, 목록 `.exam-wrong li`, 한 줄 = 한국어 뜻 + `a[href=topicPath]` 텍스트 `기본 › 인사` 형식(`stageShort › title`). 모두 맞히면 목록 없음

- [ ] **Step 1: 실패하는 테스트 작성** (`exam.spec.ts`, 기존 app.spec의 `answerAll`과 같은 방식으로 모든 문제 첫 보기 선택하는 헬퍼를 이 파일에 둠)
  - `시험 문제에는 단계와 주제가 보이고, 결과에 틀린 문제와 그 주제 링크가 나온다`: 기본 10문항 → 첫 문제 `.quiz-type`이 `/ · 기본 › /` 포함 → 다 풂 → 점수 `n / 10` → `.exam-wrong li` 수 = `10 - n`, 각 `a`의 href가 `/basic/`로 시작
  - `시험에서 틀린 문제는 그 주제의 오답 다시 풀기에 잡힌다`: 위 흐름 뒤 `.exam-wrong a` 첫 링크로 이동 → 그 주제의 `.quiz-retry`가 보임 (틀린 문제가 0개면 skip 대신 다시 시험: 첫 보기 고르기로 10문제 모두 맞을 확률은 무시 가능하나, 0개면 `test.info().annotations`에 남기고 통과)
  - 기존 `app.spec.ts` 문제 풀기 테스트는 그대로 통과 (주제 문제 풀기의 `.quiz-type`에 ` › `가 없음을 하나 추가 단언)
- [ ] **Step 2: 실패 확인** — Run: `cd web && npx playwright test tests/e2e/exam.spec.ts` → 새 테스트 FAIL
- [ ] **Step 3: 구현** — `QuizDialog`에 두 prop, 결과에서 틀린 id 목록은 이미 있는 `wrongIds` state를 넘김. exam은 `label`·`result`를 넘김. 같은 주제는 한 줄만 보여도 됨
- [ ] **Step 4: 통과 확인** — Run: `npm run web:build && cd web && npx playwright test` → 전부 PASS
- [ ] **Step 5: Commit** — `git commit -m "v2.5: 시험 문제의 단계·주제 표시, 결과의 틀린 문제 목록"`

### Task 4: 문서와 릴리스 준비

**Files:**
- Modify: `package.json`, `web/package.json` (`2.5.0`), `CHANGELOG.md` (`## v2.5 (YYYY-MM-DD)` 추가/변경/테스트), `docs/ROADMAP.md` (v2.5 ✅ 완료, 섹션 제목 "(완료)"), `README.md` (배지 `version-v2.5.0`, 히스토리 표 맨 위, 기능 표에 랜덤 시험, 로드맵 체크리스트 `- [x] **v2.5**: 🎲 랜덤 시험`, 테스트 수는 실제 실행 결과), `CLAUDE.md` (구조: `app/routes/exam.tsx` 설명, `routes/` 목록, `lib/quiz.ts`의 `buildExam`, `sw.mjs`의 `_routes` 쿼리 무시)

- [ ] **Step 1: 문서 갱신**
- [ ] **Step 2: 검증** — Run: `npm run test:all` (루트) → 전부 PASS, `cd web && npx react-router typegen && npx tsc -p .` → 오류 없음. 데스크톱·모바일(iphone13) `/exam` 고르기 화면과 시험 결과 화면 스크린샷을 `node web/scripts/serve.mjs 4180`으로 띄워 확인 후 서버 종료
- [ ] **Step 3: Commit** — `git commit -m "v2.5: 랜덤 시험 (난이도별 여러 주제 무작위 출제)"` (attribution 줄 포함). 이후 `/release` 절차(PR, merge, 태그)
