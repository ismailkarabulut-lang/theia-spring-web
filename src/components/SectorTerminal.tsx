import React, { useState, useRef, useEffect } from 'react';
import { NodeData, TerminalOutputItem, parseAndExecuteCommand } from '../utils/telemetry';
import { CockpitButton } from './CockpitButton';
import { Terminal as TerminalIcon, CornerDownLeft, Trash2, HelpCircle } from 'lucide-react';

interface SectorTerminalProps {
  nodes: NodeData[];
  onNodeAction?: (action: 'reboot' | 'isolate' | 'diag', nodeId: string) => void;
}

export const SectorTerminal: React.FC<SectorTerminalProps> = ({ nodes, onNodeAction }) => {
  const [inputVal, setInputVal] = useState('');
  const [history, setHistory] = useState<TerminalOutputItem[]>([
    {
      id: 'init-1',
      timestamp: '00:00:01',
      type: 'sys',
      text: 'COGNITIVE COCKPIT TELEMETRİ KONSOLU BAŞLATILDI [v2.4.9-PROD]',
    },
    {
      id: 'init-2',
      timestamp: '00:00:02',
      type: 'sys',
      text: "Tüm çekirdek aviyonik veri hatları hazır. Komut listesi için 'yardim' yazın.",
    },
  ]);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history]);

  const getTimeString = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  };

  const handleExecute = (rawCmd: string) => {
    const trimmed = rawCmd.trim();
    if (!trimmed) return;

    const time = getTimeString();

    // Append to command recall history
    setCommandHistory((prev) => [...prev, trimmed]);
    setHistoryIndex(-1);

    // User input item
    const inItem: TerminalOutputItem = {
      id: `in-${Date.now()}-${Math.random()}`,
      timestamp: time,
      type: 'in',
      text: trimmed,
    };

    const res = parseAndExecuteCommand(trimmed, nodes, onNodeAction);

    if (res.clearScreen) {
      setHistory([]);
      setInputVal('');
      return;
    }

    const outItems: TerminalOutputItem[] = res.outputLines.map((line, idx) => ({
      id: `out-${Date.now()}-${idx}`,
      timestamp: time,
      type: res.isError ? 'err' : 'out',
      text: line,
    }));

    setHistory((prev) => [...prev, inItem, ...outItems]);
    setInputVal('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleExecute(inputVal);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (commandHistory.length === 0) return;
      const nextIdx = historyIndex === -1 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIdx);
      setInputVal(commandHistory[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex === -1) return;
      if (historyIndex < commandHistory.length - 1) {
        const nextIdx = historyIndex + 1;
        setHistoryIndex(nextIdx);
        setInputVal(commandHistory[nextIdx]);
      } else {
        setHistoryIndex(-1);
        setInputVal('');
      }
    }
  };

  const quickCommands = [
    'yardim',
    'durum',
    'dugumler',
    'ping NODE-ALPHA',
    'teshis',
    'arindir',
    'temizle',
  ];

  return (
    <div className="space-y-4">
      {/* Header Eyebrow + Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="text-left">
          <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#4FA8D5] uppercase block">
            SEKTÖR 04 // OPERASYONEL UÇBİRİM
          </span>
          <h2 className="font-sans text-[20px] sm:text-[26px] font-bold text-white tracking-[-0.7px] leading-tight mt-0.5">
            Komut Konsolu & Telemetri Akışı
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <CockpitButton
            variant="secondary"
            size="sm"
            onClick={() => setHistory([])}
            icon={<Trash2 className="w-3.5 h-3.5 text-[#908DA9]" />}
          >
            TEMİZLE
          </CockpitButton>
          <CockpitButton
            variant="secondary"
            size="sm"
            onClick={() => handleExecute('yardim')}
            icon={<HelpCircle className="w-3.5 h-3.5 text-[#7C6EF5]" />}
          >
            KOMUTLAR
          </CockpitButton>
        </div>
      </div>

      {/* Quick Command Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none font-mono text-[11px]">
        <span className="text-[#908DA9] text-[10px] uppercase mr-1 shrink-0">HIZLI ÇALIŞTIR:</span>
        {quickCommands.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => handleExecute(cmd)}
            className="px-2.5 py-1 bg-white/[0.03] border border-white/10 hover:border-[#7C6EF5] hover:text-white text-[#c6bfff] rounded-[6px] shrink-0 transition-colors cursor-pointer text-[11px]"
          >
            $ {cmd}
          </button>
        ))}
      </div>

      {/* Terminal Display Container */}
      <div className="bg-black/40 border border-white/10 rounded-[13px] overflow-hidden flex flex-col h-[520px]">
        {/* Terminal Title Bar */}
        <div className="bg-white/[0.02] border-b border-white/10 px-4 py-2 flex items-center justify-between font-mono text-[11px]">
          <div className="flex items-center gap-2">
            <TerminalIcon className="w-4 h-4 text-[#7C6EF5]" />
            <span className="text-white font-semibold">COCKPIT_TTY_01</span>
            <span className="text-[#48465B]">// SSH PROTOKOLÜ 22/TCP</span>
          </div>
          <div className="flex items-center gap-2 text-[#908DA9] text-[10px]">
            <span>KODLAMA: UTF-8</span>
            <span className="w-2 h-2 rounded-full bg-[#2DD4BF] signal-glow-teal inline-block" />
          </div>
        </div>

        {/* Scrollable Terminal Output */}
        <div
          onClick={() => inputRef.current?.focus()}
          className="grow overflow-y-auto p-4 space-y-1.5 font-mono text-[12px] cursor-text select-text"
        >
          {history.map((item) => {
            if (item.type === 'in') {
              return (
                <div key={item.id} className="flex items-start gap-2 text-white">
                  <span className="text-[#908DA9] select-none text-[10px] pt-0.5">{item.timestamp}</span>
                  <span className="text-[#7C6EF5] font-bold select-none">&gt;</span>
                  <span className="font-semibold text-[#c6bfff]">{item.text}</span>
                </div>
              );
            }
            if (item.type === 'err') {
              return (
                <div key={item.id} className="flex items-start gap-2 text-[#E85D24]">
                  <span className="text-[#908DA9] select-none text-[10px] pt-0.5">{item.timestamp}</span>
                  <span className="text-[#E85D24] select-none">!</span>
                  <span>{item.text}</span>
                </div>
              );
            }
            if (item.type === 'sys') {
              return (
                <div key={item.id} className="flex items-start gap-2 text-[#2DD4BF]">
                  <span className="text-[#908DA9] select-none text-[10px] pt-0.5">{item.timestamp}</span>
                  <span className="text-[#2DD4BF] select-none">#</span>
                  <span>{item.text}</span>
                </div>
              );
            }
            return (
              <div key={item.id} className="flex items-start gap-2 text-[#e6e0f2]">
                <span className="text-[#48465B] select-none text-[10px] pt-0.5">{item.timestamp}</span>
                <span className="text-[#48465B] select-none">|</span>
                <span className="whitespace-pre-wrap">{item.text}</span>
              </div>
            );
          })}
          <div ref={terminalEndRef} />
        </div>

        {/* Terminal Input Bar adhering strictly to Input Field Specs:
            Background: rgba(255, 255, 255, 0.02)
            Border: 1px hairline border rgba(255, 255, 255, 0.10)
            Corner radius: 12px
            Padding: 8px 12px
            Typography: 12px JetBrains Mono with #FFFFFF entry text and #48465B placeholder text
            Focus: border to #7C6EF5 with no outer glow rings
        */}
        <div className="p-3 border-t border-white/10 bg-white/[0.01]">
          <div className="flex items-center gap-2 bg-white/[0.02] border border-white/10 focus-within:border-[#7C6EF5] rounded-[12px] px-3 py-2 transition-colors">
            <span className="font-mono text-[#7C6EF5] font-bold text-[13px] select-none">$</span>
            <input
              ref={inputRef}
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Komut girin (örn: 'durum', 'ping NODE-ALPHA', 'yardim')..."
              className="grow bg-transparent border-none outline-none font-mono text-[12px] text-white placeholder-[#48465B]"
              aria-label="Terminal komut girişi"
            />
            <button
              type="button"
              onClick={() => handleExecute(inputVal)}
              aria-label="Komutu çalıştır"
              className="px-2 py-1 rounded-[6px] bg-[#7C6EF5]/15 hover:bg-[#7C6EF5]/30 text-[#c6bfff] border border-[#7C6EF5]/30 font-mono text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>İŞLE</span>
              <CornerDownLeft className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
