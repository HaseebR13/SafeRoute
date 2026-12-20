import React, { useCallback, useEffect, useState } from 'react';
import {
  ChatBubbleLeftRightIcon,
  PaperAirplaneIcon,
  XMarkIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';
import { dataApi, Alert, EmptyState, formatTime } from '../../shared/index.js';

/**
 * Dispatcher Assistant drawer wired strictly to backend chat endpoints
 * (/api/chat, /api/chat/{id}/confirm, /api/chat/{id}/cancel).
 * No local parser — falls back cleanly to the standard incident form on error.
 */
export function ChatbotPanel({ open, onClose, onIncidentCreated }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await dataApi.getChat();
      setMessages(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(
        err.message ||
          'Assistant service is unavailable. Please use the standard incident registration form.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) loadHistory();
  }, [open, loadHistory]);

  if (!open) return null;

  async function handleSend(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setError('');
    try {
      await dataApi.sendChat(text);
      setDraft('');
      await loadHistory();
    } catch (err) {
      setError(
        `${err.message} You can continue registering incidents using the standard form.`,
      );
    } finally {
      setSending(false);
    }
  }

  async function handleDecision(proposalId, confirm) {
    setError('');
    try {
      if (confirm) await dataApi.confirmChat(proposalId);
      else await dataApi.cancelChat(proposalId);
      await loadHistory();
      if (confirm) onIncidentCreated?.();
    } catch (err) {
      setError(err.message || 'Unable to process this request.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[1px]"
      role="dialog"
      aria-label="Dispatch Assistant"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E2E8F0] bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1D4ED8]/10 text-[#1D4ED8]">
              <ChatBubbleLeftRightIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Dispatch Assistant</h2>
              <p className="text-[11px] text-slate-500">Drafts require confirmation before saving</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8FAFC] p-4">
          <Alert tone="warning" message={error} />

          {loading ? (
            <p className="py-6 text-center text-xs text-slate-500">Loading conversation…</p>
          ) : messages.length === 0 ? (
            <EmptyState
              title="No messages yet"
              description="Ask about an active incident or draft a new emergency call. If unavailable, use the standard registration form."
            />
          ) : (
            messages.map((m, idx) => {
              const isUser = String(m.sender || '').toLowerCase() === 'user';
              return (
                <div
                  key={`${m.at || idx}-${idx}`}
                  className={`rounded-xl px-3.5 py-2.5 text-sm shadow-2xs ${
                    isUser
                      ? 'ml-8 bg-[#1D4ED8] text-white'
                      : 'mr-4 border border-[#E2E8F0] bg-white text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  <div
                    className={`mt-1.5 flex items-center justify-between text-[10px] ${
                      isUser ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    <span>{isUser ? 'You' : 'SafeRoute Assistant'}</span>
                    {m.at && <span>{formatTime(m.at)} PKT</span>}
                  </div>

                  {m.proposalId && (
                    <div className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-slate-800">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold">Proposed action</span>
                        <span className="uppercase tracking-wide text-slate-500">
                          {m.proposalStatus || 'Pending'}
                        </span>
                      </div>
                      {m.expiresAt && (
                        <p className="mt-1 text-[10px] text-slate-500">
                          Expires {formatTime(m.expiresAt)} PKT
                        </p>
                      )}
                      {(!m.proposalStatus || m.proposalStatus.toLowerCase() === 'pending') && (
                        <div className="mt-2.5 flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleDecision(m.proposalId, true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckIcon className="h-3.5 w-3.5" />
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(m.proposalId, false)}
                            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSend} className="border-t border-[#E2E8F0] bg-white p-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about a case or draft an incident…"
              className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
              aria-label="Message dispatch assistant"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center justify-center rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-white hover:bg-[#1E40AF] disabled:opacity-60"
              aria-label="Send message"
            >
              <PaperAirplaneIcon className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Standard incident registration remains available if the assistant is offline.
          </p>
        </form>
      </div>
    </div>
  );
}
