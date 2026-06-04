import type {
  CallGraphNode,
  FileNode,
  LogEntry,
  ProjectHistoryRecord,
  RepoAnalysis,
  RepoInfo,
} from '../types';

const HISTORY_KEY = 'gitlens_project_history';
const CURRENT_PROJECT_KEY = 'gitlens_current_project_id';
const HISTORY_LIMIT = 20;

type SnapshotPayload = {
  id?: string | null;
  repoUrl: string;
  repoInfo: RepoInfo;
  analysis: RepoAnalysis | null;
  fileTree: FileNode[];
  logs: LogEntry[];
  callGraphData: CallGraphNode | null;
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

function flattenFiles(nodes: FileNode[]): string[] {
  const files: string[] = [];

  const walk = (items: FileNode[]) => {
    items.forEach((item) => {
      if (item.type === 'file') {
        files.push(item.path);
        return;
      }

      if (item.children) {
        walk(item.children);
      }
    });
  };

  walk(nodes);
  return files;
}

function formatJsonBlock(value: unknown) {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n');
}

function formatCallGraph(node: CallGraphNode | null, depth = 0): string[] {
  if (!node) {
    return ['- 暂无调用链数据'];
  }

  const indent = '  '.repeat(depth);
  const recommendation = node.drillDownRecommendation === undefined ? '' : ` | drillDown=${node.drillDownRecommendation}`;
  const libraryFlag = node.isLibrary ? ' | library' : '';
  const moduleFlag = node.moduleName ? ` | module=${node.moduleName}` : '';
  const currentLine = `${indent}- ${node.name} (${node.file})${recommendation}${libraryFlag}${moduleFlag}: ${node.description}`;
  const childLines = (node.children ?? []).flatMap((child) => formatCallGraph(child, depth + 1));
  return [currentLine, ...childLines];
}

export function buildEngineeringMarkdown(payload: SnapshotPayload): string {
  const fileList = flattenFiles(payload.fileTree);
  const techStack = payload.analysis?.techStack.length ? payload.analysis.techStack.join('、') : '未识别';
  const entryPoints = payload.analysis?.entryPoints.length
    ? payload.analysis.entryPoints.map((entry) => `- ${entry.path}: ${entry.explanation}`).join('\n')
    : '- 暂无入口分析';
  const verifiedEntryPoint = payload.analysis?.verifiedEntryPoint
    ? `- ${payload.analysis.verifiedEntryPoint.path}: ${payload.analysis.verifiedEntryPoint.reason}`
    : '- 暂未确认主入口';
  const logLines = payload.logs.length > 0
    ? payload.logs
        .map(
          (log) =>
            `- [${log.timestamp}] [${log.type}] ${log.message}${log.details ? `\n${formatJsonBlock(log.details)}` : ''}`,
        )
        .join('\n')
    : '- 暂无日志';
  const moduleLines = payload.analysis?.modules?.length
    ? payload.analysis.modules.map((module) => {
        const functions = module.functionNames.length > 0 ? module.functionNames.join('、') : '无';
        return `- ${module.name} [${module.color}]: ${module.description}\n  - 函数节点: ${functions}`;
      }).join('\n')
    : '- 暂无模块分析结果';

  return [
    `# ${payload.repoInfo.repo} 项目分析工程文件`,
    '',
    '## 项目地址',
    payload.repoUrl,
    '',
    '## 基本信息',
    `- 项目名称: ${payload.repoInfo.repo}`,
    `- 仓库所有者: ${payload.repoInfo.owner}`,
    `- 分支: ${payload.repoInfo.branch}`,
    `- 编程语言: ${payload.analysis?.primaryLanguage || '未识别'}`,
    `- 技术栈: ${techStack}`,
    `- 文件总数: ${fileList.length}`,
    '',
    '## 项目摘要',
    payload.analysis?.summary || '暂无摘要',
    '',
    '## 候选入口文件',
    entryPoints,
    '',
    '## 已验证主入口',
    verifiedEntryPoint,
    '',
    '## 功能模块划分',
    moduleLines,
    '',
    '## 文件列表',
    ...(fileList.length > 0 ? fileList.map((file) => `- ${file}`) : ['- 暂无文件列表']),
    '',
    '## 完整调用链',
    ...formatCallGraph(payload.callGraphData),
    '',
    '## Agent 工作日志',
    logLines,
  ].join('\n');
}

export function getProjectHistory(): ProjectHistoryRecord[] {
  return safeRead<ProjectHistoryRecord[]>(HISTORY_KEY, []);
}

export function setCurrentProjectId(id: string | null) {
  if (!id) {
    localStorage.removeItem(CURRENT_PROJECT_KEY);
    return;
  }

  localStorage.setItem(CURRENT_PROJECT_KEY, id);
}

export function getCurrentProjectId(): string | null {
  return localStorage.getItem(CURRENT_PROJECT_KEY);
}

export function upsertProjectHistory(payload: SnapshotPayload): ProjectHistoryRecord {
  const history = getProjectHistory();
  const now = new Date().toISOString();
  const existing = history.find((item) => item.id === payload.id || item.repoUrl === payload.repoUrl);

  const record: ProjectHistoryRecord = {
    id: existing?.id || payload.id || `${payload.repoInfo.owner}/${payload.repoInfo.repo}`,
    repoUrl: payload.repoUrl,
    repoInfo: payload.repoInfo,
    analysis: payload.analysis,
    fileTree: payload.fileTree,
    logs: payload.logs,
    callGraphData: payload.callGraphData,
    engineeringFile: {
      markdown: buildEngineeringMarkdown(payload),
      generatedAt: now,
    },
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  const nextHistory = [record, ...history.filter((item) => item.id !== record.id)].slice(0, HISTORY_LIMIT);
  safeWrite(HISTORY_KEY, nextHistory);
  setCurrentProjectId(record.id);
  return record;
}

export function removeProjectHistory(id: string) {
  const history = getProjectHistory().filter((item) => item.id !== id);
  safeWrite(HISTORY_KEY, history);

  if (getCurrentProjectId() === id) {
    setCurrentProjectId(history[0]?.id || null);
  }
}
