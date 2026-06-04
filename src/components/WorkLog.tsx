import React, { useState, useEffect } from 'react';
import { LogEntry, WorkflowStatus } from '../types';
import { ChevronDown, ChevronRight, Terminal, CheckCircle2, AlertCircle, Info, FileJson, Maximize2, X, LoaderCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface WorkLogProps {
  logs: LogEntry[];
  workflowStatus: WorkflowStatus;
}

export const WorkLog: React.FC<WorkLogProps> = ({ logs, workflowStatus }) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const container = document.getElementById('log-container');
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [logs, isExpanded]);

  const workflowMeta = {
    idle: {
      label: '待开始',
      className: 'bg-zinc-100 text-zinc-500',
      icon: <Info size={12} />,
    },
    working: {
      label: '工作中',
      className: 'bg-blue-50 text-blue-700',
      icon: <LoaderCircle size={12} className="animate-spin" />,
    },
    completed: {
      label: '已结束',
      className: 'bg-emerald-50 text-emerald-700',
      icon: <CheckCircle2 size={12} />,
    },
    error: {
      label: '异常结束',
      className: 'bg-red-50 text-red-700',
      icon: <AlertCircle size={12} />,
    },
  }[workflowStatus];

  const renderLogs = (isModal = false) => (
    <div className={`${isModal ? 'p-6' : 'p-2'} space-y-1`}>
      {logs.length === 0 ? (
        <div className="py-4 text-center text-[10px] text-zinc-400 italic">
          暂无工作日志
        </div>
      ) : (
        logs.map((log) => <LogItem key={log.id} log={log} isModal={isModal} />)
      )}
    </div>
  );

  return (
    <>
      <div className="border-b border-zinc-100 bg-white overflow-hidden flex flex-col h-full">
        <div className="flex items-center justify-between px-4 py-2 hover:bg-zinc-50 transition-colors shrink-0 group gap-2">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-2 flex-1 text-left min-w-0"
          >
            <Terminal size={14} className="text-zinc-400" />
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">AI 日志</span>
            <span className="px-1.5 py-0.5 bg-zinc-100 text-zinc-500 rounded-full text-[9px] font-medium">
              {logs.length}
            </span>
            {isExpanded ? <ChevronDown size={14} className="text-zinc-400" /> : <ChevronRight size={14} className="text-zinc-400" />}
          </button>

          <div className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium ${workflowMeta.className}`}>
            {workflowMeta.icon}
            <span>{workflowMeta.label}</span>
          </div>

          <button
            onClick={() => setIsMaximized(true)}
            className="p-1 hover:bg-zinc-200 rounded text-zinc-400 hover:text-zinc-600 transition-colors"
            title="全屏显示"
          >
            <Maximize2 size={12} />
          </button>
        </div>

        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ height: 0 }}
              animate={{ height: 'auto' }}
              exit={{ height: 0 }}
              id="log-container"
              className="overflow-y-auto custom-scrollbar flex-1"
            >
              {renderLogs()}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {isMaximized && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-8"
            onClick={() => setIsMaximized(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-full flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 bg-zinc-100 rounded-lg">
                    <Terminal size={20} className="text-zinc-600" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-zinc-900">AI 日志详情</h2>
                    <p className="text-xs text-zinc-500">记录当前工作流的关键步骤、状态变化和 AI 交互数据。</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ${workflowMeta.className}`}>
                    {workflowMeta.icon}
                    <span>当前状态: {workflowMeta.label}</span>
                  </div>
                  <button
                    onClick={() => setIsMaximized(false)}
                    className="p-2 hover:bg-zinc-100 rounded-full text-zinc-400 hover:text-zinc-600 transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar bg-zinc-50/50">
                {renderLogs(true)}
              </div>

              <div className="px-6 py-3 border-t border-zinc-100 bg-white flex justify-between items-center">
                <span className="text-xs text-zinc-400">共计 {logs.length} 条记录</span>
                <button
                  onClick={() => setIsMaximized(false)}
                  className="px-4 py-2 bg-zinc-900 text-white rounded-lg text-sm font-medium hover:bg-zinc-800 transition-colors"
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

const LogItem: React.FC<{ log: LogEntry; isModal?: boolean }> = ({ log, isModal }) => {
  const [showDetails, setShowDetails] = useState(false);

  const getIcon = () => {
    switch (log.type) {
      case 'success':
        return <CheckCircle2 size={isModal ? 16 : 12} className="text-emerald-500" />;
      case 'error':
        return <AlertCircle size={isModal ? 16 : 12} className="text-red-500" />;
      case 'warning':
        return <AlertCircle size={isModal ? 16 : 12} className="text-amber-500" />;
      default:
        return <Info size={isModal ? 16 : 12} className="text-blue-500" />;
    }
  };

  const truncateString = (str: string, limit: number = 500) => {
    if (typeof str !== 'string') return str;
    if (str.length <= limit) return str;
    const remaining = new TextEncoder().encode(str.substring(limit)).length;
    return `${str.substring(0, limit)}... [后续还有 ${remaining} 字节]`;
  };

  const processDetails = (obj: any): any => {
    if (Array.isArray(obj)) {
      return obj.map((item) => processDetails(item));
    }
    if (obj !== null && typeof obj === 'object') {
      const newObj: any = {};
      for (const key in obj) {
        newObj[key] = processDetails(obj[key]);
      }
      return newObj;
    }
    if (typeof obj === 'string') {
      return truncateString(obj);
    }
    return obj;
  };

  return (
    <div className="group">
      <div
        className={`flex items-start gap-2 rounded hover:bg-zinc-100/50 transition-colors cursor-default ${isModal ? 'p-3 hover:bg-white hover:shadow-sm border border-transparent hover:border-zinc-200' : 'p-1.5'}`}
        onClick={() => log.details && setShowDetails(!showDetails)}
      >
        <div className={`${isModal ? 'mt-1' : 'mt-0.5'} shrink-0`}>{getIcon()}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className={`${isModal ? 'text-sm' : 'text-[11px]'} text-zinc-700 leading-tight`}>{log.message}</span>
            <div className="flex items-center gap-2 shrink-0">
              {log.details && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 bg-zinc-100 rounded text-[9px] text-zinc-500 font-medium">
                  <FileJson size={10} />
                  <span>JSON</span>
                </div>
              )}
              <span className={`${isModal ? 'text-[11px]' : 'text-[9px]'} text-zinc-300 font-mono`}>{log.timestamp}</span>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showDetails && log.details && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            className={`bg-zinc-900 rounded-xl overflow-x-auto custom-scrollbar border border-zinc-800 shadow-inner ${isModal ? 'mx-8 mb-4 p-6' : 'mx-2 mb-2 p-3'}`}
          >
            <pre className={`${isModal ? 'text-xs' : 'text-[10px]'} text-zinc-400 font-mono leading-relaxed`}>
              {JSON.stringify(processDetails(log.details), null, 2)}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
