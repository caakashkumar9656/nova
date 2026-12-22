import { X, Trash2 } from "lucide-react";
import { motion } from "framer-motion";
import type { ChatMessage } from "../types/nova";

interface TranscriptDrawerProps {
  messages: ChatMessage[];
  onClose: () => void;
  onClearHistory: () => void;
}

export function TranscriptDrawer({
  messages,
  onClose,
  onClearHistory,
}: TranscriptDrawerProps) {
  return (
    <motion.div
      role="dialog"
      aria-label="Conversation history"
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 14, scale: 0.98 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="nova-glass fixed bottom-24 left-1/2 z-40 flex max-h-[58vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-xl"
    >
      <div className="flex items-center justify-between border-b border-[#00f0ff]/18 px-5 py-3">
        <h2
          className="text-sm font-semibold tracking-wider text-[#e6f7ff]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Conversation Log
        </h2>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-[#7da6bd] transition-colors hover:bg-[#00f0ff]/10 hover:text-[#e6f7ff]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conversation log"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#7da6bd] transition-colors hover:bg-[#00f0ff]/10 hover:text-[#00f0ff]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="nova-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#7da6bd]">
            No commands recorded in this session yet.
          </p>
        ) : (
          messages.map((msg, idx) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: Math.min(idx * 0.025, 0.2) }}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div className="mb-1 flex items-center gap-2 text-[11px] text-[#6d94aa]">
                <span>{msg.role === "user" ? "C.A. Akash Kumar" : "N.O.V.A."}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{msg.timestamp}</span>
                {msg.cardsCount ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{msg.cardsCount} links</span>
                  </>
                ) : null}
              </div>
              <p
                className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "border border-[#00f0ff]/35 bg-[#00f0ff]/12 text-[#e6f7ff]"
                    : "border border-[#00f0ff]/15 bg-[#051424]/85 text-[#d4edf9]"
                }`}
              >
                {msg.text}
              </p>
            </motion.div>
          ))
        )}
      </div>
    </motion.div>
  );
}
