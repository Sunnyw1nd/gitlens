import React, { useState } from 'react';
import { FileNode } from '../types';
import { ChevronRight, ChevronDown, File, Folder } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface FileTreeProps {
  nodes: FileNode[];
  onFileSelect: (node: FileNode) => void;
  selectedPath?: string;
  level?: number;
}

export const FileTree: React.FC<FileTreeProps> = ({ nodes, onFileSelect, selectedPath, level = 0 }) => {
  // Sort nodes: directories first, then files, both alphabetically
  const sortedNodes = [...nodes].sort((a, b) => {
    if (a.type === b.type) {
      return a.name.localeCompare(b.name);
    }
    return a.type === 'dir' ? -1 : 1;
  });

  return (
    <div className="flex flex-col">
      {sortedNodes.map((node) => (
        <TreeNode
          key={node.path}
          node={node}
          onFileSelect={onFileSelect}
          selectedPath={selectedPath}
          level={level}
        />
      ))}
    </div>
  );
};

interface TreeNodeProps {
  node: FileNode;
  onFileSelect: (node: FileNode) => void;
  selectedPath?: string;
  level: number;
}

const TreeNode: React.FC<TreeNodeProps> = ({ node, onFileSelect, selectedPath, level }) => {
  const [isOpen, setIsOpen] = useState(false);
  const isSelected = selectedPath === node.path;
  const isDir = node.type === 'dir';

  const handleClick = () => {
    if (isDir) {
      setIsOpen(!isOpen);
    } else {
      onFileSelect(node);
    }
  };

  return (
    <div>
      <div
        onClick={handleClick}
        className={cn(
          "flex items-center py-1 px-2 cursor-pointer hover:bg-zinc-100 transition-colors rounded-md group",
          isSelected && "bg-zinc-200 text-zinc-900 font-medium",
          !isSelected && "text-zinc-600"
        )}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
      >
        <span className="mr-1.5 text-zinc-400 group-hover:text-zinc-600 transition-colors">
          {isDir ? (
            isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />
          ) : (
            <div className="w-[14px]" />
          )}
        </span>
        <span className="mr-2">
          {isDir ? (
            <Folder size={16} className={cn("text-amber-400", isOpen && "fill-amber-400/20")} />
          ) : (
            <File size={16} className="text-zinc-400" />
          )}
        </span>
        <span className="text-sm truncate">{node.name}</span>
      </div>
      {isDir && isOpen && node.children && (
        <FileTree
          nodes={node.children}
          onFileSelect={onFileSelect}
          selectedPath={selectedPath}
          level={level + 1}
        />
      )}
    </div>
  );
};
