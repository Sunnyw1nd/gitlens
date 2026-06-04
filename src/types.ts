export interface GitHubFile {
  name: string;
  path: string;
  sha: string;
  size: number;
  url: string;
  html_url: string;
  git_url: string;
  download_url: string | null;
  type: 'file' | 'dir';
}

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'dir';
  children?: FileNode[];
  isOpen?: boolean;
  content?: string;
  sha: string;
}

export interface RepoInfo {
  owner: string;
  repo: string;
  branch: string;
}

export interface SubFunction {
  name: string;
  definitionFile: string;
  description: string;
  drillDownRecommendation: -1 | 0 | 1;
  isLibrary?: boolean;
  calls?: SubFunction[]; // For future recursive analysis
}

export interface FunctionModule {
  id: string;
  name: string;
  description: string;
  color: string;
  functionNames: string[];
}

export interface CallGraphNode {
  name: string;
  file: string;
  description: string;
  drillDownRecommendation?: -1 | 0 | 1;
  isLibrary?: boolean;
  moduleId?: string;
  moduleName?: string;
  moduleColor?: string;
  children?: CallGraphNode[];
}

export interface RepoAnalysis {
  primaryLanguage: string;
  techStack: string[];
  entryPoints: {
    path: string;
    explanation: string;
  }[];
  verifiedEntryPoint?: {
    path: string;
    reason: string;
    subFunctions?: SubFunction[];
  };
  summary: string;
  modules?: FunctionModule[];
}

export interface LogEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
  details?: any;
}

export interface ProjectEngineeringFile {
  markdown: string;
  generatedAt: string;
}

export interface ProjectHistoryRecord {
  id: string;
  repoUrl: string;
  repoInfo: RepoInfo;
  analysis: RepoAnalysis | null;
  fileTree: FileNode[];
  logs: LogEntry[];
  callGraphData: CallGraphNode | null;
  engineeringFile: ProjectEngineeringFile;
  createdAt: string;
  updatedAt: string;
}

export type WorkflowStatus = 'idle' | 'working' | 'completed' | 'error';
