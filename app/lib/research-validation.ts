import type {
  HistoryEntry,
  HistorySide,
  ResearchResponse,
} from "../types";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function isSecureUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function isResearchResponse(value: unknown): value is ResearchResponse {
  if (!isRecord(value) || !isRecord(value.report)) {
    return false;
  }

  const sources = value.sources;
  if (!Array.isArray(sources)) {
    return false;
  }

  const report = value.report;
  const findingsValid =
    Array.isArray(report.findings) &&
    report.findings.length <= 5 &&
    report.findings.every(
      (finding) =>
        isRecord(finding) &&
        typeof finding.claim === "string" &&
        (finding.confidence === undefined ||
          finding.confidence === "high" ||
          finding.confidence === "medium" ||
          finding.confidence === "low") &&
        Array.isArray(finding.source_ids) &&
        finding.source_ids.length > 0 &&
        finding.source_ids.every(
          (id) => Number.isInteger(id) && id >= 1 && id <= sources.length,
        ) &&
        (finding.source_quotes === undefined ||
          (isRecord(finding.source_quotes) &&
            Object.entries(finding.source_quotes).every(
              ([key, val]) => /^\d+$/.test(key) && typeof val === "string",
            ))),
    );

  if (!findingsValid) return false;

  if (
    report.follow_up_questions !== undefined &&
    (!isStringArray(report.follow_up_questions) ||
      report.follow_up_questions.length > 3)
  ) {
    return false;
  }

  return (
    typeof report.summary === "string" &&
    isStringArray(report.implications) &&
    report.implications.length <= 3 &&
    isStringArray(report.limitations) &&
    report.limitations.length <= 5 &&
    sources.length <= 8 &&
    sources.every(
      (source) =>
        isRecord(source) &&
        typeof source.title === "string" &&
        typeof source.url === "string" &&
        isSecureUrl(source.url) &&
        (source.published_date === undefined ||
          typeof source.published_date === "string"),
    )
  );
}

function isHistorySide(value: unknown): value is HistorySide {
  return (
    isRecord(value) &&
    typeof value.question === "string" &&
    typeof value.geography === "string" &&
    typeof value.period === "string" &&
    isResearchResponse(value.response)
  );
}

export function isHistoryEntry(value: unknown): value is HistoryEntry {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    Boolean(value.id.trim()) &&
    typeof value.timestamp === "number" &&
    Number.isFinite(value.timestamp) &&
    typeof value.question === "string" &&
    typeof value.geography === "string" &&
    typeof value.period === "string" &&
    isResearchResponse(value.response) &&
    (value.compare === undefined || isHistorySide(value.compare)) &&
    (value.source === undefined ||
      value.source === "web" ||
      value.source === "telegram")
  );
}

export function normalizeResponse(data: ResearchResponse): ResearchResponse {
  return {
    ...data,
    sources: data.sources.map(({ title, url, published_date }) => ({
      title,
      url,
      ...(published_date ? { published_date } : {}),
    })),
    report: {
      ...data.report,
      follow_up_questions: data.report.follow_up_questions ?? [],
      findings: data.report.findings.map((f) => {
        const source_ids = [...new Set(f.source_ids)];
        let source_quotes: Record<string, string> | undefined;
        if (isRecord(f.source_quotes)) {
          const cleaned: Record<string, string> = {};
          for (const id of source_ids) {
            const val = f.source_quotes[String(id)];
            if (typeof val === "string" && val.trim()) {
              cleaned[String(id)] = val.trim();
            }
          }
          if (Object.keys(cleaned).length > 0) {
            source_quotes = cleaned;
          }
        }
        return {
          claim: f.claim,
          source_ids,
          confidence: f.confidence ?? "medium",
          ...(source_quotes ? { source_quotes } : {}),
        };
      }),
    },
  };
}

export function normalizeHistoryEntry(entry: HistoryEntry): HistoryEntry {
  return {
    ...entry,
    response: normalizeResponse(entry.response),
    ...(entry.compare
      ? {
          compare: {
            ...entry.compare,
            response: normalizeResponse(entry.compare.response),
          },
        }
      : {}),
  };
}
