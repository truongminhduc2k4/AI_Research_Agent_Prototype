"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import type {
  ResearchResponse,
  ResearchSource,
  HistoryEntry,
  HistorySide,
  Confidence,
  ResearchProgressStep,
  StreamProgressEvent,
  StreamEvent,
} from "./types";
import {
  isHistoryEntry,
  isRecord,
  isResearchResponse,
  normalizeHistoryEntry,
  normalizeResponse,
} from "./lib/research-validation";
import { buildTextFragmentUrl } from "./lib/text-fragment";

const suggestions = [
  "Xu hướng game mobile tại Việt Nam trong năm nay",
  "Cơ hội cho game indie trên Steam ở Đông Nam Á",
  "Mô hình kiếm tiền nào đang hiệu quả với game free-to-play?",
];

function mergeHistoryEntries(
  localEntries: HistoryEntry[],
  sharedEntries: HistoryEntry[],
): HistoryEntry[] {
  const byId = new Map<string, HistoryEntry>();
  for (const entry of [...sharedEntries, ...localEntries]) {
    if (!byId.has(entry.id)) {
      byId.set(entry.id, entry);
    }
  }
  return [...byId.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 20);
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

function ProgressStepper({
  step,
  message,
  label,
}: {
  step: ResearchProgressStep | null;
  message?: string;
  label?: string;
}) {
  const steps: { key: ResearchProgressStep; title: string; desc: string }[] = [
    {
      key: "checking_scope",
      title: "Xác thực phạm vi",
      desc: "Kiểm tra chủ đề thị trường game",
    },
    {
      key: "searching_sources",
      title: "Tìm kiếm dữ liệu",
      desc: "Quét tin tức & báo cáo chuyên ngành",
    },
    {
      key: "synthesizing_report",
      title: "Phân tích & Dẫn nguồn",
      desc: "Trích xuất bằng chứng & tổng hợp",
    },
  ];

  const getStepStatus = (itemKey: ResearchProgressStep) => {
    if (!step) return "pending";
    if (step === "completed") return "done";
    if (itemKey === step) return "active";
    if (
      (itemKey === "checking_scope" &&
        (step === "searching_sources" || step === "synthesizing_report")) ||
      (itemKey === "searching_sources" && step === "synthesizing_report")
    ) {
      return "done";
    }
    return "pending";
  };

  return (
    <div className="stepper-card" aria-live="polite">
      {label && <div className="stepper-label">{label}</div>}
      <div className="stepper-steps">
        {steps.map((item, index) => {
          const status = getStepStatus(item.key);
          return (
            <div key={item.key} className={`stepper-step ${status}`}>
              <div className="stepper-icon">
                {status === "done" ? (
                  "✓"
                ) : status === "active" ? (
                  <span className="spinner spinner-tiny" />
                ) : (
                  index + 1
                )}
              </div>
              <div className="stepper-content">
                <div className="stepper-title">{item.title}</div>
                <div className="stepper-desc">{item.desc}</div>
              </div>
            </div>
          );
        })}
      </div>
      {message && (
        <div className="stepper-live-message">
          <span className="pulse-dot" />
          <span>{message}</span>
        </div>
      )}
    </div>
  );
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
                  {finding.source_ids.map((sourceId) => {
                    const source = result.sources[sourceId - 1];
                    const quote = finding.source_quotes?.[String(sourceId)];
                    const href = source
                      ? buildTextFragmentUrl(source.url, quote)
                      : undefined;
                    return (
                      <a
                        key={sourceId}
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="citation"
                        title={
                          quote
                            ? `Mở nguồn tại đoạn: "${quote}"`
                            : source?.title
                        }
                      >
                        [{sourceId}]
                      </a>
                    );
                  })}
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
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  // Load browser-only storage after hydration and merge shared server history if enabled.
  useEffect(() => {
    let cancelled = false;
    let localEntries: HistoryEntry[] = [];

    try {
      const stored = localStorage.getItem("gamescope:history");
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          localEntries = parsed
            .filter(isHistoryEntry)
            .map(normalizeHistoryEntry)
            .slice(0, 20);
          // This effect intentionally hydrates React state from localStorage.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setHistory(localEntries);
        } else {
          setHistoryError("Không thể đọc lịch sử nghiên cứu đã lưu.");
        }
      }
    } catch {
      setHistoryError("Không thể đọc lịch sử nghiên cứu đã lưu.");
    } finally {
      setHistoryLoaded(true);
    }

    fetch("/api/history")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (
          cancelled ||
          !isRecord(data) ||
          data.sharedEnabled !== true ||
          !Array.isArray(data.entries)
        ) {
          return;
        }
        const sharedEntries = data.entries
          .filter(isHistoryEntry)
          .map(normalizeHistoryEntry);
        setHistory((current) =>
          mergeHistoryEntries(
            current.length > 0 ? current : localEntries,
            sharedEntries,
          ),
        );
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!historyLoaded) return;
    try {
      localStorage.setItem("gamescope:history", JSON.stringify(history));
    } catch {
      // Surface storage failures to the user rather than silently dropping history.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHistoryError("Không thể lưu lịch sử nghiên cứu vào trình duyệt.");
    }
  }, [history, historyLoaded]);

  const [showHistory, setShowHistory] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareResult, setCompareResult] = useState<ResearchResponse | null>(null);
  const [compareQuestion, setCompareQuestion] = useState("");
  const [compareGeography, setCompareGeography] = useState("");
  const [comparePeriod, setComparePeriod] = useState("");
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [compareError, setCompareError] = useState("");

  const [progressA, setProgressA] = useState<{
    step: ResearchProgressStep | null;
    message: string;
  }>({ step: null, message: "" });
  const [progressB, setProgressB] = useState<{
    step: ResearchProgressStep | null;
    message: string;
  }>({ step: null, message: "" });

  const formRef = useRef<HTMLFormElement>(null);

  function createHistoryId() {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function saveToHistory(
    response: ResearchResponse,
    q: string,
    geo: string,
    per: string,
    compare?: HistorySide,
  ) {
    const entry: HistoryEntry = {
      id: createHistoryId(),
      timestamp: Date.now(),
      question: q,
      geography: geo,
      period: per,
      response: normalizeResponse(response),
      ...(compare
        ? {
            compare: {
              ...compare,
              response: normalizeResponse(compare.response),
            },
          }
        : {}),
      source: "web",
    };
    setHistoryError("");
    setConfirmClearHistory(false);
    setHistory((prev) => [entry, ...prev].slice(0, 20));
    void fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    }).catch(() => undefined);
  }

  function deleteHistoryEntry(id: string) {
    setHistoryError("");
    setConfirmClearHistory(false);
    setHistory((prev) => prev.filter((entry) => entry.id !== id));
    void fetch(`/api/history?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => undefined);
  }

  function clearAllHistory() {
    if (!confirmClearHistory) {
      setConfirmClearHistory(true);
      return;
    }
    setHistoryError("");
    setConfirmClearHistory(false);
    setHistory([]);
    setShowHistory(false);
    void fetch("/api/history?all=1", { method: "DELETE" }).catch(() => undefined);
  }

  async function fetchResearch(
    q: string,
    geo: string,
    per: string,
    onProgress?: (event: StreamProgressEvent) => void,
  ): Promise<{ result: ResearchResponse; remaining: number | null }> {
    let response: Response;
    try {
      response = await fetch("/api/research", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ question: q, geography: geo, period: per }),
        signal: AbortSignal.timeout(125_000),
      });
    } catch (requestError) {
      if (
        requestError instanceof DOMException &&
        requestError.name === "TimeoutError"
      ) {
        throw new Error("Nghiên cứu vượt quá thời gian chờ. Vui lòng thử lại.");
      }
      throw requestError;
    }

    const remainingHeader = response.headers.get("X-RateLimit-Remaining");
    const remaining =
      remainingHeader !== null && /^\d+$/.test(remainingHeader)
        ? Number(remainingHeader)
        : null;

    if (!response.ok) {
      let errorMessage = "Đã xảy ra lỗi khi nghiên cứu.";
      try {
        const errorData = await response.json();
        if (isRecord(errorData) && typeof errorData.error === "string") {
          errorMessage = errorData.error;
        }
      } catch {}
      throw new Error(errorMessage);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/event-stream") && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let finalResult: ResearchResponse | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const event: StreamEvent = JSON.parse(jsonStr);
            if (event.type === "progress") {
              onProgress?.(event);
            } else if (event.type === "complete") {
              if (!isResearchResponse(event.data)) {
                throw new Error("Máy chủ trả về báo cáo không đúng định dạng.");
              }
              finalResult = normalizeResponse(event.data);
            } else if (event.type === "error") {
              throw new Error(event.error);
            }
          } catch (err) {
            if (err instanceof Error) throw err;
            throw new Error("Không thể xử lý dữ liệu phát từ máy chủ.");
          }
        }
      }

      if (!finalResult) {
        throw new Error(
          "Kết nối bị ngắt trước khi nhận được báo cáo hoàn chỉnh.",
        );
      }

      return { result: finalResult, remaining };
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new Error("Máy chủ trả về phản hồi không phải JSON hợp lệ.");
    }

    if (!isResearchResponse(data)) {
      throw new Error("Máy chủ trả về báo cáo không đúng định dạng.");
    }

    return { result: normalizeResponse(data), remaining };
  }

  async function runResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    setCompareResult(null);
    setProgressA({
      step: "checking_scope",
      message: "Đang khởi tạo phiên nghiên cứu...",
    });
    setProgressB({
      step: "checking_scope",
      message: "Đang khởi tạo phiên nghiên cứu...",
    });

    try {
      if (compareMode) {
        setLoadingCompare(true);
        setCompareError("");
        const [mainResponse, compareResponse] = await Promise.allSettled([
          fetchResearch(question, geography, period, (p) =>
            setProgressA({ step: p.step, message: p.message }),
          ),
          fetchResearch(compareQuestion, compareGeography, comparePeriod, (p) =>
            setProgressB({ step: p.step, message: p.message }),
          ),
        ]);
        const errors: string[] = [];
        const remainingValues: number[] = [];
        if (mainResponse.status === "fulfilled") {
          setResult(mainResponse.value.result);
          if (mainResponse.value.remaining !== null) {
            remainingValues.push(mainResponse.value.remaining);
          }
        } else {
          errors.push(
            `Thị trường A: ${mainResponse.reason instanceof Error ? mainResponse.reason.message : "Không thể hoàn tất nghiên cứu."}`,
          );
        }
        if (compareResponse.status === "fulfilled") {
          setCompareResult(compareResponse.value.result);
          if (compareResponse.value.remaining !== null) {
            remainingValues.push(compareResponse.value.remaining);
          }
        } else {
          errors.push(
            `Thị trường B: ${compareResponse.reason instanceof Error ? compareResponse.reason.message : "Không thể hoàn tất nghiên cứu."}`,
          );
        }
        if (
          mainResponse.status === "fulfilled" &&
          compareResponse.status === "fulfilled"
        ) {
          saveToHistory(mainResponse.value.result, question, geography, period, {
            question: compareQuestion,
            geography: compareGeography,
            period: comparePeriod,
            response: compareResponse.value.result,
          });
        } else if (mainResponse.status === "fulfilled") {
          saveToHistory(mainResponse.value.result, question, geography, period);
        } else if (compareResponse.status === "fulfilled") {
          saveToHistory(
            compareResponse.value.result,
            compareQuestion,
            compareGeography,
            comparePeriod,
          );
        }
        setRateLimitRemaining(
          remainingValues.length > 0 ? Math.min(...remainingValues) : null,
        );
        setCompareError(errors.join(" "));
      } else {
        const response = await fetchResearch(question, geography, period, (p) =>
          setProgressA({ step: p.step, message: p.message }),
        );
        setResult(response.result);
        setRateLimitRemaining(response.remaining);
        saveToHistory(response.result, question, geography, period);
      }
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Không thể kết nối tới máy chủ. Vui lòng thử lại.";
      if (compareMode) setCompareError(message);
      else setError(message);
    } finally {
      setLoading(false);
      setLoadingCompare(false);
      setProgressA({ step: null, message: "" });
      setProgressB({ step: null, message: "" });
    }
  }

  function handleFollowUp(q: string) {
    setQuestion(q);
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  function downloadMarkdown() {
    if (!result) return;
    setExportError("");
    try {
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
        `${i + 1}. ${f.claim} _(${f.confidence})_ ${f.source_ids.map((id) => {
          const source = result.sources[id - 1];
          const href = source
            ? buildTextFragmentUrl(source.url, f.source_quotes?.[String(id)])
            : "";
          return `[[${id}]](${href})`;
        }).join(" ")}`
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
    } catch (downloadError) {
      console.error("Failed to export research report Markdown:", downloadError);
      setExportError("Không thể tạo tệp Markdown. Vui lòng thử lại.");
    }
  }

  function downloadJson() {
    if (!result) return;
    setExportError("");
    try {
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
    } catch (downloadError) {
      console.error("Failed to export research report JSON:", downloadError);
      setExportError("Không thể tạo tệp JSON. Vui lòng thử lại.");
    }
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
                    ...finding.source_ids.map((sourceId) => {
                      const source = result.sources[sourceId - 1];
                      const quote = finding.source_quotes?.[String(sourceId)];
                      return {
                        text: ` [${sourceId}]`,
                        link: source
                          ? buildTextFragmentUrl(source.url, quote)
                          : undefined,
                        color: "#2b725a",
                      };
                    }),
                  ],
                  margin: 7,
                })),
                style: "body",
              },
            ]
          : [{ text: "Chưa có phát hiện đủ bằng chứng.", style: "body" }]),
        { text: "Hàm ý thị trường", style: "sectionHeader" },
        {
          ul: [...result.report.implications],
          style: "body",
        },
        { text: "Giới hạn dữ liệu", style: "sectionHeader" },
        {
          ul: [...result.report.limitations],
          style: "body",
        },
        ...(result.report.follow_up_questions.length > 0
          ? [
              { text: "Câu hỏi tiếp theo", style: "sectionHeader" },
              {
                ul: [...result.report.follow_up_questions],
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
            <div className="history-header-row">
              <button
                className="history-toggle"
                type="button"
                onClick={() => {
                  setShowHistory((v) => !v);
                  setConfirmClearHistory(false);
                }}
              >
                {showHistory ? "▲" : "▼"} Lịch sử nghiên cứu ({history.length})
              </button>
              {showHistory && (
                <button
                  className={`history-clear-btn${confirmClearHistory ? " confirming" : ""}`}
                  type="button"
                  onClick={clearAllHistory}
                >
                  {confirmClearHistory ? "Xác nhận xóa hết?" : "Xóa tất cả"}
                </button>
              )}
            </div>
            {showHistory && (
              <div className="history-list">
                {history.map((entry) => (
                  <div key={entry.id} className="history-item">
                    <div className="history-item-text">
                      <div className="history-item-question">
                        {entry.compare && (
                          <span className="history-badge history-badge-compare">
                            So sánh
                          </span>
                        )}
                        {entry.source === "telegram" && (
                          <span className="history-badge history-badge-telegram">
                            Telegram
                          </span>
                        )}
                        {entry.compare
                          ? `${entry.geography || entry.question} ↔ ${entry.compare.geography || entry.compare.question}`
                          : entry.question}
                      </div>
                      <div className="history-item-meta">
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(entry.timestamp))}
                        {entry.compare
                          ? ` · ${entry.question}`
                          : `${entry.geography ? ` · ${entry.geography}` : ""}${entry.period ? ` · ${entry.period}` : ""}`}
                      </div>
                    </div>
                    <div className="history-item-actions">
                      <button
                        className="history-restore-btn"
                        type="button"
                        onClick={() => {
                          setError("");
                          setCompareError("");
                          setQuestion(entry.question);
                          setGeography(entry.geography);
                          setPeriod(entry.period);
                          setResult(entry.response);
                          if (entry.compare) {
                            setCompareMode(true);
                            setCompareQuestion(entry.compare.question);
                            setCompareGeography(entry.compare.geography);
                            setComparePeriod(entry.compare.period);
                            setCompareResult(entry.compare.response);
                          } else {
                            setCompareMode(false);
                            setCompareResult(null);
                          }
                          setShowHistory(false);
                          setConfirmClearHistory(false);
                        }}
                      >
                        Xem lại
                      </button>
                      <button
                        className="history-delete-btn"
                        type="button"
                        aria-label={`Xóa mục lịch sử ${entry.question}`}
                        onClick={() => deleteHistoryEntry(entry.id)}
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {historyError && (
              <p className="export-error" role="status">
                {historyError}
              </p>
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

          {(compareMode ? compareError : error) && (
            <p className="error-message" role="alert">
              {compareMode ? compareError : error}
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
          <div className="stepper-wrapper">
            {compareMode ? (
              <div className="compare-stepper-grid">
                <ProgressStepper
                  step={progressA.step}
                  message={progressA.message}
                  label={`THỊ TRƯỜNG A: ${geography || "Chính"}`}
                />
                <ProgressStepper
                  step={progressB.step}
                  message={progressB.message}
                  label={`THỊ TRƯỜNG B: ${compareGeography || "So sánh"}`}
                />
              </div>
            ) : (
              <ProgressStepper
                step={progressA.step}
                message={progressA.message}
              />
            )}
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
        {(result || compareResult) && compareMode && (
          <section aria-live="polite" style={{ marginTop: 26 }}>
            <div style={{ marginBottom: 16 }}>
              <div className="step-label">
                <span>02</span> / SO SÁNH THỊ TRƯỜNG
              </div>
              <h2 style={{ margin: "9px 0 0", font: "700 19px var(--display)", letterSpacing: "-0.5px" }}>
                Kết quả so sánh
              </h2>
            </div>
            <div className="compare-grid">
              {result && (
                <div className="compare-panel">
                  <h4>Thị trường A{geography ? ` — ${geography}` : ""}</h4>
                  <ReportPanel result={result} onFollowUp={handleFollowUp} />
                </div>
              )}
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
