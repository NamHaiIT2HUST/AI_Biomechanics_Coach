"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/auth";
import { CoachAvatar3D, type CoachAvatarState, type CoachMood } from "./CoachAvatar3D";

type ToolTraceItem = {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider: string;
  created_at: string;
  tool_trace?: ToolTraceItem[];
};

type CitedRep = {
  rep_id: number;
  bottom_time_s: number;
  label: string;
};

type CoachBrief = {
  verdict_tone: "positive" | "caution" | "neutral";
  headline: string;
  good_points: string[];
  priority_fix: {
    title: string;
    detail: string;
    cited_reps: CitedRep[];
  };
  recommended_drill: {
    id: string;
    name: string;
    prescription: string;
    how_to: string;
    rationale: string;
    citation: string;
  };
  confidence_note: string | null;
};

type Props = {
  analysisId: string;
  onSeekRep?: (repId: number, timeS: number) => void;
};

function providerLabel(provider: string): string {
  if (provider.startsWith("gemini:")) return "Gemini AI";
  if (provider.startsWith("openai:")) return "OpenAI";
  return "Coach Offline";
}

function inferMood(text: string): CoachMood {
  const low = text.toLowerCase();
  if (
    low.includes("hơi nông") ||
    low.includes("đổ về trước") ||
    low.includes("đẩy gối") ||
    low.includes("mỏi") ||
    low.includes("cần sửa")
  ) {
    return "caution";
  }
  if (low.includes("tốt") || low.includes("đạt") || low.includes("ổn định")) {
    return "positive";
  }
  return "neutral";
}

function renderInlineTokens(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderFormatted(text: string) {
  const lines = text.split("\n");
  return lines.map((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return <div key={idx} className="coach-md-spacer" />;

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      return (
        <h4 key={idx} className="coach-md-h">
          {renderInlineTokens(headingMatch[1])}
        </h4>
      );
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      return (
        <div key={idx} className="coach-md-li">
          <i aria-hidden="true">•</i>
          <span>{renderInlineTokens(bulletMatch[1])}</span>
        </div>
      );
    }

    return (
      <p key={idx} className="coach-line">
        {renderInlineTokens(trimmed)}
      </p>
    );
  });
}

export function CoachChatPanel({ analysisId, onSeekRep }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [brief, setBrief] = useState<CoachBrief | null>(null);
  const [subTab, setSubTab] = useState<"brief" | "chat">("brief");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [streamLen, setStreamLen] = useState(0);
  const [isVoicing, setIsVoicing] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setStreamingId(null);
    setSubTab("brief");
    apiFetch(`/api/v1/analyses/${analysisId}/coach/messages`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Không thể tải hội thoại HLV AI."))))
      .then((data) => {
        if (!active) return;
        const msgs = (data.messages || []) as ChatMessage[];
        setMessages(msgs);
        setQuickPrompts((data.quick_prompts || []) as string[]);
        if (data.brief) setBrief(data.brief as CoachBrief);
        if (msgs.length === 0) {
          setSending(true);
          apiFetch(`/api/v1/analyses/${analysisId}/coach/summary`, {
            method: "POST",
          })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Không thể tạo tóm tắt HLV AI."))))
            .then((sumData) => {
              if (!active) return;
              if (sumData.brief) setBrief(sumData.brief as CoachBrief);
              if (sumData.quick_prompts) setQuickPrompts(sumData.quick_prompts as string[]);
              if (sumData.assistant_message) {
                setMessages([sumData.assistant_message]);
                setStreamingId(sumData.assistant_message.id);
                setStreamLen(0);
              }
            })
            .catch(() => {})
            .finally(() => {
              if (active) setSending(false);
            });
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Lỗi kết nối HLV AI.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [analysisId]);

  useEffect(() => {
    if (!streamingId) return;
    const target = messages.find((m) => m.id === streamingId);
    if (!target) {
      setStreamingId(null);
      return;
    }
    if (streamLen >= target.content.length) {
      setStreamingId(null);
      return;
    }
    const timer = setTimeout(() => {
      setStreamLen((n) => Math.min(target.content.length, n + 9));
    }, 16);
    return () => clearTimeout(timer);
  }, [streamingId, streamLen, messages]);

  useEffect(() => {
    if (subTab === "chat" && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, sending, streamLen, subTab]);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSubTab("chat");
    setSending(true);
    setError(null);
    setInput("");
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setIsVoicing(false);
    }
    try {
      const res = await apiFetch(`/api/v1/analyses/${analysisId}/coach/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      if (!res.ok) throw new Error("HLV AI tạm thời không phản hồi được. Hãy thử lại.");
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        ...(data.user_message ? [data.user_message] : []),
        ...(data.assistant_message ? [data.assistant_message] : []),
      ]);
      if (data.assistant_message) {
        setStreamingId(data.assistant_message.id);
        setStreamLen(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể gửi câu hỏi.");
    } finally {
      setSending(false);
    }
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant") || null;

  function toggleVoice() {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !lastAssistant) return;
    if (isVoicing) {
      window.speechSynthesis.cancel();
      setIsVoicing(false);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = lastAssistant.content.replace(/\*\*/g, "").replace(/[#*`]/g, "");
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = "vi-VN";
    utter.rate = 1.04;
    utter.onend = () => setIsVoicing(false);
    utter.onerror = () => setIsVoicing(false);
    setIsVoicing(true);
    window.speechSynthesis.speak(utter);
  }

  const avatarState: CoachAvatarState =
    loading || sending ? "thinking" : streamingId || isVoicing ? "speaking" : "idle";
  const avatarMood: CoachMood = brief?.verdict_tone || (lastAssistant ? inferMood(lastAssistant.content) : "neutral");
  const provLabel = lastAssistant ? providerLabel(lastAssistant.provider) : "Gemini / OpenAI";

  async function regenerateSummary() {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/analyses/${analysisId}/coach/summary?force=true`, { method: "POST" });
      if (!res.ok) throw new Error("Không thể tạo lại tóm tắt.");
      const data = await res.json();
      if (data.brief) setBrief(data.brief as CoachBrief);
      if (data.quick_prompts) setQuickPrompts(data.quick_prompts as string[]);
      if (data.assistant_message) {
        setMessages([data.assistant_message]);
        setStreamingId(data.assistant_message.id);
        setStreamLen(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể làm mới tóm tắt.");
    } finally {
      setSending(false);
    }
  }

  const userMsgCount = messages.filter((m) => m.role === "user").length;

  return (
    <div className="coach-chat-card">
      <CoachAvatar3D
        state={avatarState}
        mood={avatarMood}
        providerLabel={provLabel}
        isVoicing={isVoicing}
        onToggleVoice={toggleVoice}
        canVoice={Boolean(lastAssistant)}
      />

      {/* Clean 2-Mode Sub-Navigation: Diagnosis Brief vs Full-Height 1-1 Chat */}
      <div className="coach-subnav">
        <div className="coach-subtabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "brief"}
            className={subTab === "brief" ? "active" : ""}
            onClick={() => setSubTab("brief")}
          >
            Chẩn đoán &amp; Bài tập
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "chat"}
            className={subTab === "chat" ? "active" : ""}
            onClick={() => setSubTab("chat")}
          >
            Hỏi đáp 1-1 {userMsgCount > 0 ? `(${userMsgCount})` : ""}
          </button>
        </div>

        <button
          type="button"
          className="coach-refresh-btn"
          disabled={sending}
          onClick={regenerateSummary}
          title="Phân tích lại nhận xét"
        >
          ↻
        </button>
      </div>

      {subTab === "brief" ? (
        brief ? (
          <div className={`coach-brief-box ${brief.verdict_tone} panel-enter`}>
            <div className="coach-brief-head">
              <span className={`coach-brief-badge ${brief.verdict_tone}`}>
                {brief.verdict_tone === "positive" ? "✓ KỸ THUẬT ỔN ĐỊNH" : "⚡ KHUYẾN NGHỊ ƯU TIÊN"}
              </span>
              <strong>{brief.headline}</strong>
            </div>

            <div className="coach-brief-sec">
              <span className="coach-brief-lbl ok">ĐIỂM LÀM TỐT</span>
              <ul>
                {brief.good_points.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>

            <div className="coach-brief-sec">
              <span className="coach-brief-lbl warn">1 ĐIỂM ƯU TIÊN SỬA</span>
              <b>{brief.priority_fix.title}</b>
              <p>{brief.priority_fix.detail}</p>
              {brief.priority_fix.cited_reps.length > 0 && (
                <div className="coach-rep-chips">
                  {brief.priority_fix.cited_reps.map((c) => (
                    <button
                      key={c.rep_id}
                      type="button"
                      className="coach-rep-chip"
                      onClick={() => onSeekRep?.(c.rep_id, c.bottom_time_s)}
                      title="Nhấn để tua video tới đúng điểm đáy rep này"
                    >
                      ▶ Xem {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="coach-brief-drill">
              <div className="coach-drill-top">
                <span className="coach-brief-lbl drill">BÀI BỔ TRỢ ĐỀ XUẤT</span>
                <span className="coach-drill-rx">{brief.recommended_drill.prescription}</span>
              </div>
              <strong>{brief.recommended_drill.name}</strong>
              <p>{brief.recommended_drill.how_to}</p>
              <small>Tham khảo: {brief.recommended_drill.citation}</small>
            </div>

            {brief.confidence_note && <div className="coach-brief-conf">⚠ {brief.confidence_note}</div>}
          </div>
        ) : (
          <div className="coach-typing">
            {loading || sending ? "Đang tổng hợp chẩn đoán cơ sinh học..." : "Bấm ↻ để tạo tóm tắt kỹ thuật."}
          </div>
        )
      ) : (
        <div ref={listRef} className="coach-chat-list panel-enter">
          {loading ? (
            <div className="coach-typing">Đang tải hội thoại từ HLV AI 3D...</div>
          ) : messages.length === 0 && !sending ? (
            <div className="coach-typing">Chọn 1 gợi ý bên dưới hoặc đặt câu hỏi để HLV AI phân tích.</div>
          ) : (
            messages.map((msg) => {
              const displayContent =
                msg.id === streamingId ? msg.content.slice(0, streamLen) + "▌" : msg.content;
              return (
                <div key={msg.id} className={`coach-bubble ${msg.role}`}>
                  <div className="coach-bubble-meta">
                    <b>{msg.role === "assistant" ? "HLV AI Agent" : "Bạn"}</b>
                    {msg.role === "assistant" && <span>{providerLabel(msg.provider)}</span>}
                  </div>
                  {msg.role === "assistant" && msg.tool_trace && msg.tool_trace.length > 0 && (
                    <details className="coach-trace-box">
                      <summary>
                        ⚡ Đã tra cứu {msg.tool_trace.length} công cụ ({msg.tool_trace.map((t) => t.tool).join(", ")})
                      </summary>
                      <ul>
                        {msg.tool_trace.map((t, tIdx) => (
                          <li key={tIdx}>
                            <code>{t.tool}</code>
                            <span>{t.summary}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="coach-bubble-body">{renderFormatted(displayContent)}</div>
                </div>
              );
            })
          )}
          {sending && (
            <div className="coach-typing-bubble">
              <span className="coach-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>HLV AI đang đọc số đo &amp; tổng hợp câu trả lời...</span>
            </div>
          )}
        </div>
      )}

      {quickPrompts.length > 0 && (
        <div className="coach-quick-wrap">
          <span className="coach-quick-lbl">Gợi ý hỏi nhanh</span>
          <div className="coach-quick-row">
            {quickPrompts.map((q) => (
              <button key={q} type="button" className="coach-quick-btn" disabled={sending} onClick={() => sendQuestion(q)}>
                <span>{q}</span>
                <i aria-hidden="true">↗</i>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="app-alert-error" style={{ marginTop: 4 }}>
          {error}
        </div>
      )}

      <form
        className="coach-composer"
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
      >
        <input
          type="text"
          className="coach-composer-input"
          placeholder="Nhập câu hỏi cho HLV AI (VD: Vì sao Rep 2 bị cảnh báo?)..."
          value={input}
          disabled={sending}
          onChange={(e) => setInput(e.target.value)}
        />
        <button
          type="submit"
          className="coach-send-btn"
          disabled={sending || !input.trim()}
          aria-label="Gửi câu hỏi"
        >
          <span>Gửi</span>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="12" y1="19" x2="12" y2="5" />
            <polyline points="5 12 12 5 19 12" />
          </svg>
        </button>
      </form>
    </div>
  );
}
