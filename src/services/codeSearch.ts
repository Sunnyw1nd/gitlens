import { fetchFileContent } from './github';

const REGEX_PATTERNS: Record<string, (name: string) => RegExp> = {
  c: (name) => new RegExp(`(?:\\w+\\s+)+${name}\\s*\\(`, ''),
  cpp: (name) => new RegExp(`(?:\\w+\\s+)*${name}\\s*\\(`, ''),
  js: (name) => new RegExp(`(?:function\\s+${name}|const\\s+${name}\\s*=|let\\s+${name}\\s*=|var\\s+${name}\\s*=|${name}\\s*[:=]|${name}\\s*\\(.*\\)\\s*\\{)`, ''),
  ts: (name) => new RegExp(`(?:function\\s+${name}|const\\s+${name}\\s*=|let\\s+${name}\\s*=|var\\s+${name}\\s*=|${name}\\s*[:=]|${name}\\s*\\(.*\\)\\s*\\{)`, ''),
  py: (name) => new RegExp(`def\\s+${name}\\s*\\(`, ''),
  java: (name) => new RegExp(`(?:public|private|protected|static|\\s)${name}\\s*\\(`, ''),
  go: (name) => new RegExp(`func\\s+${name}\\s*\\(`, ''),
};

function getExt(path: string) {
  return path.split('.').pop()?.toLowerCase() || '';
}

function findMatch(content: string, searchName: string, ext: string) {
  const patterns = [
    REGEX_PATTERNS[ext]?.(searchName),
    new RegExp(`(?:^|\\s)${searchName}\\s*[\\(=]`, ''),
    new RegExp(`${searchName}`, '')
  ].filter(Boolean) as RegExp[];

  for (const pattern of patterns) {
    const match = pattern.exec(content);
    if (match) return match;
  }
  return null;
}

export async function findFunctionDefinition(
  functionName: string,
  currentFilePath: string,
  suggestedFilePath: string,
  fileList: string[],
  repoInfo: { owner: string; repo: string; branch: string }
): Promise<{ path: string; content: string; objectContext?: string } | null> {
  // Clean function name if it has object prefix (e.g. obj.func -> func)
  let searchName = functionName;
  let objectContext = '';
  if (functionName.includes('.')) {
    const parts = functionName.split('.');
    searchName = parts.pop() || functionName;
    objectContext = parts.join('.');
  } else if (functionName.includes('->')) {
    const parts = functionName.split('->');
    searchName = parts.pop() || functionName;
    objectContext = parts.join('->');
  }

  // Normalize suggested path (handle missing extensions)
  let normalizedSuggestedPath = suggestedFilePath;
  if (suggestedFilePath && !fileList.includes(suggestedFilePath)) {
    const exts = ['ts', 'tsx', 'js', 'jsx', 'cpp', 'c', 'h', 'hpp', 'py', 'java', 'go'];
    for (const ext of exts) {
      const pathWithExt = `${suggestedFilePath}.${ext}`;
      if (fileList.includes(pathWithExt)) {
        normalizedSuggestedPath = pathWithExt;
        break;
      }
    }
  }

  // Stage 1: Try current file
  try {
    const rawUrl = `https://raw.githubusercontent.com/${repoInfo.owner}/${repoInfo.repo}/${repoInfo.branch}/${currentFilePath}`;
    const content = await fetchFileContent(rawUrl);
    const ext = getExt(currentFilePath);
    if (findMatch(content, searchName, ext)) {
      return { path: currentFilePath, content, objectContext };
    }
  } catch (e) {
    // Stage 1 failed
  }

  // Stage 2: Try suggested file
  if (normalizedSuggestedPath && normalizedSuggestedPath !== currentFilePath) {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${repoInfo.owner}/${repoInfo.repo}/${repoInfo.branch}/${normalizedSuggestedPath}`;
      const content = await fetchFileContent(rawUrl);
      const ext = getExt(normalizedSuggestedPath);
      if (findMatch(content, searchName, ext)) {
        return { path: normalizedSuggestedPath, content, objectContext };
      }
    } catch (e) {
      // Stage 2 failed
    }
  }

  // Stage 3: Search in other relevant files
  // Prioritize files with same name but different extension, or files in same directory
  const currentDir = currentFilePath.split('/').slice(0, -1).join('/');
  const relevantFiles = fileList.filter(f => {
    const ext = getExt(f);
    const isCode = ['c', 'cpp', 'js', 'ts', 'py', 'java', 'go', 'h', 'hpp', 'tsx', 'jsx'].includes(ext);
    return isCode && f !== currentFilePath && f !== normalizedSuggestedPath;
  }).sort((a, b) => {
    // Sort by proximity to current file
    const aInDir = a.startsWith(currentDir) ? 0 : 1;
    const bInDir = b.startsWith(currentDir) ? 0 : 1;
    return aInDir - bInDir;
  }).slice(0, 15);

  for (const file of relevantFiles) {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${repoInfo.owner}/${repoInfo.repo}/${repoInfo.branch}/${file}`;
      const content = await fetchFileContent(rawUrl);
      const ext = getExt(file);
      if (findMatch(content, searchName, ext)) {
        return { path: file, content, objectContext };
      }
    } catch (e) {
      // Continue searching
    }
  }

  return null;
}

export function extractFunctionSnippet(content: string, functionName: string, filePath: string): string {
  const ext = getExt(filePath);
  // Use the same searchName logic as findFunctionDefinition
  let searchName = functionName;
  if (functionName.includes('.')) {
    searchName = functionName.split('.').pop() || functionName;
  } else if (functionName.includes('->')) {
    searchName = functionName.split('->').pop() || functionName;
  }

  const match = findMatch(content, searchName, ext);
  
  if (!match) return content.slice(0, 2000); // Fallback

  const startIndex = match.index;
  // Try to find the end of the function (very basic brace counting)
  let braceCount = 0;
  let foundStart = false;
  let endIndex = startIndex;

  for (let i = startIndex; i < content.length; i++) {
    if (content[i] === '{') {
      braceCount++;
      foundStart = true;
    } else if (content[i] === '}') {
      braceCount--;
    }

    if (foundStart && braceCount === 0) {
      endIndex = i + 1;
      break;
    }
    
    // Safety break if it's too long
    if (i - startIndex > 5000) {
      endIndex = i;
      break;
    }
  }

  if (endIndex === startIndex) {
    // If no braces found (e.g. Python), just take a chunk
    return content.slice(startIndex, startIndex + 2000);
  }

  return content.slice(startIndex, endIndex);
}
