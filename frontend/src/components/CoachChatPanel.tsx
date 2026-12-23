"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/auth";
import { CoachAvatar3D, type CoachAvatarState, type CoachMood } from "./CoachAvatar3D";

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

function inferMood(text: string): CoachMood {
  const low = text.toLowerCase();
  if (low.includes("hơi nông") || low.includes("đổ về trước") || low.includes("mỏi") || low.includes("cần sửa")) {
    return "caution";
  }
  if (low.includes("tốt") || low.includes("đạt") || low.includes("ổn định")) {
    return "positive";
  }
  return "neutral";
}

function renderFormatted(text: string) {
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

  // Smooth typewriter reveal for newest assistant message
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [streamLen, setStreamLen] = useState(0);
  const [isVoicing, setIsVoicing] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);

  // Stop speech on unmount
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
    apiFetch(`/api/v1/analyses/${analysisId}/coach/messages`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Không thể tải hội thoại HLV AI."))))
      .then((data) => {
        if (!active) return;
        const msgs = (data.messages || []) as ChatMessage[];
        setMessages(msgs);
        setQuickPrompts((data.quick_prompts || []) as string[]);
        if (msgs.length === 0) {
          setSending(true);
          apiFetch(`/api/v1/analyses/${analysisId}/coach/summary`, {
            method: "POST",
          })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Không thể tạo tóm tắt HLV AI."))))
            .then((sumData) => {
              if (!active) return;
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

  // Animate streaming text reveal smoothly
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
      setStreamLen((n) => Math.min(target.content.length, n + 7));
    }, 18);
    return () => clearTimeout(timer);
  }, [streamingId, streamLen, messages]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, sending, streamLen]);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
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
  const avatarMood: CoachMood = lastAssistant ? inferMood(lastAssistant.content) : "neutral";
  const provLabel = lastAssistant ? providerLabel(lastAssistant.provider) : "Gemini / OpenAI";

  async function regenerateSummary() {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/analyses/${analysisId}/coach/summary?force=true`, { method: "POST" });
      if (!res.ok) throw new Error("Không thể tạo lại tóm tắt.");
      const data = await res.json();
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
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -4 }}>
        <button type="button" className="v2-act-del" disabled={sending} onClick={regenerateSummary}>
          ↻ Phân tích lại tóm tắt
        </button>
      </div>

      <div ref={listRef} className="coach-chat-list">
        {loading ? (
          <div className="coach-typing">Đang tải nhận xét từ HLV AI 3D...</div>
        ) : messages.length === 0 && !sending ? (
          <div className="coach-typing">Chọn 1 gợi ý bên dưới hoặc đặt câu hỏi để HLV AI phân tích.</div>
        ) : (
          messages.map((msg) => {
            const displayContent =
              msg.id === streamingId ? msg.content.slice(0, streamLen) + "▌" : msg.content;
            return (
              <div key={msg.id} className={`coach-bubble ${msg.role}`}>
                <div className="coach-bubble-meta">
                  <b>{msg.role === "assistant" ? "HLV AI" : "Bạn"}</b>
                  {msg.role === "assistant" && <span>{providerLabel(msg.provider)}</span>}
                </div>
                <div className="coach-bubble-body">{renderFormatted(displayContent)}</div>
              </div>
            );
          })
        )}
        {sending && <div className="coach-typing">HLV AI 3D đang đọc số đo JSON và tổng hợp phản hồi...</div>}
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
        <div className="app-alert-error" style={{ marginTop: 4 }}>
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
          placeholder="Hỏi HLV AI (VD: Rep nào tốt nhất?)..."
          value={input}
          disabled={sending}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="app-btn-primary" disabled={sending || !input.trim()}>
          Gửi
        </button>
      </form>
    </div>
  );
}
