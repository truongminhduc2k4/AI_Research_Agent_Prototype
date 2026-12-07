import { NextResponse } from "next/server";
import {
  appendSharedHistory,
  clearSharedHistory,
  deleteSharedHistoryEntry,
  isSharedHistoryEnabled,
  readSharedHistory,
} from "../../lib/history";
import {
  isHistoryEntry,
  normalizeHistoryEntry,
} from "../../lib/research-validation";

export const runtime = "nodejs";

export async function GET() {
  if (!isSharedHistoryEnabled()) {
    return NextResponse.json({ entries: [], sharedEnabled: false });
  }

  try {
    const entries = await readSharedHistory();
    return NextResponse.json({ entries, sharedEnabled: true });
  } catch (error) {
    console.error("Failed to read shared history:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { error: "Không thể đọc lịch sử nghiên cứu dùng chung." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  if (!isSharedHistoryEnabled()) {
    return NextResponse.json({ sharedEnabled: false });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Nội dung gửi lên không phải JSON hợp lệ." },
      { status: 400 },
    );
  }

  if (!isHistoryEntry(body)) {
    return NextResponse.json(
      { error: "Bản ghi lịch sử không đúng định dạng." },
      { status: 400 },
    );
  }

  try {
    const entries = await appendSharedHistory(normalizeHistoryEntry(body));
    return NextResponse.json({ entries, sharedEnabled: true });
  } catch (error) {
    console.error("Failed to save shared history:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { error: "Không thể lưu lịch sử nghiên cứu dùng chung." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSharedHistoryEnabled()) {
    return NextResponse.json({ sharedEnabled: false });
  }

  const { searchParams } = new URL(request.url);
  const clearAll = searchParams.get("all") === "1";
  const id = searchParams.get("id")?.trim();

  if (!clearAll && !id) {
    return NextResponse.json(
      { error: "Thiếu id bản ghi hoặc tham số xóa tất cả." },
      { status: 400 },
    );
  }

  try {
    if (clearAll) {
      await clearSharedHistory();
      return NextResponse.json({ entries: [], sharedEnabled: true });
    }
    const entries = await deleteSharedHistoryEntry(id!);
    return NextResponse.json({ entries, sharedEnabled: true });
  } catch (error) {
    console.error("Failed to delete shared history:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      { error: "Không thể xóa lịch sử nghiên cứu dùng chung." },
      { status: 500 },
    );
  }
}
