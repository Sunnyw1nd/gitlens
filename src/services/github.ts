import axios from 'axios';
import { GitHubFile, FileNode, RepoInfo } from '../types';

const GITHUB_API_BASE = 'https://api.github.com';

export const parseGitHubUrl = (url: string): RepoInfo | null => {
  try {
    const regex = /github\.com\/([^/]+)\/([^/]+)(\/tree\/([^/]+))?/;
    const match = url.match(regex);
    if (!match) return null;
    return {
      owner: match[1],
      repo: match[2],
      branch: match[4] || 'main',
    };
  } catch {
    return null;
  }
};

export const fetchRepoContents = async (owner: string, repo: string, path: string = ''): Promise<GitHubFile[]> => {
  const response = await axios.get(`${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${path}`);
  return response.data;
};

const fileCache: { [url: string]: string } = {};

export const fetchFileContent = async (downloadUrl: string): Promise<string> => {
  if (fileCache[downloadUrl]) {
    return fileCache[downloadUrl];
  }
  const response = await axios.get(downloadUrl);
  const content = typeof response.data === 'string' ? response.data : JSON.stringify(response.data, null, 2);
  fileCache[downloadUrl] = content;
  return content;
};

export const fetchFullTree = async (owner: string, repo: string, branch: string = 'main'): Promise<FileNode[]> => {
  // We use the recursive tree API for better performance on large repos
  const response = await axios.get(`${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);
  const tree = response.data.tree;
  
  const root: FileNode[] = [];
  const map: { [key: string]: FileNode } = {};

  tree.forEach((item: any) => {
    const parts = item.path.split('/');
    const name = parts[parts.length - 1];
    const node: FileNode = {
      name,
      path: item.path,
      type: item.type === 'blob' ? 'file' : 'dir',
      sha: item.sha,
      children: item.type === 'tree' ? [] : undefined,
    };

    map[item.path] = node;

    if (parts.length === 1) {
      root.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      if (map[parentPath]) {
        map[parentPath].children?.push(node);
      }
    }
  });

  return root;
};
