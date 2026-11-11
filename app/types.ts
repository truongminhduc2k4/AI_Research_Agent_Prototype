// app/types.ts
export type ResearchSource = {
  title: string;
  url: string;
  content: string;
  published_date?: string;
};

export type Confidence = "high" | "medium" | "low";

export type ResearchFinding = {
  claim: string;
  source_ids: number[];
  confidence: Confidence;
};

export type ResearchReport = {
  summary: string;
  findings: ResearchFinding[];
  implications: string[];
  limitations: string[];
  follow_up_questions: string[];
};

export type ResearchResponse = {
  report: ResearchReport;
  sources: ResearchSource[];
};

export type HistoryEntry = {
  id: string;
  timestamp: number;
  question: string;
  geography: string;
  period: string;
  response: ResearchResponse;
};
