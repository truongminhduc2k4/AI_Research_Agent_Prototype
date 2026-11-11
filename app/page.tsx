"use client";

import { type FormEvent, useRef, useState } from "react";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import type { ResearchResponse, ResearchSource, HistoryEntry, Confidence } from "./types";

const suggestions = [
  "Xu hướng game mobile tại Việt Nam trong năm nay",
  "Cơ hội cho game indie trên Steam ở Đông Nam Á",
  "Mô hình kiếm tiền nào đang hiệu quả với game free-to-play?",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isSecureUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isResearchResponse(value: unknown): value is ResearchResponse {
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
    report.findings.every(
      (finding) =>
        isRecord(finding) &&
        typeof finding.claim === "string" &&
        Array.isArray(finding.source_ids) &&
        finding.source_ids.every(
          (id) => Number.isInteger(id) && id >= 1 && id <= sources.length,
        ),
    );

  if (!findingsValid) return false;

  // follow_up_questions is optional — default to [] if missing
  if (
    report.follow_up_questions !== undefined &&
    !isStringArray(report.follow_up_questions)
  ) {
    return false;
  }

  return (
    typeof report.summary === "string" &&
    isStringArray(report.implications) &&
    isStringArray(report.limitations) &&
    sources.every(
      (source) =>
        isRecord(source) &&
        typeof source.title === "string" &&
        typeof source.url === "string" &&
        isSecureUrl(source.url) &&
        typeof source.content === "string" &&
        (source.published_date === undefined ||
          typeof source.published_date === "string"),
    )
  );
}

/** Normalize a raw API response so optional new fields always exist */
function normalizeResponse(data: ResearchResponse): ResearchResponse {
  return {
    ...data,
    report: {
      ...data.report,
      follow_up_questions: data.report.follow_up_questions ?? [],
      findings: data.report.findings.map((f) => ({
        ...f,
        confidence: (f.confidence ?? "medium") as Confidence,
      })),
    },
  };
}

function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const styles: Record<Confidence, { label: string; className: string }> = {
    high: { label: "Cao", className: "confidence-high" },
    medium: { label: "Trung bình", className: "confidence-medium" },
    low: { label: "Thấp", className: "confidence-low" },
  };
  const { label, className } = styles[confidence];
  return <span className={`confidence-badge ${className}`}>{label}</span>;
}

/** Render a full research report panel (reused for both main & compare) */
function ReportPanel({
  result,
  onFollowUp,
}: {
  result: ResearchResponse;
  onFollowUp?: (q: string) => void;
}) {
  return (
    <>
      <div className="report-section summary-section">
        <h3>Tóm tắt</h3>
        <p>{result.report.summary}</p>
      </div>

      <div className="report-section">
        <h3>Phát hiện chính</h3>
        <ol className="finding-list">
          {result.report.findings.map((finding, index) => (
            <li key={`${finding.claim}-${index}`}>
              <p>
                {finding.claim}
                <ConfidenceBadge confidence={finding.confidence ?? "medium"} />
              </p>
              {finding.source_ids.length > 0 && (
                <div className="citation-list" aria-label="Nguồn cho phát hiện">
                  {finding.source_ids.map((sourceId) => (
                    <a
                      key={sourceId}
                      href={result.sources[sourceId - 1]?.url}
                      target="_blank"
                      rel="noreferrer"
                      className="citation"
                    >
                      [{sourceId}]
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="report-columns">
        <div className="report-section">
          <h3>Hàm ý thị trường</h3>
          <ul>
            {result.report.implications.map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="report-section caveat-section">
          <h3>Giới hạn dữ liệu</h3>
          <ul>
            {result.report.limitations.map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      {onFollowUp && result.report.follow_up_questions.length > 0 && (
        <div className="followup-section">
          <h3>Câu hỏi tiếp theo</h3>
          <div className="followup-list">
            {result.report.follow_up_questions.map((q, i) => (
              <button
                key={i}
                className="followup-chip"
                type="button"
                onClick={() => onFollowUp(q)}
              >
                {q} <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="report-section sources-section">
        <h3>Nguồn tham khảo</h3>
        <ol className="sources-list">
          {result.sources.map((source: ResearchSource, index: number) => (
            <li key={`${source.url}-${index}`}>
              <span className="source-number">[{index + 1}]</span>
              <div>
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.title}
                </a>
                {source.published_date && (
                  <span className="source-date">{source.published_date}</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

export default function Home() {
  const [question, setQuestion] = useState("");
  const [geography, setGeography] = useState("");
  const [period, setPeriod] = useState("");
  const [result, setResult] = useState<ResearchResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState("");

  // New state
  const [rateLimitRemaining, setRateLimitRemaining] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = localStorage.getItem("gamescope:history");
      if (stored) return JSON.parse(stored) as HistoryEntry[];
    } catch {
      // ignore
    }
    return [];
  });
  const [showHistory, setShowHistory] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareResult, setCompareResult] = useState<ResearchResponse | null>(null);
  const [compareQuestion, setCompareQuestion] = useState("");
  const [compareGeography, setCompareGeography] = useState("");
  const [comparePeriod, setComparePeriod] = useState("");
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [compareError, setCompareError] = useState("");

  const formRef = useRef<HTMLFormElement>(null);

  function saveToHistory(response: ResearchResponse, q: string, geo: string, per: string) {
    const entry: HistoryEntry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      question: q,
      geography: geo,
      period: per,
      response,
    };
    setHistory((prev) => {
      const updated = [entry, ...prev].slice(0, 20);
      try {
        localStorage.setItem("gamescope:history", JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }

  async function fetchResearch(q: string, geo: string, per: string): Promise<ResearchResponse> {
    const response = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: q, geography: geo, period: per }),
    });
    const data: unknown = await response.json();

    if (!response.ok) {
      const message =
        isRecord(data) && typeof data.error === "string"
          ? data.error
          : "Đã xảy ra lỗi khi nghiên cứu.";
      throw new Error(message);
    }

    if (!isResearchResponse(data)) {
      throw new Error("Máy chủ trả về báo cáo không đúng định dạng.");
    }

    // Read rate limit header
    const remaining = response.headers.get("X-RateLimit-Remaining");
    if (remaining !== null) setRateLimitRemaining(Number(remaining));

    return normalizeResponse(data);
  }

  async function runResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    setCompareResult(null);

    try {
      if (compareMode) {
        setLoadingCompare(true);
        setCompareError("");
        const [mainData, compareData] = await Promise.all([
          fetchResearch(question, geography, period),
          fetchResearch(compareQuestion, compareGeography, comparePeriod),
        ]);
        setResult(mainData);
        setCompareResult(compareData);
        saveToHistory(mainData, question, geography, period);
      } else {
        const data = await fetchResearch(question, geography, period);
        setResult(data);
        saveToHistory(data, question, geography, period);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Không thể kết nối tới máy chủ. Vui lòng thử lại.",
      );
    } finally {
      setLoading(false);
      setLoadingCompare(false);
    }
  }

  function handleFollowUp(q: string) {
    setQuestion(q);
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  function downloadMarkdown() {
    if (!result) return;
    const lines: string[] = [
      `# GameScope Research`,
      `## ${question.trim()}`,
      geography.trim() ? `**Thị trường:** ${geography.trim()}` : "",
      period.trim() ? `**Thời gian:** ${period.trim()}` : "",
      `**Ngày xuất:** ${new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(new Date())}`,
      ``,
      `## Tóm tắt`,
      result.report.summary,
      ``,
      `## Phát hiện chính`,
      ...result.report.findings.map((f, i) =>
        `${i + 1}. ${f.claim} _(${f.confidence})_ ${f.source_ids.map((id) => `[[${id}]](${result.sources[id - 1]?.url})`).join(" ")}`
      ),
      ``,
      `## Hàm ý thị trường`,
      ...result.report.implications.map((s) => `- ${s}`),
      ``,
      `## Giới hạn dữ liệu`,
      ...result.report.limitations.map((s) => `- ${s}`),
      ``,
      `## Câu hỏi tiếp theo`,
      ...result.report.follow_up_questions.map((q) => `- ${q}`),
      ``,
      `## Nguồn tham khảo`,
      ...result.sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})${s.published_date ? ` — ${s.published_date}` : ""}`),
    ].filter((l) => l !== undefined);
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gamescope-research-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadJson() {
    if (!result) return;
    const data = {
      question: question.trim(),
      geography: geography.trim(),
      period: period.trim(),
      exportedAt: new Date().toISOString(),
      report: result.report,
      sources: result.sources,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gamescope-research-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadReportPdf() {
    if (!result || exportingPdf) {
      return;
    }

    setExportingPdf(true);
    setExportError("");

    try {
      const [pdfMake, pdfFontsModule] = await Promise.all([
        import("pdfmake/build/pdfmake"),
        import("pdfmake/build/vfs_fonts"),
      ]);
      const pdfFonts = pdfFontsModule.default;
      pdfMake.addVirtualFileSystem(pdfFonts);

      const content: TDocumentDefinitions["content"] = [
        { text: "GAMESCOPE RESEARCH", style: "brand" },
        { text: "Kết quả nghiên cứu", style: "title" },
        { text: question.trim(), style: "question" },
        ...(geography.trim()
          ? [{ text: `Thị trường: ${geography.trim()}`, style: "metadata" }]
          : []),
        ...(period.trim()
          ? [{ text: `Thời gian: ${period.trim()}`, style: "metadata" }]
          : []),
        {
          text: `Ngày xuất: ${new Intl.DateTimeFormat("vi-VN", {
            dateStyle: "long",
          }).format(new Date())}`,
          style: "metadata",
          margin: [0, 0, 0, 14],
        },
        { text: "Tóm tắt", style: "sectionHeader" },
        { text: result.report.summary, style: "body" },
        { text: "Phát hiện chính", style: "sectionHeader" },
        ...(result.report.findings.length > 0
          ? [
              {
                ol: result.report.findings.map((finding) => ({
                  text: [
                    { text: finding.claim },
                    { text: ` (${finding.confidence})`, color: "#68756f", fontSize: 8 },
                    ...finding.source_ids.map((sourceId) => ({
                      text: ` [${sourceId}]`,
                      link: result.sources[sourceId - 1].url,
                      color: "#2b725a",
                    })),
                  ],
                  margin: 7,
                })),
                style: "body",
              },
            ]
          : [{ text: "Chưa có phát hiện đủ bằng chứng.", style: "body" }]),
        { text: "Hàm ý thị trường", style: "sectionHeader" },
        {
          ul: result.report.implications,
          style: "body",
        },
        { text: "Giới hạn dữ liệu", style: "sectionHeader" },
        {
          ul: result.report.limitations,
          style: "body",
        },
        ...(result.report.follow_up_questions.length > 0
          ? [
              { text: "Câu hỏi tiếp theo", style: "sectionHeader" },
              {
                ul: result.report.follow_up_questions,
                style: "body",
              },
            ]
          : []),
        { text: "Nguồn tham khảo", style: "sectionHeader" },
        ...result.sources.map((source, index) => ({
          stack: [
            {
              text: `[${index + 1}] ${source.title}`,
              link: source.url,
              color: "#205d48",
              bold: true,
            },
            ...(source.published_date
              ? [{ text: source.published_date, style: "metadata" }]
              : []),
            { text: source.url, link: source.url, style: "sourceUrl" },
          ],
          margin: 9,
        })),
      ];

      const document: TDocumentDefinitions = {
        content,
        defaultStyle: {
          font: "Roboto",
          fontSize: 10,
          color: "#39473f",
          lineHeight: 1.35,
        },
        pageSize: "A4",
        pageMargins: [48, 48, 48, 48],
        info: {
          title: "GameScope - Ket qua nghien cuu",
          author: "GameScope Research",
          subject: question.trim(),
        },
        styles: {
          brand: {
            color: "#2b725a",
            fontSize: 9,
            bold: true,
            characterSpacing: 1.5,
            margin: [0, 0, 0, 10],
          },
          title: {
            color: "#17231f",
            fontSize: 23,
            bold: true,
            margin: [0, 0, 0, 14],
          },
          question: {
            color: "#17231f",
            fontSize: 13,
            bold: true,
            margin: [0, 0, 0, 8],
          },
          metadata: {
            color: "#68756f",
            fontSize: 9,
            margin: [0, 0, 0, 4],
          },
          sectionHeader: {
            color: "#205d48",
            fontSize: 11,
            bold: true,
            margin: [0, 15, 0, 7],
          },
          body: {
            margin: [0, 0, 0, 3],
          },
          sourceUrl: {
            color: "#68756f",
            fontSize: 8,
          },
        },
      };

      const pdfBlob = await pdfMake.createPdf(document).getBlob();
      const downloadUrl = URL.createObjectURL(pdfBlob);
      const downloadLink = window.document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = `gamescope-research-${new Date().toISOString().slice(0, 10)}.pdf`;
      window.document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (pdfError) {
      console.error("Failed to export research report PDF:", pdfError);
      setExportError("Không thể tạo tệp PDF. Vui lòng thử tải lại.");
    } finally {
      setExportingPdf(false);
    }
  }

  const isSubmitDisabled =
    loading ||
    question.trim().length < 8 ||
    (compareMode && compareQuestion.trim().length < 8);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="GameScope trang chủ">
          <span className="brand-mark" aria-hidden="true">
            G
          </span>
          <span>gamescope</span>
          <span className="brand-label">RESEARCH</span>
        </a>
        <div className="topbar-note">
          <span className="status-dot" />
          AI research workspace
          {rateLimitRemaining !== null && (
            <span
              className={`rate-limit-indicator${rateLimitRemaining <= 2 ? " rate-limit-low" : ""}`}
            >
              {rateLimitRemaining} lượt còn lại
            </span>
          )}
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          MARKET INTELLIGENCE, MADE CLEAR
        </div>
        <h1>
          Tìm hiểu thị trường.
          <br />
          <span>Ra quyết định tự tin.</span>
        </h1>
        <p className="hero-copy">
          Đặt câu hỏi về ngành game. Nhận phân tích cô đọng, dựa trên nguồn web
          có thể kiểm chứng.
        </p>
      </section>

      <section className="workspace" aria-label="Nghiên cứu thị trường game">
        {/* History sidebar */}
        {history.length > 0 && (
          <div className="history-section">
            <button
              className="history-toggle"
              type="button"
              onClick={() => setShowHistory((v) => !v)}
            >
              {showHistory ? "▲" : "▼"} Lịch sử nghiên cứu ({history.length})
            </button>
            {showHistory && (
              <div className="history-list">
                {history.map((entry) => (
                  <div key={entry.id} className="history-item">
                    <div className="history-item-text">
                      <div className="history-item-question">{entry.question}</div>
                      <div className="history-item-meta">
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(entry.timestamp))}
                        {entry.geography ? ` · ${entry.geography}` : ""}
                        {entry.period ? ` · ${entry.period}` : ""}
                      </div>
                    </div>
                    <button
                      className="history-restore-btn"
                      type="button"
                      onClick={() => {
                        setQuestion(entry.question);
                        setGeography(entry.geography);
                        setPeriod(entry.period);
                        setResult(entry.response);
                        setCompareResult(null);
                        setShowHistory(false);
                      }}
                    >
                      Xem lại
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Compare mode toggle */}
        <div className="compare-toggle-row">
          <button
            className={`compare-toggle-btn${compareMode ? " active" : ""}`}
            type="button"
            onClick={() => {
              setCompareMode((v) => !v);
              setCompareResult(null);
              setCompareError("");
            }}
          >
            {compareMode ? "✓ " : ""}So sánh thị trường
          </button>
        </div>

        <form className="research-card" onSubmit={runResearch} ref={formRef}>
          <div className="card-heading">
            <div>
              <div className="step-label">
                <span>01</span> / YOUR RESEARCH QUESTION
              </div>
              <h2>Bạn muốn khám phá điều gì?</h2>
            </div>
            <span className="sparkle" aria-hidden="true">
              ✳
            </span>
          </div>

          <label className="sr-only" htmlFor="question">
            Câu hỏi nghiên cứu
          </label>
          <textarea
            id="question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ví dụ: Cơ hội nào cho game mobile free-to-play tại Việt Nam?"
            maxLength={1000}
            required
            minLength={8}
            rows={3}
          />

          <div className="filters">
            <label className="filter-field">
              <span>THỊ TRƯỜNG</span>
              <input
                value={geography}
                onChange={(event) => setGeography(event.target.value)}
                placeholder="Ví dụ: Việt Nam"
                maxLength={100}
              />
            </label>
            <label className="filter-field">
              <span>THỜI GIAN</span>
              <input
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
                placeholder="Ví dụ: 2024–2026"
                maxLength={100}
              />
            </label>
          </div>

          {/* Compare second form */}
          {compareMode && (
            <>
              <div style={{ margin: "16px 0 8px", borderTop: "1px solid var(--line)", paddingTop: "16px" }}>
                <div className="step-label" style={{ marginBottom: 8 }}>
                  <span>SO SÁNH VỚI</span>
                </div>
              </div>
              <label className="sr-only" htmlFor="compareQuestion">
                Câu hỏi so sánh
              </label>
              <textarea
                id="compareQuestion"
                value={compareQuestion}
                onChange={(event) => setCompareQuestion(event.target.value)}
                placeholder="Ví dụ: Cơ hội nào cho game mobile free-to-play tại Thái Lan?"
                maxLength={1000}
                required={compareMode}
                minLength={8}
                rows={2}
              />
              <div className="filters" style={{ marginTop: 10 }}>
                <label className="filter-field">
                  <span>THỊ TRƯỜNG (SO SÁNH)</span>
                  <input
                    value={compareGeography}
                    onChange={(event) => setCompareGeography(event.target.value)}
                    placeholder="Ví dụ: Thái Lan"
                    maxLength={100}
                  />
                </label>
                <label className="filter-field">
                  <span>THỜI GIAN (SO SÁNH)</span>
                  <input
                    value={comparePeriod}
                    onChange={(event) => setComparePeriod(event.target.value)}
                    placeholder="Ví dụ: 2024–2026"
                    maxLength={100}
                  />
                </label>
              </div>
            </>
          )}

          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}

          <div className="form-footer">
            <p>
              <span className="lock-icon" aria-hidden="true">
                ◈
              </span>
              Báo cáo có dẫn nguồn, không chỉ là câu trả lời AI.
            </p>
            <button
              className="submit-button"
              type="submit"
              disabled={isSubmitDisabled}
            >
              {loading ? (
                <>
                  <span className="spinner" /> Đang nghiên cứu...
                </>
              ) : (
                <>
                  {compareMode ? "So sánh" : "Tạo báo cáo"}{" "}
                  <span aria-hidden="true">↗</span>
                </>
              )}
            </button>
          </div>
        </form>

        {!result && !loading && (
          <div className="suggestions">
            <span className="suggestions-label">GỢI Ý KHÁM PHÁ</span>
            <div className="suggestion-list">
              {suggestions.map((suggestion) => (
                <button
                  className="suggestion-chip"
                  key={suggestion}
                  type="button"
                  onClick={() => setQuestion(suggestion)}
                >
                  {suggestion} <span aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {(loading || loadingCompare) && (
          <div className="loading-state" aria-live="polite">
            <span className="spinner spinner-dark" />
            <div>
              <strong>Đang tổng hợp góc nhìn thị trường</strong>
              <p>Tìm nguồn đáng tin cậy và đối chiếu các phát hiện...</p>
            </div>
          </div>
        )}

        {result && !compareMode && (
          <section className="report" aria-live="polite">
            <div className="report-header">
              <div>
                <div className="step-label">
                  <span>02</span> / RESEARCH BRIEF
                </div>
                <h2>Kết quả nghiên cứu</h2>
              </div>
              <div className="report-actions">
                <span className="source-count">
                  {result.sources.length} nguồn tham khảo
                </span>
                <div className="export-buttons">
                  <button
                    className="report-export-button"
                    type="button"
                    onClick={downloadReportPdf}
                    disabled={exportingPdf}
                    aria-label="Xuất kết quả nghiên cứu sang PDF"
                  >
                    {exportingPdf ? "Đang tạo PDF..." : "Tải PDF"}
                  </button>
                  <button
                    className="export-btn"
                    type="button"
                    onClick={downloadMarkdown}
                    aria-label="Xuất Markdown"
                  >
                    Markdown
                  </button>
                  <button
                    className="export-btn"
                    type="button"
                    onClick={downloadJson}
                    aria-label="Xuất JSON"
                  >
                    JSON
                  </button>
                </div>
                <span className="export-hint">
                  Tải báo cáo, trích dẫn và nguồn về máy.
                </span>
              </div>
            </div>
            {exportError && (
              <p className="export-error" role="alert">
                {exportError}
              </p>
            )}
            <ReportPanel result={result} onFollowUp={handleFollowUp} />
          </section>
        )}

        {/* Compare mode results */}
        {result && compareMode && (
          <section aria-live="polite" style={{ marginTop: 26 }}>
            <div style={{ marginBottom: 16 }}>
              <div className="step-label">
                <span>02</span> / SO SÁNH THỊ TRƯỜNG
              </div>
              <h2 style={{ margin: "9px 0 0", font: "700 19px var(--display)", letterSpacing: "-0.5px" }}>
                Kết quả so sánh
              </h2>
            </div>
            {compareError && (
              <p className="error-message" role="alert">
                {compareError}
              </p>
            )}
            <div className="compare-grid">
              <div className="compare-panel">
                <h4>Thị trường A{geography ? ` — ${geography}` : ""}</h4>
                <ReportPanel result={result} onFollowUp={handleFollowUp} />
              </div>
              {compareResult && (
                <div className="compare-panel">
                  <h4>Thị trường B{compareGeography ? ` — ${compareGeography}` : ""}</h4>
                  <ReportPanel result={compareResult} onFollowUp={handleFollowUp} />
                </div>
              )}
              {loadingCompare && !compareResult && (
                <div className="compare-panel">
                  <div className="loading-state" aria-live="polite">
                    <span className="spinner spinner-dark" />
                    <div>
                      <strong>Đang tải dữ liệu so sánh...</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
            {/* Export for compare mode */}
            <div style={{ marginTop: 16, display: "flex", gap: 8 }}>
              <button
                className="report-export-button"
                type="button"
                onClick={downloadReportPdf}
                disabled={exportingPdf}
              >
                {exportingPdf ? "Đang tạo PDF..." : "Tải PDF (Thị trường A)"}
              </button>
              <button className="export-btn" type="button" onClick={downloadMarkdown}>
                Markdown
              </button>
              <button className="export-btn" type="button" onClick={downloadJson}>
                JSON
              </button>
            </div>
            {exportError && (
              <p className="export-error" role="alert">
                {exportError}
              </p>
            )}
          </section>
        )}
      </section>

      <footer className="page-footer">
        <span>GAMESCOPE RESEARCH</span>
        <span>Evidence first. Better decisions.</span>
      </footer>
    </main>
  );
}
