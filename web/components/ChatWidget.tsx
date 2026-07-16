"use client";

import { useEffect, useRef, useState } from "react";

type Line = { kind: "user" | "agent" | "tool" | "system"; text: string };
type ChatMessage = { role: "user" | "assistant"; content: any };

export default function ChatWidget({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [lines, setLines] = useState<Line[]>([
    { kind: "system", text: "Aviana Travel Assistant (Web). Same agent as the terminal CLI." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const outputRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [lines]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) return null;

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setLines((prev) => [...prev, { kind: "user", text: `You: ${text}` }]);
    setBusy(true);

    const nextMessages: ChatMessage[] = [...history, { role: "user", content: text }];

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages }),
      });
      const data = await res.json();

      if (!res.ok) {
        setLines((prev) => [...prev, { kind: "system", text: `Error: ${data.error ?? "request failed"}` }]);
        return;
      }

      const toolLines: Line[] = (data.toolLog ?? []).map((t: any) => ({
        kind: "tool" as const,
        text: `  → ${t.name}(${JSON.stringify(t.input)}): ${String(t.result).slice(0, 100)}...`,
      }));

      setHistory(data.messages ?? nextMessages);
      setLines((prev) => [...prev, ...toolLines, { kind: "agent", text: `Agent: ${data.reply}` }]);
    } catch {
      setLines((prev) => [...prev, { kind: "system", text: "Error: could not reach the agent." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="terminal-window">
      <div className="terminal-titlebar">
        <span className="terminal-dots">
          <span className="dot-red" />
          <span className="dot-yellow" />
          <span className="dot-green" />
        </span>
        <span>aviana-travel — agent-demo.py</span>
        <button className="terminal-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="terminal-output" ref={outputRef}>
        {lines.map((line, i) => (
          <div key={i} className={`line-${line.kind}`}>
            {line.text}
          </div>
        ))}
        {busy && <div className="line-tool">...</div>}
      </div>
      <div className="terminal-input-row">
        <span className="terminal-prompt">You:</span>
        <input
          ref={inputRef}
          className="terminal-input"
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
          placeholder="Ask about flights, hotels, weather, or policies..."
        />
      </div>
    </div>
  );
}
