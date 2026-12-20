"use client";

import { useEffect, useRef, useState } from "react";
import { API, authHeaders } from "../lib/auth";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider: string;
  created_at: string;
};

type Props = {
  analysisId: string;
};

function providerLabel(provider: string): string {
  if (provider.startsWith("gemini:")) return "Gemini AI";
  if (provider.startsWith("openai:")) return "OpenAI";
  return "Coach Offline";
}

function renderFormatted(text: string) {
  // Lightweight bold + newline rendering without external markdown dependency
  return text.split("\n").map((line, idx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={idx} className="coach-line">
        {parts.map((part, pIdx) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={pIdx}>{part.slice(2, -2)}</strong>
          ) : (
            <span key={pIdx}>{part}</span>
          )
        )}
      </p>
    );
  });
}

export function CoachChatPanel({ analysisId }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`${API}/api/v1/analyses/${analysisId}/coach/messages`, { headers: authHeaders() })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Không thể tải hội thoại HLV AI."))))
      .then((data) => {
        if (!active) return;
        const msgs = (data.messages || []) as ChatMessage[];
        setMessages(msgs);
        setQuickPrompts((data.quick_prompts || []) as string[]);
        if (msgs.length === 0) {
          // Auto-generate friendly initial summary once
          setSending(true);
          fetch(`${API}/api/v1/analyses/${analysisId}/coach/summary`, {
            method: "POST",
            headers: authHeaders(),
          })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Không thể tạo tóm tắt HLV AI."))))
            .then((sumData) => {
              if (!active) return;
              if (sumData.assistant_message) setMessages([sumData.assistant_message]);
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
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, sending]);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setInput("");
    try {
      const res = await fetch(`${API}/api/v1/analyses/${analysisId}/coach/chat`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ message: trimmed }),
      });
      if (!res.ok) throw new Error("HLV AI tạm thời không phản hồi được. Hãy thử lại.");
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        ...(data.user_message ? [data.user_message] : []),
        ...(data.assistant_message ? [data.assistant_message] : []),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể gửi câu hỏi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="coach-chat-card">
      <div className="coach-chat-head">
        <div>
          <div className="overline">TRỢ LÝ HLV AI AGENT</div>
          <h3>Hỏi đáp trực tiếp theo số đo của bạn</h3>
        </div>
        {messages.length > 0 && (
          <span className="coach-provider-pill">
            {providerLabel(messages[messages.length - 1].provider)}
          </span>
        )}
      </div>

      <div ref={listRef} className="coach-chat-list">
        {loading ? (
          <div className="coach-typing">Đang tải nhận xét từ HLV AI...</div>
        ) : messages.length === 0 && !sending ? (
          <div className="coach-typing">Hãy đặt câu hỏi hoặc chọn 1 gợi ý bên dưới để HLV AI giải thích buổi tập.</div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`coach-bubble ${msg.role}`}>
              <div className="coach-bubble-meta">
                <b>{msg.role === "assistant" ? "HLV AI" : "Bạn"}</b>
                {msg.role === "assistant" && <span>{providerLabel(msg.provider)}</span>}
              </div>
              <div className="coach-bubble-body">{renderFormatted(msg.content)}</div>
            </div>
          ))
        )}
        {sending && <div className="coach-typing">HLV AI đang đọc số đo JSON và trả lời...</div>}
      </div>

      {quickPrompts.length > 0 && (
        <div className="coach-quick-row">
          {quickPrompts.map((q) => (
            <button key={q} type="button" className="coach-quick-btn" disabled={sending} onClick={() => sendQuestion(q)}>
              {q}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="message error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}

      <form
        className="coach-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
      >
        <input
          type="text"
          className="text-input"
          placeholder="Hỏi HLV AI (VD: Tại sao rep 2 hơi nông?)..."
          value={input}
          disabled={sending}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="btn-solid" disabled={sending || !input.trim()}>
          Gửi
        </button>
      </form>
    </div>
  );
}
