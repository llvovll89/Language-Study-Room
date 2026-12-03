import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // 랜덤 시험 (v2.5): 단계 slug와 겹치지 않게 :stage보다 앞에
  route("exam", "routes/exam.tsx"),
  // 단계 페이지: 주제 목록과 단계 전체 검색
  route(":stage", "routes/stage.tsx"),
  // 주제 페이지 (v2.4): /basic/greet
  route(":stage/:topic", "routes/topic.tsx"),
] satisfies RouteConfig;
