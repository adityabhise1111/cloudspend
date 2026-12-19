import React, { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, MessageSquareText, Send, Sparkles, Trash2, X } from 'lucide-react';
import { extractApiErrorMessage, useApiClient } from '../config/api';
import type { ChatAssistantResult, ChatTurn } from '../types/api';

const QUICK_PROMPTS = [
  "What's my biggest spending concern?",
  'Which service costs the most?',
  'Am I over any budget?',
  'How does this period compare to last?',
];

export function FloatingChatWidget() {
  const api = useApiClient();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      content:
        'Hi! Ask me anything about your cloud spending, anomalies, budgets, projects, or environments.',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const chatMutation = useMutation({
    mutationFn: ({
      message,
      history,
    }: {
      message: string;
      history: Array<{ role: 'user' | 'assistant'; content: string }>;
    }) =>
      api.post<ChatAssistantResult>('/ai/chat', {
        message,
        history,
      }),
    onSuccess: (data) => {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply,
          provider: data.provider,
          usedFallback: data.usedFallback,
        },
      ]);
    },
    onError: (err) => {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Sorry, I could not process that right now: ${extractApiErrorMessage(err)}`,
          usedFallback: true,
        },
      ]);
    },
  });

  function sendMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || chatMutation.isPending) return;

    const history = messages
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    chatMutation.mutate({ message: trimmed, history });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  return (
    <div className="fixed right-5 bottom-5 z-50 flex flex-col items-end">
      {open && (
        <div className="mb-3 flex h-[480px] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-indigo-600 px-4 py-3 text-white dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              <div>
                <h3 className="text-sm font-semibold leading-none">CloudSpend Assistant</h3>
                <p className="mt-0.5 text-[11px] text-indigo-100">
                  Grounded in your MongoDB billing data
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setMessages([
                    {
                      role: 'assistant',
                      content:
                        'Chat cleared. Ask me anything about your cloud spending, anomalies, or budgets.',
                    },
                  ])
                }
                className="rounded-md p-1 text-indigo-100 hover:bg-indigo-500 hover:text-white"
                title="Clear chat"
                aria-label="Clear chat"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-indigo-100 hover:bg-indigo-500 hover:text-white"
                aria-label="Close assistant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3.5 dark:bg-slate-950">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-800 shadow-2xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.content}
                </div>
                {msg.role === 'assistant' && msg.provider && (
                  <span className="mt-1 px-1 text-[10px] text-slate-400">
                    {msg.usedFallback ? 'Deterministic Fallback' : msg.provider}
                  </span>
                )}
              </div>
            ))}

            {chatMutation.isPending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                <span>Analyzing your spend data...</span>
              </div>
            )}
          </div>

          {/* Quick Prompts */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={chatMutation.isPending}
                onClick={() => sendMessage(q)}
                className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about services, spikes, budgets..."
              disabled={chatMutation.isPending}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
            />
            <button
              type="submit"
              disabled={!input.trim() || chatMutation.isPending}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-12 items-center gap-2 rounded-full bg-indigo-600 px-4 text-sm font-medium text-white shadow-lg transition-transform hover:scale-105 hover:bg-indigo-700"
        aria-label="Toggle CloudSpend Assistant"
      >
        {open ? <X className="h-4 w-4" /> : <MessageSquareText className="h-4 w-4" />}
        <span>{open ? 'Close' : 'Ask AI'}</span>
      </button>
    </div>
  );
}
