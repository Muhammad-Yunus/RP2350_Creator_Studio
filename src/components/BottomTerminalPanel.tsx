import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Terminal, Trash2, Usb } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore.ts';

export const serialSession: {
  port: { readable?: ReadableStream<Uint8Array> | null; writable?: WritableStream<Uint8Array> | null; close?: () => Promise<void> } | null;
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
  writer: WritableStreamDefaultWriter<Uint8Array> | null;
  readLoopPromise: Promise<void> | null;
  closing: boolean;
} = {
  port: null,
  reader: null,
  writer: null,
  readLoopPromise: null,
  closing: false,
};

const BAUD_RATES = [9600, 57600, 115200, 230400, 921600];

export function BottomTerminalPanel() {
  const {
    bottomTab,
    systemLogs,
    serialLines,
    diagnostics,
    baudRate,
    autoScroll,
    serialConnected,
    bottomPanelCollapsed,
    bottomPanelHeight,
    setBottomTab,
    setBottomPanelCollapsed,
    setBottomPanelHeight,
    setBaudRate,
    setAutoScroll,
    clearLogs,
    addSerialLine,
    addSystemLog,
    selectNode,
  } = useStudioStore();

  const [cmdInput, setCmdInput] = useState('');
  const [lineEnding, setLineEnding] = useState<'crlf' | 'lf' | 'cr' | 'none'>('crlf');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [systemLogs, serialLines, bottomTab, autoScroll]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = cmdInput.trim();
    if (!text) return;
    const suffix = lineEnding === 'crlf' ? '\r\n' : lineEnding === 'lf' ? '\n' : lineEnding === 'cr' ? '\r' : '';
    addSerialLine('info', `> ${text}`, 'tx');
    setCmdInput('');

    if (serialConnected && serialSession.writer) {
      try {
        await serialSession.writer.write(new TextEncoder().encode(text + suffix));
      } catch (err) {
        addSerialLine('error', `TX failed: ${err instanceof Error ? err.message : 'Write error'}`, 'tx');
      }
    } else {
      addSystemLog('warn', 'Cannot transmit: no Pico 2 Web Serial port is open.', 'serial');
    }
  };

  const problemCount = diagnostics.length;

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = bottomPanelCollapsed ? 36 : bottomPanelHeight;
    if (bottomPanelCollapsed) setBottomPanelCollapsed(false);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startY - moveEvent.clientY;
      setBottomPanelHeight(startHeight + delta);
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <section
      style={{ height: bottomPanelCollapsed ? 36 : bottomPanelHeight }}
      className="relative bg-white border-t border-slate-200 flex flex-col shrink-0"
    >
      {/* Top edge resize handle */}
      <div
        onMouseDown={handleResizeMouseDown}
        onDoubleClick={() => setBottomPanelCollapsed(!bottomPanelCollapsed)}
        title="Drag to resize bottom panel (double-click to toggle)"
        className="absolute -top-[3px] left-0 right-0 h-[6px] cursor-row-resize z-20 hover:bg-[#C51A4A]/25 transition-colors"
      />

      <div className="h-[36px] px-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-white">
        <div className="flex items-center gap-1 h-full">
          <button
            type="button"
            onClick={() => {
              setBottomTab('log');
              if (bottomPanelCollapsed) setBottomPanelCollapsed(false);
            }}
            className={`h-full flex items-center gap-1.5 px-3 text-[11.5px] font-medium border-b-2 transition-colors cursor-pointer ${
              bottomTab === 'log'
                ? 'border-[#C51A4A] text-[#C51A4A] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>System Log</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBottomTab('serial');
              if (bottomPanelCollapsed) setBottomPanelCollapsed(false);
            }}
            className={`h-full flex items-center gap-1.5 px-3 text-[11.5px] font-medium border-b-2 transition-colors cursor-pointer ${
              bottomTab === 'serial'
                ? 'border-[#C51A4A] text-[#C51A4A] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Usb className="w-3.5 h-3.5" />
            <span>Serial Monitor</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBottomTab('problems');
              if (bottomPanelCollapsed) setBottomPanelCollapsed(false);
            }}
            className={`h-full flex items-center gap-1.5 px-3 text-[11.5px] font-medium border-b-2 transition-colors cursor-pointer tabular-nums ${
              bottomTab === 'problems'
                ? 'border-[#C51A4A] text-[#C51A4A] font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertTriangle className={`w-3.5 h-3.5 ${problemCount > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
            <span>Problems [{problemCount}]</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-[11px]">
          {bottomTab === 'serial' && (
            <select
              value={baudRate}
              onChange={(e) => setBaudRate(Number(e.target.value))}
              aria-label="Baud rate"
              className="font-mono text-[11px] bg-white border border-slate-200 rounded-[5px] px-2 py-0.5 text-slate-700 focus:outline-none focus:border-[#C51A4A]"
            >
              {BAUD_RATES.map((b) => (
                <option key={b} value={b}>
                  {b} baud
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={clearLogs}
            className="flex items-center gap-1 px-2 py-0.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-[5px] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>

          <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-[#C51A4A] w-3.5 h-3.5 rounded"
            />
            <span>Auto-scroll</span>
          </label>

          <button
            type="button"
            onClick={() => setBottomPanelCollapsed(!bottomPanelCollapsed)}
            title={bottomPanelCollapsed ? 'Expand bottom panel' : 'Collapse bottom panel'}
            aria-label={bottomPanelCollapsed ? 'Expand bottom panel' : 'Collapse bottom panel'}
            className="p-1 text-slate-500 hover:text-[#C51A4A] hover:bg-slate-100 rounded-[4px] cursor-pointer"
          >
            {bottomPanelCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {!bottomPanelCollapsed && (
      <>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 font-mono text-[11.5px] leading-relaxed bg-white">
        {bottomTab === 'log' && (
          <div className="space-y-0.5">
            {systemLogs.length === 0 ? (
              <div className="text-slate-400 italic">No log entries.</div>
            ) : (
              systemLogs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2">
                  <span className="text-slate-400 shrink-0 tabular-nums">{entry.ts}</span>
                  <span className="text-slate-400 shrink-0 w-[62px] truncate">[{entry.source}]</span>
                  <span
                    className={`whitespace-pre-wrap break-words min-w-0 ${
                      entry.level === 'error'
                        ? 'text-red-700'
                        : entry.level === 'warn'
                        ? 'text-amber-700'
                        : entry.level === 'success'
                        ? 'text-emerald-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {entry.text}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {bottomTab === 'serial' && (
          <div className="space-y-0.5">
            {serialLines.length === 0 ? (
              <div className="text-slate-400 italic">Awaiting serial output from Pico 2 USB CDC...</div>
            ) : (
              serialLines.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2">
                  <span className="text-slate-400 shrink-0 tabular-nums">{entry.ts}</span>
                  <span className="text-slate-400 shrink-0 w-[48px] truncate">[{entry.source}]</span>
                  <span
                    className={
                      entry.level === 'error'
                        ? 'text-red-700'
                        : entry.level === 'success'
                        ? 'text-emerald-700'
                        : 'text-slate-800'
                    }
                  >
                    {entry.text}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {bottomTab === 'problems' && (
          <div className="space-y-1">
            {diagnostics.length === 0 ? (
              <div className="flex items-center gap-2 text-emerald-700 font-sans text-[12px] py-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>No DRC errors or PIO assembly errors detected.</span>
              </div>
            ) : (
              diagnostics.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => d.nodeId && selectNode(d.nodeId)}
                  className="w-full text-left flex items-center gap-2 px-2 py-1 rounded-[4px] hover:bg-slate-50 cursor-pointer"
                >
                  <span
                    className={`font-semibold px-1.5 py-0.5 text-[10px] rounded-[3px] shrink-0 ${
                      d.severity === 'error'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {d.code}
                  </span>
                  <span className="text-slate-700 font-sans text-[12px]">{d.message}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {bottomTab === 'serial' && (
        <form onSubmit={handleSend} className="h-[44px] px-3 border-t border-slate-200 flex items-center gap-2 shrink-0 bg-white">
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            placeholder="Send serial command (connect Raspberry Pi Pico 2 via USB first)..."
            className="flex-1 h-[30px] px-3 text-[11.5px] font-mono bg-white border border-slate-200 rounded-[6px] focus:outline-none focus:border-[#C51A4A]"
          />
          <button
            type="submit"
            className="h-[30px] px-4 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[6px] cursor-pointer whitespace-nowrap shadow-xs"
          >
            Send
          </button>
          <select
            value={lineEnding}
            onChange={(e) => setLineEnding(e.target.value as 'crlf' | 'lf' | 'cr' | 'none')}
            aria-label="Line ending"
            className="h-[30px] px-2 text-[11.5px] bg-white border border-slate-200 rounded-[6px] text-slate-700"
          >
            <option value="crlf">NL &amp; CR</option>
            <option value="lf">LF</option>
            <option value="cr">CR</option>
            <option value="none">No line ending</option>
          </select>
        </form>
      )}
      </>
      )}
    </section>
  );
}
