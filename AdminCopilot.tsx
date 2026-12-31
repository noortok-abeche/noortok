import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles, Send, Loader2, Bot, User, Trash2, TrendingUp,
  Users, Video, DollarSign, AlertTriangle, Code2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

const SUGGESTIONS = [
  { icon: TrendingUp, text: 'أعطني إحصائيات شاملة للمنصة', textEn: 'Give me full platform stats' },
  { icon: Users, text: 'كم عدد المستخدمين النشطين هذا الأسبوع؟', textEn: 'How many active users this week?' },
  { icon: Video, text: 'احذف الفيديوهات المخفية واعرض لي عددها', textEn: 'List all hidden videos' },
  { icon: DollarSign, text: 'ما هو إجمالي رصيد المحافظ؟', textEn: 'What is the total wallet balance?' },
  { icon: AlertTriangle, text: 'اعرض البلاغات المعلقة', textEn: 'Show pending reports' },
  { icon: Code2, text: 'اكتب استعلام SQL لأكثر 10 فيديوهات مشاهدة', textEn: 'Write SQL for top 10 most viewed videos' },
];

export function AdminCopilot() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError('');
    const userMsg: ChatMessage = { role: 'user', content: trimmed, timestamp: Date.now() };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const { data, error: rpcError } = await supabase.functions.invoke('admin-copilot', {
        body: {
          messages: newMessages.map((m) => ({ role: m.role, content: m.content })),
        },
      });

      if (rpcError) {
        setMessages((prev) => prev.slice(0, -1));
        const detail = `${rpcError.message ?? ''} ${JSON.stringify(rpcError ?? {})}`;
        const status = (rpcError as unknown as { status?: number }).status;
        // Server returns JSON { error: ... } — FunctionsClient exposes it via context/data
        const serverCode = (rpcError as unknown as { context?: unknown })?.context
          ? String((rpcError as unknown as { context: { error?: string } }).context?.error ?? '')
          : '';
        const code = serverCode || data?.error || '';
        if (status === 401 || code === 'auth_required' || detail.includes('auth_required') || detail.includes('401') || detail.includes('JWT')) {
          setError('انتهت الجلسة. أعد تسجيل الدخول ثم حاول مرة أخرى.');
        } else if (status === 403 || code === 'not_admin' || code === 'banned' || detail.includes('403')) {
          setError('هذه الواجهة مخصصة للمسؤولين فقط.');
        } else if (status === 503 || code === 'ai_not_configured' || detail.includes('503')) {
          setError('مساعد الذكاء الاصطناعي غير مُهيأ. تواصل مع مدير النظام.');
        } else if (status === 502 || code === 'ai_request_failed' || code === 'ai_no_response' || detail.includes('502')) {
          setError('خدمة الذكاء الاصطناعي غير متاحة حالياً. حاول مرة أخرى بعد قليل.');
        } else if (status === 429 || code === 'rate_limited' || detail.includes('429')) {
          setError('عدد كبير من الطلبات. انتظر لحظة ثم أعد المحاولة.');
        } else {
          setError('تعذر الاتصال بالمساعد. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.');
        }
        setLoading(false);
        return;
      }

      if (data?.error) {
        setError('حدث خطأ: ' + (data.detail ?? data.error));
        setLoading(false);
        return;
      }

      if (!data?.reply) {
        setError('لم أستطع توليد رد. حاول مرة أخرى.');
        setLoading(false);
        return;
      }

      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply, timestamp: Date.now() }]);
    } catch {
      setError('تعذر الاتصال بالمساعد. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.');
      setMessages((prev) => prev.slice(0, -1));
    }
    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const clearChat = () => {
    setMessages([]);
    setError('');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-130px)] sm:h-[calc(100vh-100px)]">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">مساعد الذكاء الاصطناعي</h2>
            <p className="text-white/40 text-sm">Admin AI Copilot — تحليل وإدارة المنصة</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            onClick={clearChat}
            className="px-3 py-2 rounded-xl bg-neutral-800 text-white/60 hover:text-white hover:bg-neutral-700 transition-colors text-sm flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            محادثة جديدة
          </button>
        )}
      </div>

      {/* Chat area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto space-y-4 bg-neutral-900/50 rounded-2xl border border-neutral-800 p-4 sm:p-6 no-scrollbar"
      >
        {messages.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-emerald-500/20 to-teal-600/10 flex items-center justify-center mb-4">
              <Sparkles className="w-8 h-8 text-emerald-400" />
            </div>
            <h3 className="text-white font-bold text-lg mb-2">مرحباً! أنا مساعدك الإداري الذكي</h3>
            <p className="text-white/40 text-sm max-w-md mb-6 leading-relaxed">
              يمكنني تحليل بيانات المنصة، البحث عن المستخدمين، إدارة المحتوى، كتابة استعلامات SQL، وتلخيص التقارير. ابدأ بأحد الاقتراحات أدناه أو اكتب سؤالك.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl w-full">
              {SUGGESTIONS.map((s, i) => (
                <button
                  key={i}
                  onClick={() => sendMessage(s.text)}
                  className="flex items-center gap-3 text-right bg-neutral-800 hover:bg-neutral-750 border border-neutral-700 rounded-xl px-4 py-3 transition-all active:scale-[0.98] group"
                >
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 flex items-center justify-center shrink-0 group-hover:bg-emerald-500/25 transition-colors">
                    <s.icon className="w-4.5 h-4.5 text-emerald-400" />
                  </div>
                  <span className="text-white/80 text-sm font-medium flex-1">{s.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <MessageBubble key={i} message={msg} />
        ))}

        {loading && (
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div className="bg-neutral-800 rounded-2xl rounded-tr-sm px-4 py-3 flex items-center gap-2">
              <span className="flex gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '300ms' }} />
              </span>
              <span className="text-white/50 text-sm">يفكر...</span>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-red-400 text-sm font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="mt-3 flex items-end gap-2">
        <div className="flex-1 relative">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="اكتب سؤالك أو طلبك... (Enter للإرسال، Shift+Enter لسطر جديد)"
            rows={1}
            className="w-full bg-neutral-800 text-white rounded-2xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30 resize-none max-h-32"
            dir="auto"
            style={{ minHeight: '50px' }}
            disabled={loading}
          />
        </div>
        <button
          onClick={() => sendMessage(input)}
          disabled={!input.trim() || loading}
          className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
        >
          {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message bubble with markdown rendering
// ---------------------------------------------------------------------------
function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="flex items-start gap-3 justify-end">
        <div className="bg-emerald-500 text-white rounded-2xl rounded-tl-sm px-4 py-3 max-w-[85%]">
          <p className="text-sm whitespace-pre-wrap leading-relaxed" dir="auto">{message.content}</p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-neutral-700 flex items-center justify-center shrink-0">
          <User className="w-5 h-5 text-white/70" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
        <Bot className="w-5 h-5 text-white" />
      </div>
      <div className="bg-neutral-800 rounded-2xl rounded-tr-sm px-4 py-3 max-w-[85%] overflow-x-auto">
        <FormattedContent content={message.content} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Simple markdown renderer (code blocks, tables, bold, lists, inline code)
// ---------------------------------------------------------------------------
function FormattedContent({ content }: { content: string }) {
  const blocks = parseMarkdown(content);
  return (
    <div className="text-sm text-white/90 leading-relaxed space-y-2" dir="auto">
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'code':
            return (
              <pre key={i} className="bg-neutral-950 rounded-xl border border-neutral-700 p-3 overflow-x-auto" dir="ltr">
                <code className="text-emerald-300 text-xs font-mono whitespace-pre">{block.content}</code>
              </pre>
            );
          case 'table':
            return <MarkdownTable key={i} rows={block.rows!} headers={block.headers!} />;
          case 'heading':
            return <p key={i} className="font-bold text-white text-base mt-2">{block.content}</p>;
          case 'list':
            return (
              <ul key={i} className="list-disc list-inside space-y-1 text-white/80">
                {block.items!.map((item, j) => (
                  <li key={j} className="text-sm" dir="auto"><InlineFormat text={item} /></li>
                ))}
              </ul>
            );
          default:
            return <p key={i} className="text-sm"><InlineFormat text={block.content} /></p>;
        }
      })}
    </div>
  );
}

type Block =
  | { type: 'text' | 'heading' | 'code'; content: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] };

function parseMarkdown(text: string): Block[] {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push({ type: 'code', content: codeLines.join('\n') });
      continue;
    }

    // Table (line with | and next line with |---|)
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s-:|-]+\|?\s*$/.test(lines[i + 1])) {
      const headers = line.split('|').map((h) => h.trim()).filter((h) => h !== '');
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        const row = lines[i].split('|').map((c) => c.trim()).filter((c) => c !== '');
        rows.push(row);
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Heading
    if (/^#{1,3}\s/.test(line.trim())) {
      blocks.push({ type: 'heading', content: line.replace(/^#+\s/, '').trim() });
      i++;
      continue;
    }

    // List
    if (/^\s*[-*]\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s/, '').trim());
        i++;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    // Numbered list
    if (/^\s*\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s/, '').trim());
        i++;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    // Empty line — skip
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Regular text — accumulate consecutive non-empty lines
    const textLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,3}\s/.test(lines[i].trim()) &&
      !/^\s*[-*]\s/.test(lines[i]) &&
      !/^\s*\d+\.\s/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s-:|-]+\|?\s*$/.test(lines[i + 1]))
    ) {
      textLines.push(lines[i]);
      i++;
    }
    if (textLines.length > 0) {
      blocks.push({ type: 'text', content: textLines.join('\n') });
    } else {
      i++; // safety
    }
  }

  return blocks;
}

function InlineFormat({ text }: { text: string }) {
  // Handle **bold**, *italic*, `code`
  const parts: React.ReactNode[] = [];
  let remaining = text;
  let key = 0;

  while (remaining.length > 0) {
    // Bold
    const boldMatch = remaining.match(/\*\*(.+?)\*\*/);
    const codeMatch = remaining.match(/`([^`]+)`/);

    const matches = [
      boldMatch ? { type: 'bold', match: boldMatch, index: boldMatch.index! } : null,
      codeMatch ? { type: 'code', match: codeMatch, index: codeMatch.index! } : null,
    ].filter(Boolean) as { type: string; match: RegExpMatchArray; index: number }[];

    if (matches.length === 0) {
      parts.push(<span key={key++}>{remaining}</span>);
      break;
    }

    matches.sort((a, b) => a.index - b.index);
    const first = matches[0];

    if (first.index > 0) {
      parts.push(<span key={key++}>{remaining.slice(0, first.index)}</span>);
    }

    if (first.type === 'bold') {
      parts.push(<strong key={key++} className="font-bold text-white">{first.match[1]}</strong>);
    } else if (first.type === 'code') {
      parts.push(<code key={key++} className="bg-neutral-700 text-emerald-300 px-1.5 py-0.5 rounded text-xs font-mono" dir="ltr">{first.match[1]}</code>);
    }

    remaining = remaining.slice(first.index + first.match[0].length);
  }

  return <>{parts}</>;
}

function MarkdownTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto my-2">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-neutral-600">
            {headers.map((h, i) => (
              <th key={i} className="text-right px-3 py-2 font-bold text-white whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-neutral-700/50">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2 text-white/70 whitespace-nowrap" dir="auto">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
