import { isIP } from "node:net";
import { NextResponse } from "next/server";
import {
  buildScopedQuestion,
  checkRateLimit,
  formatResearchError,
  performResearch,
  type RateLimitResult,
  validateResearchInput,
} from "../../lib/research";
import type { StreamEvent } from "../../types";

export const runtime = "nodejs";
export const maxDuration = 120;

function getClientIp(request: Request): string | null {
  const headerName =
    process.env.RATE_LIMIT_IP_HEADER ||
    (process.env.VERCEL === "1" ? "x-forwarded-for" : "");
  if (!headerName) {
    if (process.env.NODE_ENV === "production") return null;
    return "local-development";
  }

  const rawIp = request.headers.get(headerName)?.split(",")[0]?.trim();
  return rawIp && isIP(rawIp) ? rawIp : null;
}

function rateLimitExceeded(
  result: RateLimitResult,
  tier: "classification" | "research",
) {
  const waitSeconds = Math.max(
    1,
    Math.ceil((result.resetAt - Date.now()) / 1000),
  );
  return NextResponse.json(
    {
      error:
        tier === "research"
          ? "Bạn đã vượt giới hạn 10 lượt nghiên cứu mỗi giờ. Vui lòng thử lại sau."
          : "Bạn gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau.",
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(waitSeconds),
        ...(tier === "research" ? { "X-RateLimit-Remaining": "0" } : {}),
      },
    },
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Nội dung gửi lên không phải JSON hợp lệ." },
      { status: 400 },
    );
  }

  const validated = validateResearchInput(body);
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error },
      { status: validated.status },
    );
  }
  const { question, geography, period } = validated;

  const tavilyKey = process.env.TAVILY_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!tavilyKey || !anthropicKey) {
    return NextResponse.json(
      {
        error:
          "Ứng dụng chưa được cấu hình. Hãy thêm TAVILY_API_KEY và ANTHROPIC_API_KEY vào .env.local rồi khởi động lại.",
      },
      { status: 503 },
    );
  }

  const clientIp = getClientIp(request);
  if (!clientIp) {
    return NextResponse.json(
      { error: "Không xác định được IP từ proxy tin cậy để giới hạn yêu cầu." },
      { status: 503 },
    );
  }

  let classificationLimit: RateLimitResult;
  try {
    classificationLimit = await checkRateLimit(clientIp, "classification");
  } catch (error) {
    console.error("Rate limiter unavailable:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      {
        error:
          "Dịch vụ giới hạn yêu cầu đang không khả dụng. Vui lòng thử lại.",
      },
      { status: 503 },
    );
  }
  if (!classificationLimit.allowed) {
    return rateLimitExceeded(classificationLimit, "classification");
  }

  const scopedQuestion = buildScopedQuestion(question, geography, period);

  const wantsStream =
    request.headers.get("accept")?.includes("text/event-stream") ?? false;

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (event: StreamEvent) => {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        };

        try {
          const result = await performResearch({
            question,
            geography,
            period,
            scopedQuestion,
            tavilyKey,
            anthropicKey,
            rateLimitKey: clientIp,
            onProgress: (progress) => sendEvent(progress),
          });
          sendEvent({
            type: "complete",
            data: { report: result.report, sources: result.sources },
          });
        } catch (error) {
          const { error: message, status } = formatResearchError(error);
          sendEvent({ type: "error", error: message, status });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  try {
    const result = await performResearch({
      question,
      geography,
      period,
      scopedQuestion,
      tavilyKey,
      anthropicKey,
      rateLimitKey: clientIp,
    });
    return NextResponse.json(
      { report: result.report, sources: result.sources },
      {
        headers: {
          "X-RateLimit-Remaining": String(result.remaining),
        },
      },
    );
  } catch (error) {
    const { error: message, status } = formatResearchError(error);
    return NextResponse.json({ error: message }, { status });
  }
}
