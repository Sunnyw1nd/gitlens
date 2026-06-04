import React, { useState } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { prism } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { FileCode, Copy, Check } from 'lucide-react';

interface CodeViewerProps {
  code: string;
  filename: string;
  isLoading?: boolean;
}

export const CodeViewer: React.FC<CodeViewerProps> = ({ code, filename, isLoading }) => {
  const [copied, setCopied] = useState(false);

  const getLanguage = (filename: string) => {
    const ext = filename.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'js': return 'javascript';
      case 'jsx': return 'jsx';
      case 'ts': return 'typescript';
      case 'tsx': return 'tsx';
      case 'py': return 'python';
      case 'rb': return 'ruby';
      case 'go': return 'go';
      case 'rs': return 'rust';
      case 'java': return 'java';
      case 'cpp': return 'cpp';
      case 'c': return 'c';
      case 'html': return 'html';
      case 'css': return 'css';
      case 'json': return 'json';
      case 'md': return 'markdown';
      case 'yml':
      case 'yaml': return 'yaml';
      default: return 'text';
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-zinc-100 border-t-zinc-800 rounded-full animate-spin" />
          <p className="text-zinc-500 text-sm font-medium">正在加载代码...</p>
        </div>
      </div>
    );
  }

  if (!code && !isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-4 opacity-40">
          <FileCode size={48} className="text-zinc-400" />
          <p className="text-zinc-500 text-sm font-medium">选择一个文件以查看其内容</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-zinc-50 border-b border-zinc-100">
        <div className="flex items-center gap-2">
          <FileCode size={16} className="text-zinc-500" />
          <span className="text-xs text-zinc-600 font-mono truncate max-w-md">{filename}</span>
        </div>
        <button
          onClick={handleCopy}
          className="p-1.5 hover:bg-zinc-100 rounded-md transition-colors text-zinc-400 hover:text-zinc-600"
          title="复制代码"
        >
          {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
        </button>
      </div>
      <div className="flex-1 overflow-auto custom-scrollbar">
        <SyntaxHighlighter
          language={getLanguage(filename)}
          style={prism}
          customStyle={{
            margin: 0,
            padding: '1.5rem',
            fontSize: '13px',
            lineHeight: '1.6',
            background: 'transparent',
          }}
          showLineNumbers
          lineNumberStyle={{ minWidth: '3em', paddingRight: '1em', color: '#a1a1aa', textAlign: 'right' }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </div>
  );
};
