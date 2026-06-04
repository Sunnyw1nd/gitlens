import { useState, useCallback, useEffect, type MouseEvent, type KeyboardEvent } from 'react';
import {
  Search,
  Github,
  Layout as LayoutIcon,
  ChevronLeft,
  AlertCircle,
  ExternalLink,
  GripVertical,
  Cpu,
  Code2,
  Rocket,
  Info,
  Check,
  Network,
  History,
  FileText,
  Copy,
  Layers3,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { parseGitHubUrl, fetchFullTree, fetchFileContent } from './services/github';
import { analyzeRepository, verifyEntryPoint, identifySubFunctions, analyzeFunctionModules } from './services/ai';
import { findFunctionDefinition, extractFunctionSnippet } from './services/codeSearch';
import {
  FileNode,
  RepoInfo,
  RepoAnalysis,
  LogEntry,
  CallGraphNode,
  ProjectHistoryRecord,
  FunctionModule,
  WorkflowStatus,
} from './types';
import { FileTree } from './components/FileTree';
import { CodeViewer } from './components/CodeViewer';
import { WorkLog } from './components/WorkLog';
import { CallGraph } from './components/CallGraph';
import {
  getCurrentProjectId,
  getProjectHistory,
  removeProjectHistory,
  upsertProjectHistory,
} from './services/projectHistory';
import axios from 'axios';

type View = 'home' | 'analysis';

const CURRENT_STATE_KEYS = [
  'gitlens_view',
  'gitlens_url',
  'gitlens_repoInfo',
  'gitlens_fileTree',
  'gitlens_analysis',
  'gitlens_logs',
  'gitlens_callGraphData',
  'gitlens_showAnalysis',
  'gitlens_showFileTree',
  'gitlens_showCode',
  'gitlens_showCallGraph',
];

const ResizeHandle = () => (
  <Separator className="w-1.5 hover:w-1.5 group relative flex items-center justify-center bg-zinc-100 hover:bg-zinc-200 transition-all">
    <div className="absolute inset-y-0 w-px bg-zinc-200 group-hover:bg-zinc-300" />
    <div className="z-10 bg-white border border-zinc-200 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
      <GripVertical size={10} className="text-zinc-400" />
    </div>
  </Separator>
);

const ResizeHandleVertical = () => (
  <Separator className="h-1.5 hover:h-1.5 group relative flex items-center justify-center bg-zinc-100 hover:bg-zinc-200 transition-all">
    <div className="absolute inset-x-0 h-px bg-zinc-200 group-hover:bg-zinc-300" />
    <div className="z-10 bg-white border border-zinc-200 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm rotate-90">
      <GripVertical size={10} className="text-zinc-400" />
    </div>
  </Separator>
);

function getInitialState<T>(key: string, defaultValue: T): T {
  const saved = localStorage.getItem(key);
  if (!saved) return defaultValue;

  try {
    return JSON.parse(saved) as T;
  } catch {
    return defaultValue;
  }
}

const getRepoUrl = (info: RepoInfo | null) => (info ? `https://github.com/${info.owner}/${info.repo}` : '');

const formatTime = (value: string) => {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
};

const countFiles = (nodes: FileNode[]) => {
  let total = 0;

  const walk = (items: FileNode[]) => {
    items.forEach((item) => {
      if (item.type === 'file') {
        total += 1;
        return;
      }

      if (item.children) {
        walk(item.children);
      }
    });
  };

  walk(nodes);
  return total;
};

const flattenCallGraphNodes = (node: CallGraphNode | null): CallGraphNode[] => {
  if (!node) return [];
  return [node, ...(node.children ?? []).flatMap((child) => flattenCallGraphNodes(child))];
};

const assignModulesToCallGraph = (
  node: CallGraphNode,
  modules: FunctionModule[],
  lookup: Map<string, FunctionModule>,
): CallGraphNode => {
  const module = lookup.get(node.name) ?? modules.find((item) => item.functionNames.includes(node.name));
  return {
    ...node,
    moduleId: module?.id,
    moduleName: module?.name,
    moduleColor: module?.color,
    children: node.children?.map((child) => assignModulesToCallGraph(child, modules, lookup)),
  };
};

export default function App() {
  const [view, setView] = useState<View>(() => getInitialState('gitlens_view', 'home'));
  const [url, setUrl] = useState(() => getInitialState('gitlens_url', ''));
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [repoInfo, setRepoInfo] = useState<RepoInfo | null>(() => getInitialState('gitlens_repoInfo', null));
  const [fileTree, setFileTree] = useState<FileNode[]>(() => getInitialState('gitlens_fileTree', []));
  const [selectedFile, setSelectedFile] = useState<FileNode | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [isContentLoading, setIsContentLoading] = useState(false);
  const [analysis, setAnalysis] = useState<RepoAnalysis | null>(() => getInitialState('gitlens_analysis', null));
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>(() => getInitialState('gitlens_logs', []));
  const [callGraphData, setCallGraphData] = useState<CallGraphNode | null>(() => getInitialState('gitlens_callGraphData', null));
  const [historyRecords, setHistoryRecords] = useState<ProjectHistoryRecord[]>(() => getProjectHistory());
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(() => getCurrentProjectId());
  const [copySuccess, setCopySuccess] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>(() =>
    getInitialState('gitlens_analysis', null) ? 'completed' : 'idle',
  );

  const [showAnalysis, setShowAnalysis] = useState(() => getInitialState('gitlens_showAnalysis', true));
  const [showFileTree, setShowFileTree] = useState(() => getInitialState('gitlens_showFileTree', true));
  const [showCode, setShowCode] = useState(() => getInitialState('gitlens_showCode', true));
  const [showCallGraph, setShowCallGraph] = useState(() => getInitialState('gitlens_showCallGraph', true));

  useEffect(() => {
    localStorage.setItem('gitlens_view', JSON.stringify(view));
    localStorage.setItem('gitlens_url', JSON.stringify(url));
    localStorage.setItem('gitlens_repoInfo', JSON.stringify(repoInfo));
    localStorage.setItem('gitlens_fileTree', JSON.stringify(fileTree));
    localStorage.setItem('gitlens_analysis', JSON.stringify(analysis));
    localStorage.setItem('gitlens_logs', JSON.stringify(logs));
    localStorage.setItem('gitlens_callGraphData', JSON.stringify(callGraphData));
    localStorage.setItem('gitlens_showAnalysis', JSON.stringify(showAnalysis));
    localStorage.setItem('gitlens_showFileTree', JSON.stringify(showFileTree));
    localStorage.setItem('gitlens_showCode', JSON.stringify(showCode));
    localStorage.setItem('gitlens_showCallGraph', JSON.stringify(showCallGraph));
  }, [view, url, repoInfo, fileTree, analysis, logs, callGraphData, showAnalysis, showFileTree, showCode, showCallGraph]);

  useEffect(() => {
    if (!repoInfo) return;

    const record = upsertProjectHistory({
      id: currentProjectId,
      repoUrl: url || getRepoUrl(repoInfo),
      repoInfo,
      analysis,
      fileTree,
      logs,
      callGraphData,
    });

    setCurrentProjectId(record.id);
    setHistoryRecords(getProjectHistory());
  }, [repoInfo, url, analysis, fileTree, logs, callGraphData, currentProjectId]);

  useEffect(() => {
    if (!copySuccess) return;

    const timer = window.setTimeout(() => setCopySuccess(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copySuccess]);

  const maxRecursionDepth = parseInt(import.meta.env.VITE_MAX_RECURSION_DEPTH || '2', 10);
  const currentProject = historyRecords.find((record) => record.id === currentProjectId) || null;
  const engineeringMarkdown = currentProject?.engineeringFile.markdown || '';
  const totalFiles = countFiles(fileTree);
  const modules = analysis?.modules || [];

  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info', details?: any) => {
    const newLog: LogEntry = {
      id: Math.random().toString(36).substring(7),
      timestamp: new Date().toLocaleTimeString(),
      type,
      message,
      details,
    };
    setLogs((prev) => [...prev, newLog].slice(-100));
  }, []);

  const clearCurrentWorkspace = useCallback(() => {
    CURRENT_STATE_KEYS.forEach((key) => localStorage.removeItem(key));
  }, []);

  const loadHistoryRecord = useCallback((record: ProjectHistoryRecord) => {
    setCurrentProjectId(record.id);
    setUrl(record.repoUrl);
    setRepoInfo(record.repoInfo);
    setFileTree(record.fileTree);
    setAnalysis(record.analysis);
    setLogs(record.logs);
    setCallGraphData(record.callGraphData);
    setSelectedFile(null);
    setFileContent('');
    setError(null);
    setIsLoading(false);
    setIsAnalyzing(false);
    setSelectedModuleId(null);
    setWorkflowStatus(record.analysis ? 'completed' : 'idle');
    setView('analysis');
  }, []);

  const handleCopyEngineeringFile = useCallback(async () => {
    if (!engineeringMarkdown) return;

    try {
      await navigator.clipboard.writeText(engineeringMarkdown);
      setCopySuccess(true);
    } catch (err) {
      console.error('Failed to copy engineering markdown:', err);
    }
  }, [engineeringMarkdown]);

  const handleAnalyze = async (inputUrl: string) => {
    const info = parseGitHubUrl(inputUrl);
    if (!info) {
      setError('无效的 GitHub URL，请使用 github.com/owner/repo 格式');
      addLog('GitHub URL 校验失败', 'error', { inputUrl });
      return;
    }

    const normalizedUrl = `https://github.com/${info.owner}/${info.repo}`;

    setError(null);
    setIsLoading(true);
    setUrl(normalizedUrl);
    setRepoInfo(info);
    setFileTree([]);
    setSelectedFile(null);
    setFileContent('');
    setAnalysis(null);
    setCallGraphData(null);
    setLogs([]);
    setSelectedModuleId(null);
    setWorkflowStatus('working');
    setCurrentProjectId(`${info.owner}/${info.repo}`);
    addLog(`GitHub URL 校验成功: ${info.owner}/${info.repo}`, 'success', info);

    try {
      addLog('正在获取代码仓库文件树...', 'info');
      const tree = await fetchFullTree(info.owner, info.repo, info.branch);
      setFileTree(tree);
      addLog(`文件树获取成功，共发现 ${countFiles(tree)} 个文件`, 'success');
      setView('analysis');
      startAiAnalysis(tree, info);
    } catch (err: any) {
      console.error(err);
      const msg = err.response?.status === 404 ? '未找到代码仓库或仓库为私有' : '获取代码仓库数据失败';
      setError(msg);
      setWorkflowStatus('error');
      addLog(`获取文件树失败: ${msg}`, 'error', err);
    } finally {
      setIsLoading(false);
    }
  };
  const startAiAnalysis = async (nodes: FileNode[], info: RepoInfo) => {
    setIsAnalyzing(true);
    let workflowFinished = false;
    try {
      addLog('开始准备 AI 分析数据...', 'info');
      const codeExtensions = ['.ts', '.tsx', '.js', '.jsx', '.py', '.java', '.c', '.cpp', '.h', '.go', '.rs', '.php', '.rb', '.swift', '.kt', '.cs', '.sh', '.yml', '.yaml', '.json', '.md'];
      const allFiles: string[] = [];

      const traverse = (items: FileNode[]) => {
        items.forEach((item) => {
          if (item.type === 'file') {
            const ext = item.name.substring(item.name.lastIndexOf('.')).toLowerCase();
            if (codeExtensions.includes(ext) || !item.name.includes('.')) {
              allFiles.push(item.path);
            }
          } else if (item.children) {
            traverse(item.children);
          }
        });
      };

      traverse(nodes);
      addLog(`文件扫描完成，共发现 ${allFiles.length} 个代码相关文件`, 'info');

      const limitedFiles = allFiles.slice(0, 200);
      addLog('已筛选待分析文件列表', 'info', {
        totalFiles: allFiles.length,
        analyzedFiles: limitedFiles.length,
        filteredOut: allFiles.length - limitedFiles.length,
        fileList: limitedFiles,
      });

      addLog('正在调用 AI 模型进行深度分析...', 'info');
      const { result, rawRequest, rawResponse } = await analyzeRepository(limitedFiles);

      addLog('AI 分析请求已发送', 'info', rawRequest);
      addLog('AI 分析响应已收到', 'success', rawResponse);

      setAnalysis(result);
      addLog('AI 分析结果解析完成', 'success', result);

      if (result.entryPoints && result.entryPoints.length > 0) {
        addLog('开始对候选入口文件进行深度验证...', 'info');
        for (const entry of result.entryPoints) {
          addLog(`正在验证文件: ${entry.path}`, 'info');
          try {
            const rawUrl = `https://raw.githubusercontent.com/${info.owner}/${info.repo}/${info.branch}/${entry.path}`;
            const content = await fetchFileContent(rawUrl);

            const verification = await verifyEntryPoint(entry.path, content, {
              githubUrl: `https://github.com/${info.owner}/${info.repo}`,
              summary: result.summary,
              primaryLanguage: result.primaryLanguage,
            });

            addLog(`入口验证请求已发送: ${entry.path}`, 'info', verification.rawRequest);
            addLog(`入口验证响应已收到: ${entry.path}`, 'success', verification.rawResponse);
            addLog(
              `入口验证完成: ${entry.path}`,
              verification.result.isEntryPoint ? 'success' : 'info',
              verification.result,
            );

            if (verification.result.isEntryPoint) {
              addLog(`已确认项目主入口: ${entry.path}`, 'success');
              setAnalysis((prev) =>
                prev
                  ? {
                      ...prev,
                      verifiedEntryPoint: {
                        path: entry.path,
                        reason: verification.result.reason,
                      },
                    }
                  : null,
              );

              addLog(`正在分析主入口 ${entry.path} 的调用关系...`, 'info');
              const subFuncs = await identifySubFunctions('EntryPoint', entry.path, content, {
                summary: result.summary,
                primaryLanguage: result.primaryLanguage,
                fileList: limitedFiles,
              });

              addLog('子函数识别请求已发送', 'info', subFuncs.rawRequest);
              addLog('子函数识别响应已收到', 'success', subFuncs.rawResponse);
              addLog(`调用关系分析完成，发现 ${subFuncs.result.length} 个关键子函数`, 'success', subFuncs.result);

              setAnalysis((prev) =>
                prev
                  ? {
                      ...prev,
                      verifiedEntryPoint: {
                        ...prev.verifiedEntryPoint!,
                        subFunctions: subFuncs.result,
                      },
                    }
                  : null,
              );

              const graphData: CallGraphNode = {
                name: entry.path.split('/').pop() || 'main',
                file: entry.path,
                description: '项目主入口文件',
                drillDownRecommendation: 1,
                children: await Promise.all(
                  subFuncs.result.map(async (sf) => {
                    if (sf.isLibrary) {
                      return {
                        name: sf.name,
                        file: sf.definitionFile,
                        description: `[库函数] ${sf.description}`,
                        drillDownRecommendation: -1,
                        isLibrary: true,
                      };
                    }

                    const def = await findFunctionDefinition(sf.name, entry.path, sf.definitionFile, limitedFiles, info);
                    return {
                      name: sf.name,
                      file: def?.path || sf.definitionFile,
                      description: def
                        ? def.objectContext
                          ? `[${def.objectContext}] ${sf.description}`
                          : sf.description
                        : sf.definitionFile === entry.path
                          ? sf.description
                          : `[未找到定义] ${sf.description}`,
                      drillDownRecommendation: def ? sf.drillDownRecommendation : sf.definitionFile === entry.path ? 0 : -1,
                      isLibrary: false,
                    };
                  }),
                ),
              };
              setCallGraphData(graphData);
              addLog('函数全景图基础节点构建完成', 'success', {
                nodeCount: flattenCallGraphNodes(graphData).length,
              });

              const projectContext = {
                summary: result.summary,
                primaryLanguage: result.primaryLanguage,
                fileList: limitedFiles,
              };

              const analyzeRecursively = async (node: CallGraphNode, depth: number) => {
                if (depth >= maxRecursionDepth) return;
                if (!node.children || node.children.length === 0) return;

                addLog(
                  `正在并行分析第 ${depth + 1} 层子函数，共 ${node.children.filter((c) => !c.isLibrary && (c.drillDownRecommendation === 1 || c.drillDownRecommendation === 0)).length} 个`,
                  'info',
                );

                await Promise.all(
                  node.children.map(async (child) => {
                    if (child.isLibrary || (child.drillDownRecommendation !== 1 && child.drillDownRecommendation !== 0)) {
                      return;
                    }

                    try {
                      const definition = await findFunctionDefinition(
                        child.name,
                        node.file,
                        child.file,
                        limitedFiles,
                        info,
                      );

                      if (!definition) {
                        child.drillDownRecommendation = -1;
                        child.description = `[未找到定义] ${child.description}`;
                        setCallGraphData((prev) => (prev ? { ...prev } : null));
                        return;
                      }

                      const snippet = extractFunctionSnippet(definition.content, child.name, definition.path);
                      const subResult = await identifySubFunctions(child.name, definition.path, snippet, projectContext);

                      if (subResult.result.length === 0) {
                        child.drillDownRecommendation = -1;
                        setCallGraphData((prev) => (prev ? { ...prev } : null));
                        return;
                      }

                      const subChildren = await Promise.all(
                        subResult.result.map(async (sf) => {
                          if (sf.isLibrary) {
                            return {
                              name: sf.name,
                              file: sf.definitionFile,
                              description: `[库函数] ${sf.description}`,
                              drillDownRecommendation: -1 as -1 | 0 | 1,
                              isLibrary: true,
                            };
                          }

                          const subDef = await findFunctionDefinition(
                            sf.name,
                            definition.path,
                            sf.definitionFile,
                            limitedFiles,
                            info,
                          );

                          return {
                            name: sf.name,
                            file: subDef?.path || sf.definitionFile,
                            description: subDef
                              ? subDef.objectContext
                                ? `[${subDef.objectContext}] ${sf.description}`
                                : sf.description
                              : sf.definitionFile === definition.path
                                ? sf.description
                                : `[未找到定义] ${sf.description}`,
                            drillDownRecommendation: (subDef
                              ? sf.drillDownRecommendation
                              : sf.definitionFile === definition.path
                                ? 0
                                : -1) as -1 | 0 | 1,
                            isLibrary: false,
                          };
                        }),
                      );

                      child.children = subChildren;
                      setCallGraphData((prev) => (prev ? { ...prev } : null));
                      await analyzeRecursively(child, depth + 1);
                    } catch (err) {
                      console.error(`Error analyzing ${child.name}:`, err);
                    }
                  }),
                );
              };

              await analyzeRecursively(graphData, 0);

              const flattenedNodes = flattenCallGraphNodes(graphData)
                .filter((node) => !node.isLibrary)
                .map((node) => ({
                  name: node.name,
                  description: node.description,
                  file: node.file,
                }));

              addLog('开始执行函数模块划分...', 'info', {
                nodeCount: flattenedNodes.length,
                summary: result.summary,
                primaryLanguage: result.primaryLanguage,
                techStack: result.techStack,
              });

              const moduleAnalysis = await analyzeFunctionModules(flattenedNodes, {
                summary: result.summary,
                primaryLanguage: result.primaryLanguage,
                techStack: result.techStack,
              });

              addLog('模块划分请求已发送', 'info', moduleAnalysis.rawRequest);
              addLog('模块划分响应已收到', 'success', moduleAnalysis.rawResponse);

              const moduleLookup = new Map<string, FunctionModule>();
              moduleAnalysis.result.forEach((module) => {
                module.functionNames.forEach((name) => {
                  if (!moduleLookup.has(name)) {
                    moduleLookup.set(name, module);
                  }
                });
              });

              const graphWithModules = assignModulesToCallGraph(graphData, moduleAnalysis.result, moduleLookup);
              setCallGraphData(graphWithModules);
              setAnalysis((prev) =>
                prev
                  ? {
                      ...prev,
                      modules: moduleAnalysis.result,
                    }
                  : null,
              );

              addLog(`模块划分完成，共生成 ${moduleAnalysis.result.length} 个功能模块`, 'success', moduleAnalysis.result);
              setWorkflowStatus('completed');
              addLog('当前分析工作流已结束', 'success');
              workflowFinished = true;
              break;
            }
          } catch (err) {
            console.error(`Failed to verify entry point ${entry.path}:`, err);
            addLog(`文件验证失败: ${entry.path}`, 'warning', err);
          }
        }
      }

      if (!workflowFinished) {
        setWorkflowStatus('completed');
        addLog('当前分析工作流已结束', 'success');
      }
    } catch (err) {
      console.error('AI Analysis failed:', err);
      setWorkflowStatus('error');
      addLog('AI 分析过程中发生错误', 'error', err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileSelect = async (node: FileNode) => {
    setSelectedFile(node);
    setIsContentLoading(true);
    try {
      const response = await axios.get(`https://api.github.com/repos/${repoInfo?.owner}/${repoInfo?.repo}/contents/${node.path}`);
      if (response.data.download_url) {
        const content = await fetchFileContent(response.data.download_url);
        setFileContent(content);
      } else {
        setFileContent('无法加载文件内容');
      }
    } catch (err) {
      console.error(err);
      setFileContent('加载文件内容出错');
    } finally {
      setIsContentLoading(false);
    }
  };

  const reset = () => {
    clearCurrentWorkspace();
    setView('home');
    setUrl('');
    setRepoInfo(null);
    setFileTree([]);
    setSelectedFile(null);
    setFileContent('');
    setAnalysis(null);
    setCallGraphData(null);
    setLogs([]);
    setError(null);
    setIsLoading(false);
    setIsAnalyzing(false);
    setWorkflowStatus('idle');
    setCurrentProjectId(null);
  };

  const handleDeleteHistory = useCallback((event: MouseEvent<HTMLButtonElement>, id: string) => {
    event.stopPropagation();
    removeProjectHistory(id);
    const nextHistory = getProjectHistory();
    setHistoryRecords(nextHistory);

    if (currentProjectId === id) {
      setCurrentProjectId(null);
    }
  }, [currentProjectId]);

  const handleHistoryCardKeyDown = (event: KeyboardEvent<HTMLDivElement>, record: ProjectHistoryRecord) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      loadHistoryRecord(record);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 font-sans selection:bg-zinc-200">
      <AnimatePresence mode="wait">
        {view === 'home' ? (
          <motion.div
            key="home"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="flex flex-col items-center justify-center min-h-screen p-6"
          >
            <div className="w-full max-w-5xl text-center space-y-8">
              <div className="flex flex-col items-center space-y-4">
                <div className="w-20 h-20 bg-zinc-900 rounded-2xl flex items-center justify-center shadow-2xl shadow-zinc-200">
                  <Github size={40} className="text-white" />
                </div>
                <h1 className="text-5xl font-bold tracking-tight text-zinc-900">GitLens</h1>
                <p className="text-zinc-500 text-lg max-w-md mx-auto">
                  以结构化视角分析 GitHub 仓库，沉淀工程文件，并随时回看历史分析记录。
                </p>
              </div>

              <div className="relative group max-w-2xl mx-auto">
                <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                  <Search size={20} className="text-zinc-400 group-focus-within:text-zinc-900 transition-colors" />
                </div>
                <input
                  type="text"
                  placeholder="https://github.com/facebook/react"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAnalyze(url)}
                  className="w-full pl-12 pr-32 py-5 bg-white border border-zinc-200 rounded-2xl shadow-sm focus:ring-4 focus:ring-zinc-100 focus:border-zinc-300 outline-none transition-all text-lg"
                />
                <button
                  onClick={() => handleAnalyze(url)}
                  disabled={isLoading || !url}
                  className="absolute right-3 top-3 bottom-3 px-6 bg-zinc-900 text-white rounded-xl font-medium hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                >
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    '开始分析'
                  )}
                </button>
              </div>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center justify-center gap-2 text-red-500 text-sm font-medium"
                >
                  <AlertCircle size={16} />
                  {error}
                </motion.div>
              )}

              <div className="w-full max-w-5xl mx-auto rounded-3xl border border-zinc-200 bg-white/80 backdrop-blur-sm p-6 text-left shadow-sm">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-zinc-900 text-white flex items-center justify-center">
                      <History size={18} />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-zinc-900">历史分析记录</h2>
                      <p className="text-sm text-zinc-500">点击卡片可恢复完整分析结果，并自动加载对应工程文件。</p>
                    </div>
                  </div>
                  <span className="text-xs text-zinc-400">{historyRecords.length} 个项目</span>
                </div>

                {historyRecords.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 px-5 py-10 text-center text-sm text-zinc-400">
                    还没有历史分析记录，先输入一个 GitHub 仓库开始分析。
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {historyRecords.map((record) => (
                      <div
                        key={record.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => loadHistoryRecord(record)}
                        onKeyDown={(event) => handleHistoryCardKeyDown(event, record)}
                        className="group rounded-2xl border border-zinc-200 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-zinc-300"
                      >
                        <div className="flex items-start justify-between gap-3 mb-4">
                          <div className="min-w-0">
                            <div className="text-lg font-semibold text-zinc-900 truncate">{record.repoInfo.repo}</div>
                            <div className="text-xs text-zinc-500 truncate">{record.repoInfo.owner}</div>
                          </div>
                          <button
                            type="button"
                            onClick={(event) => handleDeleteHistory(event, record.id)}
                            className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            删除
                          </button>
                        </div>

                        <div className="space-y-2 text-sm">
                          <div className="text-zinc-500 line-clamp-2 break-all">{record.repoUrl}</div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-zinc-400">编程语言</span>
                            <span className="font-medium text-zinc-900">{record.analysis?.primaryLanguage || '分析中'}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-zinc-400">技术栈</span>
                            <span className="font-medium text-zinc-900 truncate">
                              {record.analysis?.techStack.slice(0, 2).join(' / ') || '待识别'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-zinc-400">最近更新</span>
                            <span className="font-medium text-zinc-900 text-xs">{formatTime(record.updatedAt)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
                {[
                  { title: '工程文件沉淀', desc: '自动生成 Markdown 工程文件，保存项目地址、技术栈、文件列表、调用链与日志。' },
                  { title: '历史记录回放', desc: '首页卡片化展示分析历史，点击即可恢复到上次分析页面。' },
                  { title: '即时分析', desc: '无需克隆仓库，输入 GitHub URL 即可拉起分析流程。' },
                ].map((feature, i) => (
                  <div key={i} className="p-4 rounded-xl border border-zinc-100 bg-white/50">
                    <h3 className="font-semibold text-zinc-900 text-sm mb-1">{feature.title}</h3>
                    <p className="text-zinc-500 text-xs leading-relaxed">{feature.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="analysis"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col h-screen overflow-hidden"
          >
            <header className="h-14 border-b border-zinc-200 bg-white flex items-center justify-between px-4 shrink-0">
              <div className="flex items-center gap-4">
                <button
                  onClick={reset}
                  className="p-2 hover:bg-zinc-100 rounded-lg transition-colors text-zinc-500"
                >
                  <ChevronLeft size={20} />
                </button>
                <div className="flex items-center gap-2">
                  <Github size={20} className="text-zinc-900" />
                  <span className="font-bold tracking-tight">GitLens</span>
                </div>
                <div className="h-4 w-px bg-zinc-200 mx-2" />
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-zinc-400 font-medium">{repoInfo?.owner} /</span>
                  <span className="text-zinc-900 font-semibold">{repoInfo?.repo}</span>
                  <a
                    href={getRepoUrl(repoInfo)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-zinc-400 hover:text-zinc-600 transition-colors"
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-lg mr-2">
                  <button
                    onClick={() => setShowAnalysis(!showAnalysis)}
                    title={showAnalysis ? '隐藏分析栏' : '显示分析栏'}
                    className={`p-1.5 rounded-md transition-all ${showAnalysis ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'}`}
                  >
                    <Cpu size={16} />
                  </button>
                  <button
                    onClick={() => setShowFileTree(!showFileTree)}
                    title={showFileTree ? '隐藏文件树' : '显示文件树'}
                    className={`p-1.5 rounded-md transition-all ${showFileTree ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'}`}
                  >
                    <LayoutIcon size={16} />
                  </button>
                  <button
                    onClick={() => setShowCode(!showCode)}
                    title={showCode ? '隐藏代码区' : '显示代码区'}
                    className={`p-1.5 rounded-md transition-all ${showCode ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'}`}
                  >
                    <Code2 size={16} />
                  </button>
                  <button
                    onClick={() => setShowCallGraph(!showCallGraph)}
                    title={showCallGraph ? '隐藏调用链' : '显示调用链'}
                    className={`p-1.5 rounded-md transition-all ${showCallGraph ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-400 hover:text-zinc-600'}`}
                  >
                    <Network size={16} />
                  </button>
                </div>
                <div className="text-xs text-zinc-400 bg-zinc-100 px-2 py-1 rounded font-mono">
                  分支: {repoInfo?.branch}
                </div>
              </div>
            </header>

            <main className="flex-1 flex overflow-hidden">
              <Group orientation="horizontal">
                {showAnalysis && (
                  <>
                    <Panel defaultSize={22} minSize={15} className="flex flex-col bg-white">
                      <div className="p-4 border-b border-zinc-100 shrink-0">
                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-2 block">
                          切换代码仓库
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="输入 GitHub URL..."
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAnalyze(url)}
                            className="w-full pl-3 pr-10 py-2 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:ring-2 focus:ring-zinc-100 focus:border-zinc-300 outline-none transition-all"
                          />
                          <button
                            onClick={() => handleAnalyze(url)}
                            disabled={isLoading}
                            className="absolute right-1 top-1 bottom-1 px-2 text-zinc-400 hover:text-zinc-900 transition-colors"
                          >
                            {isLoading ? (
                              <div className="w-4 h-4 border-2 border-zinc-200 border-t-zinc-800 rounded-full animate-spin" />
                            ) : (
                              <Search size={16} />
                            )}
                          </button>
                        </div>
                      </div>

                      <Group orientation="vertical">
                        <Panel defaultSize={28} minSize={10} className="flex flex-col">
                          <WorkLog logs={logs} workflowStatus={workflowStatus} />
                        </Panel>

                        <ResizeHandleVertical />

                        <Panel defaultSize={72} minSize={20} className="flex flex-col overflow-y-auto custom-scrollbar">
                          <div className="p-4 space-y-6">
                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <h4 className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">AI 项目分析</h4>
                                {isAnalyzing && (
                                  <div className="w-3 h-3 border-2 border-zinc-200 border-t-zinc-800 rounded-full animate-spin" />
                                )}
                              </div>

                              {analysis ? (
                                <div className="space-y-4">
                                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                                    <div className="flex items-center gap-2 mb-1.5">
                                      <Info size={14} className="text-emerald-600" />
                                      <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider">项目摘要</span>
                                    </div>
                                    <p className="text-xs text-emerald-800 leading-relaxed">{analysis.summary}</p>
                                  </div>

                                  <div className="space-y-4">
                                    <div className="flex flex-col gap-1.5">
                                      <div className="flex items-center gap-2 text-zinc-500">
                                        <Code2 size={12} />
                                        <span className="text-[10px] font-bold uppercase tracking-wider">编程语言</span>
                                      </div>
                                      <span className="text-xs font-semibold text-zinc-900 pl-5">{analysis.primaryLanguage}</span>
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                      <div className="flex items-center gap-2 text-zinc-500">
                                        <Cpu size={12} />
                                        <span className="text-[10px] font-bold uppercase tracking-wider">技术栈</span>
                                      </div>
                                      <div className="flex flex-wrap gap-1.5 pl-5">
                                        {analysis.techStack.map((tag, i) => (
                                          <span key={i} className="px-2 py-0.5 bg-zinc-100 text-zinc-600 rounded text-[10px] font-medium border border-zinc-200">
                                            {tag}
                                          </span>
                                        ))}
                                      </div>
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                      <div className="flex items-center gap-2 text-zinc-500">
                                        <Rocket size={12} />
                                        <span className="text-[10px] font-bold uppercase tracking-wider">入口文件分析</span>
                                      </div>

                                      {analysis.verifiedEntryPoint && (
                                        <div className="mb-3 p-3 bg-blue-50 border border-blue-100 rounded-xl">
                                          <div className="flex items-center gap-2 mb-1">
                                            <Check className="text-blue-600" size={14} />
                                            <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wider">已确认主入口</span>
                                          </div>
                                          <div className="text-[11px] font-mono text-blue-800 font-bold mb-1 truncate" title={analysis.verifiedEntryPoint.path}>
                                            {analysis.verifiedEntryPoint.path}
                                          </div>
                                          <p className="text-[10px] text-blue-700 leading-relaxed">
                                            {analysis.verifiedEntryPoint.reason}
                                          </p>
                                        </div>
                                      )}

                                      <div className="space-y-3 pl-5">
                                        {analysis.entryPoints
                                          .filter((ep) => ep.path !== analysis.verifiedEntryPoint?.path)
                                          .map((item, i) => (
                                            <div key={i} className="group">
                                              <div className="text-[11px] text-zinc-900 font-mono font-bold truncate mb-0.5" title={item.path}>
                                                {item.path.split('/').pop()}
                                              </div>
                                              <p className="text-[10px] text-zinc-500 leading-normal">{item.explanation}</p>
                                            </div>
                                          ))}
                                      </div>
                                    </div>

                                    <div className="flex flex-col gap-2">
                                      <div className="flex items-center gap-2 text-zinc-500">
                                        <FileText size={12} />
                                        <span className="text-[10px] font-bold uppercase tracking-wider">工程文件</span>
                                      </div>
                                      <div className="pl-5">
                                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                                          <div className="flex items-center justify-between gap-3 mb-2">
                                            <div>
                                              <div className="text-xs font-semibold text-zinc-900">项目分析工程文件.md</div>
                                              <div className="text-[10px] text-zinc-500">
                                                自动保存到 LocalStorage，包含项目地址、基本信息、文件列表、完整调用链和 Agent 工作日志。
                                              </div>
                                            </div>
                                            <button
                                              type="button"
                                              onClick={handleCopyEngineeringFile}
                                              disabled={!engineeringMarkdown}
                                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[10px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                              <Copy size={12} />
                                              {copySuccess ? '已复制' : '复制'}
                                            </button>
                                          </div>
                                          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white p-3 text-[10px] leading-relaxed text-zinc-600 custom-scrollbar">
                                            {engineeringMarkdown || '当前项目工程文件生成中...'}
                                          </pre>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ) : isAnalyzing ? (
                                <div className="py-8 text-center space-y-3">
                                  <div className="inline-block p-3 rounded-full bg-zinc-50 border border-zinc-100">
                                    <Cpu className="text-zinc-300 animate-pulse" size={24} />
                                  </div>
                                  <p className="text-[11px] text-zinc-400">正在通过 AI 分析项目结构...</p>
                                </div>
                              ) : (
                                <p className="text-[11px] text-zinc-400 italic">等待分析结果...</p>
                              )}
                            </div>

                            <div className="h-px bg-zinc-100" />

                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <h4 className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">功能模块</h4>
                                <span className="text-[10px] text-zinc-400">{modules.length} 个</span>
                              </div>
                              <div className="space-y-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedModuleId(null)}
                                  className={`w-full text-left rounded-xl border px-3 py-2 text-xs transition-colors ${
                                    selectedModuleId === null
                                      ? 'border-zinc-300 bg-zinc-100 text-zinc-900'
                                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                                  }`}
                                >
                                  显示全部模块
                                </button>
                                {modules.length === 0 ? (
                                  <div className="rounded-xl border border-dashed border-zinc-200 px-3 py-4 text-[11px] text-zinc-400">
                                    等待模块划分结果...
                                  </div>
                                ) : (
                                  modules.map((module) => (
                                    <button
                                      key={module.id}
                                      type="button"
                                      onClick={() => setSelectedModuleId((prev) => (prev === module.id ? null : module.id))}
                                      className={`w-full rounded-xl border px-3 py-3 text-left transition-all ${
                                        selectedModuleId === module.id
                                          ? 'border-zinc-300 bg-zinc-50 shadow-sm'
                                          : 'border-zinc-200 bg-white hover:bg-zinc-50'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2 mb-1.5">
                                        <span
                                          className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                                          style={{ backgroundColor: module.color }}
                                        >
                                          <Layers3 size={10} className="mr-1" />
                                          {module.name}
                                        </span>
                                        <span className="text-[10px] text-zinc-400">{module.functionNames.length} 个节点</span>
                                      </div>
                                      <p className="text-[11px] leading-relaxed text-zinc-600">{module.description}</p>
                                    </button>
                                  ))
                                )}
                              </div>
                            </div>

                            <div className="h-px bg-zinc-100" />

                            <div>
                              <h4 className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-3">仓库统计</h4>
                              <div className="space-y-2">
                                <div className="flex justify-between text-xs">
                                  <span className="text-zinc-500">文件总数</span>
                                  <span className="text-zinc-900 font-medium">{totalFiles}</span>
                                </div>
                                <div className="flex justify-between text-xs">
                                  <span className="text-zinc-500">访问状态</span>
                                  <span className="text-zinc-900 font-medium">公开</span>
                                </div>
                                <div className="flex justify-between text-xs">
                                  <span className="text-zinc-500">工程文件更新</span>
                                  <span className="text-zinc-900 font-medium text-[11px]">
                                    {currentProject ? formatTime(currentProject.updatedAt) : '待生成'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </Panel>
                      </Group>
                    </Panel>
                    {(showFileTree || showCode || showCallGraph) && <ResizeHandle />}
                  </>
                )}

                {showFileTree && (
                  <>
                    <Panel defaultSize={25} minSize={20} className="flex flex-col bg-white">
                      <div className="h-10 flex items-center px-4 border-b border-zinc-100 bg-zinc-50/50">
                        <LayoutIcon size={14} className="text-zinc-400 mr-2" />
                        <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">文件浏览器</span>
                      </div>
                      <div className="flex-1 overflow-y-auto p-2 custom-scrollbar">
                        <FileTree
                          nodes={fileTree}
                          onFileSelect={handleFileSelect}
                          selectedPath={selectedFile?.path}
                        />
                      </div>
                    </Panel>
                    {(showCode || showCallGraph) && <ResizeHandle />}
                  </>
                )}

                {(showCode || showCallGraph) && (
                  <Panel defaultSize={53} minSize={30}>
                    <Group orientation="horizontal">
                      {showCode && (
                        <>
                          <Panel defaultSize={showCallGraph ? 50 : 100} minSize={20} className="bg-zinc-900 overflow-hidden">
                            <CodeViewer
                              code={fileContent}
                              filename={selectedFile?.name || ''}
                              isLoading={isContentLoading}
                            />
                          </Panel>
                          {showCallGraph && <ResizeHandle />}
                        </>
                      )}

                      {showCallGraph && (
                        <Panel defaultSize={showCode ? 50 : 100} minSize={20} className="flex flex-col">
                          <CallGraph data={callGraphData} selectedModuleId={selectedModuleId} />
                        </Panel>
                      )}
                    </Group>
                  </Panel>
                )}
              </Group>
            </main>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
