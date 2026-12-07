import { loadEnvConfig } from "@next/env";
import { randomUUID } from "node:crypto";
import {
  appendSharedHistory,
  clearSharedHistory,
  deleteSharedHistoryEntry,
  readSharedHistory,
} from "../app/lib/history";
import {
  buildScopedQuestion,
  checkRateLimit,
  formatResearchError,
  performResearch,
  RATE_LIMIT_MAX,
  validateResearchInput,
} from "../app/lib/research";
import { buildTextFragmentUrl } from "../app/lib/text-fragment";
import type {
  Confidence,
  HistoryEntry,
  ResearchReport,
  ResearchSource,
} from "../app/types";

loadEnvConfig(process.cwd());

const TELEGRAM_MAX_MESSAGE_LENGTH = 4000;

type TelegramUser = {
  id: number;
  username?: string;
  first_name?: string;
};

type TelegramChat = {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
};

type TelegramMessage = {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
};

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
};

type ParsedCommand =
  | { kind: "help" }
  | { kind: "id" }
  | {
      kind: "history";
      action: "list" | "clear" | "view" | "delete";
      index?: number;
    }
  | { kind: "research"; question: string; geography: string; period: string };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getConfidenceLabel(confidence: Confidence): string {
  if (confidence === "high") return "Cao";
  if (confidence === "low") return "Thấp";
  return "Trung bình";
}

function splitPayload(raw: string): {
  question: string;
  geography: string;
  period: string;
} {
  const parts = raw
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    return {
      geography: parts[0],
      period: parts[1],
      question: parts.slice(2).join(" | "),
    };
  }

  if (parts.length === 2) {
    return {
      geography: parts[0],
      period: "",
      question: parts[1],
    };
  }

  return {
    geography: "",
    period: "",
    question: raw.trim(),
  };
}

function parseTelegramCommand(
  text: string,
  chatType: TelegramChat["type"],
  botUsername: string,
): ParsedCommand | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const escapedUsername = botUsername.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mentionPattern = escapedUsername ? `(?:@${escapedUsername})?` : "";

  if (new RegExp(`^\\/(?:start|help)${mentionPattern}(?:\\s|$)`, "i").test(trimmed)) {
    return { kind: "help" };
  }

  if (new RegExp(`^\\/id${mentionPattern}(?:\\s|$)`, "i").test(trimmed)) {
    return { kind: "id" };
  }

  const historyMatch = trimmed.match(
    new RegExp(`^\\/history${mentionPattern}(?:\\s+([\\s\\S]+))?$`, "i"),
  );
  if (historyMatch) {
    const arg = (historyMatch[1] ?? "").trim();
    if (!arg) return { kind: "history", action: "list" };
    if (/^clear$/i.test(arg)) return { kind: "history", action: "clear" };
    const delMatch = arg.match(/^(?:del|delete)\s+(\d+)$/i);
    if (delMatch) {
      return { kind: "history", action: "delete", index: Number(delMatch[1]) };
    }
    if (/^\d+$/.test(arg)) {
      return { kind: "history", action: "view", index: Number(arg) };
    }
    return { kind: "help" };
  }

  const researchMatch = trimmed.match(
    new RegExp(`^\\/research${mentionPattern}(?:\\s+([\\s\\S]+))?$`, "i"),
  );
  if (researchMatch) {
    const payload = (researchMatch[1] ?? "").trim();
    if (!payload) return { kind: "help" };
    return { kind: "research", ...splitPayload(payload) };
  }

  if (chatType === "private" && !trimmed.startsWith("/")) {
    return { kind: "research", ...splitPayload(trimmed) };
  }

  return null;
}

function formatReportChunks({
  question,
  geography,
  period,
  report,
  sources,
  remaining,
  headerLabel,
}: {
  question: string;
  geography: string;
  period: string;
  report: ResearchReport;
  sources: ResearchSource[];
  remaining?: number;
  headerLabel?: string;
}): string[] {
  const metaLines: string[] = [
    `<b>${escapeHtml(headerLabel || "GameScope Research")}</b>`,
    `<b>Câu hỏi:</b> ${escapeHtml(question)}`,
  ];
  if (geography) metaLines.push(`<b>Thị trường:</b> ${escapeHtml(geography)}`);
  if (period) metaLines.push(`<b>Thời gian:</b> ${escapeHtml(period)}`);

  const sections: string[] = [
    metaLines.join("\n"),
    `<b>Tóm tắt</b>\n${escapeHtml(report.summary)}`,
  ];

  if (report.findings.length > 0) {
    const findingLines = report.findings.map((finding, index) => {
      const citations = finding.source_ids
        .map((id) => {
          const source = sources[id - 1];
          const quote = finding.source_quotes?.[String(id)];
          const href = source ? buildTextFragmentUrl(source.url, quote) : "";
          return href ? `<a href="${escapeHtml(href)}">[${id}]</a>` : `[${id}]`;
        })
        .join(" ");
      return `${index + 1}. ${escapeHtml(finding.claim)} <i>(Độ tin cậy: ${getConfidenceLabel(finding.confidence)})</i> ${citations}`;
    });
    sections.push(`<b>Phát hiện chính</b>\n${findingLines.join("\n")}`);
  } else {
    sections.push(
      `<b>Phát hiện chính</b>\n<i>Chưa có phát hiện đủ bằng chứng từ nguồn hiện có.</i>`,
    );
  }

  if (report.implications.length > 0) {
    sections.push(
      `<b>Hàm ý thị trường</b>\n${report.implications.map((item) => `• ${escapeHtml(item)}`).join("\n")}`,
    );
  }

  if (report.limitations.length > 0) {
    sections.push(
      `<b>Giới hạn dữ liệu</b>\n${report.limitations.map((item) => `• ${escapeHtml(item)}`).join("\n")}`,
    );
  }

  if (report.follow_up_questions.length > 0) {
    sections.push(
      `<b>Gợi ý tìm hiểu tiếp</b>\n${report.follow_up_questions.map((item) => `• ${escapeHtml(item)}`).join("\n")}`,
    );
  }

  if (sources.length > 0) {
    const sourceLines = sources.map((source, index) => {
      const dateSuffix = source.published_date
        ? ` <i>(${escapeHtml(source.published_date)})</i>`
        : "";
      return `[${index + 1}] <a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a>${dateSuffix}`;
    });
    sections.push(`<b>Nguồn tham khảo</b>\n${sourceLines.join("\n")}`);
  }

  if (remaining !== undefined) {
    sections.push(
      `<i>Lượt nghiên cứu còn lại trong giờ: ${remaining}/${RATE_LIMIT_MAX}</i>`,
    );
  }

  const chunks: string[] = [];
  let current = "";

  for (const section of sections) {
    const candidate = current ? `${current}\n\n${section}` : section;
    if (candidate.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current);
      current = "";
    }

    if (section.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
      current = section;
    } else {
      // Split long sections line-by-line so HTML tags on individual lines stay intact.
      for (const line of section.split("\n")) {
        const nextLine = current ? `${current}\n${line}` : line;
        if (nextLine.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
          current = nextLine;
        } else {
          if (current) chunks.push(current);
          current = line.slice(0, TELEGRAM_MAX_MESSAGE_LENGTH);
        }
      }
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

async function callTelegramApi<T>(
  token: string,
  method: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 15_000,
): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const data = (await response.json().catch(() => null)) as
    | { ok: boolean; result?: T; description?: string }
    | null;

  if (!response.ok || !data?.ok) {
    const description = data?.description || `HTTP ${response.status}`;
    throw new Error(`Telegram API ${method} failed: ${description}`);
  }

  return data.result as T;
}

function getHelpMessage(userId?: number): string {
  return [
    "<b>GameScope Research Bot</b>",
    "Đặt câu hỏi về thị trường &amp; ngành trò chơi điện tử để nhận báo cáo có dẫn nguồn.",
    "",
    "<b>Cách dùng:</b>",
    "• Chat riêng: gửi thẳng câu hỏi hoặc dùng <code>/research &lt;câu hỏi&gt;</code>",
    "• Trong nhóm: dùng <code>/research &lt;câu hỏi&gt;</code>",
    "<b>Lọc thị trường / thời gian (tùy chọn):</b>",
    "<code>/research Việt Nam | 2024-2026 | Xu hướng game mobile</code>",
    "",
    "<b>Lịch sử dùng chung (Web &amp; Telegram):</b>",
    "• <code>/history</code> — xem 10 mục gần nhất",
    "• <code>/history 1</code> — mở lại báo cáo số 1 (không tốn credit)",
    "• <code>/history del 1</code> — xóa mục số 1",
    "• <code>/history clear</code> — xóa toàn bộ lịch sử",
    "",
    userId !== undefined
      ? `<i>Telegram User ID của bạn:</i> <code>${userId}</code>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const telegramToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();

  if (!telegramToken || !tavilyKey || !anthropicKey) {
    console.error(
      "Thiếu cấu hình trong .env.local. Cần có TELEGRAM_BOT_TOKEN, TAVILY_API_KEY và ANTHROPIC_API_KEY.",
    );
    process.exit(1);
  }

  const allowedUserIds = new Set(
    (process.env.TELEGRAM_ALLOWED_USER_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );

  await callTelegramApi(telegramToken, "deleteWebhook", {
    drop_pending_updates: false,
  });

  const me = await callTelegramApi<{ id: number; username?: string }>(
    telegramToken,
    "getMe",
  );
  const botUsername = me.username ?? "";

  console.info(
    `GameScope Telegram bot đang chạy (@${botUsername || me.id}).` +
      (allowedUserIds.size > 0
        ? ` Whitelist: ${allowedUserIds.size} user ID.`
        : " Đang mở cho mọi user (giới hạn 10 lượt/giờ/user)."),
  );

  const activeChats = new Set<number>();
  let offset = 0;
  let running = true;

  const stop = () => {
    if (!running) return;
    running = false;
    console.info("\nĐang dừng Telegram bot...");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  async function safeEditText(
    chatId: number,
    messageId: number,
    text: string,
    useHtml = false,
  ) {
    try {
      await callTelegramApi(telegramToken!, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...(useHtml ? { parse_mode: "HTML" } : {}),
        disable_web_page_preview: true,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      if (!msg.includes("message is not modified")) {
        console.warn("Telegram editMessageText warning:", msg);
      }
    }
  }

  async function sendHtmlChunks(
    chatId: number,
    chunks: string[],
    replyToMessageId?: number,
  ) {
    for (let index = 0; index < chunks.length; index += 1) {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: chunks[index],
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(index === 0 && replyToMessageId !== undefined
          ? { reply_to_message_id: replyToMessageId }
          : {}),
      });
    }
  }

  async function handleHistoryCommand(
    message: TelegramMessage,
    command: Extract<ParsedCommand, { kind: "history" }>,
  ) {
    const chatId = message.chat.id;
    try {
      if (command.action === "clear") {
        await clearSharedHistory();
        await callTelegramApi(telegramToken!, "sendMessage", {
          chat_id: chatId,
          text: "🗑️ Đã xóa toàn bộ lịch sử nghiên cứu.",
          reply_to_message_id: message.message_id,
        });
        return;
      }

      const entries: HistoryEntry[] = await readSharedHistory();
      if (entries.length === 0) {
        await callTelegramApi(telegramToken!, "sendMessage", {
          chat_id: chatId,
          text: "Chưa có lịch sử nghiên cứu nào được lưu.",
          reply_to_message_id: message.message_id,
        });
        return;
      }

      if (command.action === "delete") {
        const target = entries[(command.index ?? 0) - 1];
        if (!target) {
          await callTelegramApi(telegramToken!, "sendMessage", {
            chat_id: chatId,
            text: `⚠️ Không tìm thấy mục lịch sử số ${command.index ?? 0}. Gửi <code>/history</code> để xem danh sách.`,
            parse_mode: "HTML",
            reply_to_message_id: message.message_id,
          });
          return;
        }
        await deleteSharedHistoryEntry(target.id);
        await callTelegramApi(telegramToken!, "sendMessage", {
          chat_id: chatId,
          text: `🗑️ Đã xóa mục #${command.index}: <i>${escapeHtml(target.question)}</i>`,
          parse_mode: "HTML",
          reply_to_message_id: message.message_id,
        });
        return;
      }

      if (command.action === "view") {
        const target = entries[(command.index ?? 0) - 1];
        if (!target) {
          await callTelegramApi(telegramToken!, "sendMessage", {
            chat_id: chatId,
            text: `⚠️ Không tìm thấy mục lịch sử số ${command.index ?? 0}. Gửi <code>/history</code> để xem danh sách.`,
            parse_mode: "HTML",
            reply_to_message_id: message.message_id,
          });
          return;
        }

        const primaryChunks = formatReportChunks({
          question: target.question,
          geography: target.geography,
          period: target.period,
          report: target.response.report,
          sources: target.response.sources,
          headerLabel: target.compare
            ? "GameScope Research — Thị trường A (Lịch sử)"
            : "GameScope Research (Lịch sử)",
        });
        await sendHtmlChunks(chatId, primaryChunks, message.message_id);

        if (target.compare) {
          const compareChunks = formatReportChunks({
            question: target.compare.question,
            geography: target.compare.geography,
            period: target.compare.period,
            report: target.compare.response.report,
            sources: target.compare.response.sources,
            headerLabel: "GameScope Research — Thị trường B (Lịch sử)",
          });
          await sendHtmlChunks(chatId, compareChunks);
        }
        return;
      }

      const shown = entries.slice(0, 10);
      const lines = shown.map((entry, index) => {
        const formattedTime = new Intl.DateTimeFormat("vi-VN", {
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(entry.timestamp));
        const tags = [
          entry.compare ? "So sánh" : "",
          entry.source === "telegram" ? "Tele" : entry.source === "web" ? "Web" : "",
        ]
          .filter(Boolean)
          .join(" · ");
        const title = entry.compare
          ? `${entry.geography || entry.question} ↔ ${entry.compare.geography || entry.compare.question}`
          : entry.question;
        return `${index + 1}. <b>${escapeHtml(title)}</b>\n    <i>${escapeHtml(formattedTime)}${tags ? ` (${escapeHtml(tags)})` : ""}</i>`;
      });

      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: [
          `<b>Lịch sử nghiên cứu gần nhất (${entries.length})</b>`,
          ...lines,
          "",
          "<i>Gửi <code>/history 1</code> để xem lại hoặc <code>/history del 1</code> để xóa.</i>",
        ].join("\n"),
        parse_mode: "HTML",
        reply_to_message_id: message.message_id,
      });
    } catch (error) {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: `⚠️ Không thể xử lý lịch sử: ${escapeHtml(error instanceof Error ? error.message : "Lỗi không xác định")}`,
        parse_mode: "HTML",
        reply_to_message_id: message.message_id,
      }).catch(() => undefined);
    }
  }

  async function handleMessage(message: TelegramMessage) {
    if (!message.text || !message.from) return;

    const command = parseTelegramCommand(
      message.text,
      message.chat.type,
      botUsername,
    );
    if (!command) return;

    const chatId = message.chat.id;
    const userId = message.from.id;

    if (command.kind === "help") {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: getHelpMessage(userId),
        parse_mode: "HTML",
        reply_to_message_id: message.message_id,
      });
      return;
    }

    if (command.kind === "id") {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: `Telegram User ID của bạn: <code>${userId}</code>\nChat ID: <code>${chatId}</code>`,
        parse_mode: "HTML",
        reply_to_message_id: message.message_id,
      });
      return;
    }

    if (allowedUserIds.size > 0 && !allowedUserIds.has(String(userId))) {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: `⛔ Tài khoản (ID: <code>${userId}</code>) chưa được cấp quyền dùng bot này.`,
        parse_mode: "HTML",
        reply_to_message_id: message.message_id,
      });
      return;
    }

    if (command.kind === "history") {
      await handleHistoryCommand(message, command);
      return;
    }

    const validated = validateResearchInput({
      question: command.question,
      geography: command.geography,
      period: command.period,
    });
    if (!validated.ok) {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: `⚠️ ${escapeHtml(validated.error)}`,
        parse_mode: "HTML",
        reply_to_message_id: message.message_id,
      });
      return;
    }

    if (activeChats.has(chatId)) {
      await callTelegramApi(telegramToken!, "sendMessage", {
        chat_id: chatId,
        text: "⏳ Phiên nghiên cứu trước ở cuộc trò chuyện này vẫn đang chạy, vui lòng đợi xong nhé.",
        reply_to_message_id: message.message_id,
      });
      return;
    }

    activeChats.add(chatId);
    let statusMessageId: number | null = null;

    try {
      await callTelegramApi(telegramToken!, "sendChatAction", {
        chat_id: chatId,
        action: "typing",
      }).catch(() => undefined);

      const sent = await callTelegramApi<{ message_id: number }>(
        telegramToken!,
        "sendMessage",
        {
          chat_id: chatId,
          text: "⏳ Đang khởi tạo phiên nghiên cứu...",
          reply_to_message_id: message.message_id,
        },
      );
      statusMessageId = sent.message_id;

      const rateLimitKey = `telegram:${userId}`;
      const classificationLimit = await checkRateLimit(
        rateLimitKey,
        "classification",
      );
      if (!classificationLimit.allowed) {
        await safeEditText(
          chatId,
          statusMessageId,
          "⚠️ Bạn gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau.",
        );
        return;
      }

      const scopedQuestion = buildScopedQuestion(
        validated.question,
        validated.geography,
        validated.period,
      );

      let progressChain = Promise.resolve();
      const stepLabels: Record<string, string> = {
        checking_scope: "⏳ [1/3]",
        searching_sources: "🔍 [2/3]",
        synthesizing_report: "🧠 [3/3]",
      };

      const result = await performResearch({
        question: validated.question,
        geography: validated.geography,
        period: validated.period,
        scopedQuestion,
        tavilyKey: tavilyKey!,
        anthropicKey: anthropicKey!,
        rateLimitKey,
        onProgress: (progress) => {
          if (statusMessageId === null) return;
          const targetId = statusMessageId;
          const prefix = stepLabels[progress.step] ?? "⏳";
          progressChain = progressChain.then(() =>
            safeEditText(chatId, targetId, `${prefix} ${progress.message}`),
          );
        },
      });

      await progressChain;

      await appendSharedHistory({
        id: randomUUID(),
        timestamp: Date.now(),
        question: validated.question,
        geography: validated.geography,
        period: validated.period,
        response: { report: result.report, sources: result.sources },
        source: "telegram",
      }).catch((err) => {
        console.warn(
          "Failed to append Telegram history:",
          err instanceof Error ? err.message : err,
        );
      });

      const chunks = formatReportChunks({
        question: validated.question,
        geography: validated.geography,
        period: validated.period,
        report: result.report,
        sources: result.sources,
        remaining: result.remaining,
      });

      await safeEditText(chatId, statusMessageId, chunks[0], true);
      for (let index = 1; index < chunks.length; index += 1) {
        await callTelegramApi(telegramToken!, "sendMessage", {
          chat_id: chatId,
          text: chunks[index],
          parse_mode: "HTML",
          disable_web_page_preview: true,
        });
      }
    } catch (error) {
      const { error: messageText } = formatResearchError(error);
      if (statusMessageId !== null) {
        await safeEditText(chatId, statusMessageId, `⚠️ ${messageText}`);
      } else {
        await callTelegramApi(telegramToken!, "sendMessage", {
          chat_id: chatId,
          text: `⚠️ ${messageText}`,
          reply_to_message_id: message.message_id,
        }).catch(() => undefined);
      }
    } finally {
      activeChats.delete(chatId);
    }
  }

  while (running) {
    try {
      const updates = await callTelegramApi<TelegramUpdate[]>(
        telegramToken,
        "getUpdates",
        {
          offset,
          timeout: 30,
          allowed_updates: ["message"],
        },
        40_000,
      );

      for (const update of updates) {
        offset = update.update_id + 1;
        if (update.message) {
          // Process per chat without blocking polling of other chats.
          void handleMessage(update.message);
        }
      }
    } catch (error) {
      if (!running) break;
      console.error(
        "Telegram polling error:",
        error instanceof Error ? error.message : "Unknown error",
      );
      await sleep(3000);
    }
  }
}

void main().catch((error) => {
  console.error(
    "Telegram bot failed to start:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
