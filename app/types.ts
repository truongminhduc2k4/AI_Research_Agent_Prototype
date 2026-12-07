// app/types.ts
export type ResearchSource = {
  title: string;
  url: string;
  published_date?: string;
};

export type Confidence = "high" | "medium" | "low";

export type ResearchFinding = {
  claim: string;
  source_ids: number[];
  confidence: Confidence;
  source_quotes?: Record<string, string>;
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

export type HistoryChannel = "web" | "telegram";

export type HistorySide = {
  question: string;
  geography: string;
  period: string;
  response: ResearchResponse;
};

export type HistoryEntry = {
  id: string;
  timestamp: number;
  question: string;
  geography: string;
  period: string;
  response: ResearchResponse;
  compare?: HistorySide;
  source?: HistoryChannel;
};

export type ResearchProgressStep =
  | "checking_scope"
  | "searching_sources"
  | "synthesizing_report"
  | "completed";

export type StreamProgressEvent = {
  type: "progress";
  step: ResearchProgressStep;
  message: string;
  sourceCount?: number;
};

export type StreamCompleteEvent = {
  type: "complete";
  data: ResearchResponse;
};

export type StreamErrorEvent = {
  type: "error";
  error: string;
  status?: number;
};

export type StreamEvent =
  | StreamProgressEvent
  | StreamCompleteEvent
  | StreamErrorEvent;

