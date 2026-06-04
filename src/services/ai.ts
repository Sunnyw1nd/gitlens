import axios from 'axios';
import type { FunctionModule, RepoAnalysis, SubFunction } from '../types';

interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  usage?: Record<string, unknown>;
  model?: string;
  id?: string;
}

export interface AnalysisResponse {
  result: RepoAnalysis;
  rawRequest: unknown;
  rawResponse: unknown;
}

export interface EntryPointVerification {
  isEntryPoint: boolean;
  reason: string;
}

interface RawFunctionModule {
  name: string;
  description: string;
  functionNames: string[];
}

interface ModuleAnalysisResult {
  modules: RawFunctionModule[];
}

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';

function getAiConfig() {
  const apiKey = import.meta.env.VITE_AI_API_KEY?.trim();
  const baseUrl = (import.meta.env.VITE_AI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = import.meta.env.VITE_AI_MODEL?.trim() || DEFAULT_MODEL;

  if (!apiKey) {
    throw new Error('未检测到 AI API Key，请先在 .env.local 中配置 VITE_AI_API_KEY。');
  }

  return { apiKey, baseUrl, model };
}

function normalizeContent(content: string | Array<{ type?: string; text?: string }> | undefined): string {
  if (!content) return '';
  if (typeof content === 'string') return content;

  return content
    .map((item) => item.text || '')
    .join('\n')
    .trim();
}

function extractJsonPayload(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('AI 返回为空内容。');
  }

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  const objectStart = trimmed.indexOf('{');
  const arrayStart = trimmed.indexOf('[');
  const firstStart = [objectStart, arrayStart].filter((index) => index >= 0).sort((a, b) => a - b)[0];

  if (firstStart === undefined) {
    return trimmed;
  }

  const lastObjectEnd = trimmed.lastIndexOf('}');
  const lastArrayEnd = trimmed.lastIndexOf(']');
  const lastEnd = Math.max(lastObjectEnd, lastArrayEnd);

  if (lastEnd < firstStart) {
    return trimmed;
  }

  return trimmed.slice(firstStart, lastEnd + 1).trim();
}

async function requestJson<T>(messages: AiChatMessage[]): Promise<{ result: T; rawRequest: unknown; rawResponse: unknown }> {
  const { apiKey, baseUrl, model } = getAiConfig();

  const payload = {
    model,
    temperature: 0.2,
    messages,
  };

  const response = await axios.post<ChatCompletionResponse>(
    `${baseUrl}/chat/completions`,
    payload,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    },
  );

  const rawText = normalizeContent(response.data.choices?.[0]?.message?.content);
  const jsonText = extractJsonPayload(rawText);

  return {
    result: JSON.parse(jsonText) as T,
    rawRequest: payload,
    rawResponse: response.data,
  };
}

function safeSliceContent(fileContent: string, maxLines = 4000) {
  const lines = fileContent.split('\n');
  if (lines.length <= maxLines) {
    return fileContent;
  }

  const firstPart = lines.slice(0, maxLines / 2).join('\n');
  const lastPart = lines.slice(lines.length - maxLines / 2).join('\n');
  return `${firstPart}\n\n... [中间内容已省略] ...\n\n${lastPart}`;
}

export async function verifyEntryPoint(
  filePath: string,
  fileContent: string,
  projectContext: {
    githubUrl: string;
    summary: string;
    primaryLanguage: string;
  },
): Promise<{ result: EntryPointVerification; rawRequest: unknown; rawResponse: unknown }> {
  const processedContent = safeSliceContent(fileContent);
  const messages: AiChatMessage[] = [
    {
      role: 'system',
      content: '你是一名资深软件架构师。请严格输出 JSON，不要输出额外解释。',
    },
    {
      role: 'user',
      content: `
请判断下面文件是否是项目的真实启动入口或核心入口。

项目上下文：
- GitHub 链接：${projectContext.githubUrl}
- 项目摘要：${projectContext.summary}
- 主要语言：${projectContext.primaryLanguage}

待分析文件：${filePath}
文件内容：
\`\`\`
${processedContent}
\`\`\`

请只返回 JSON，格式如下：
{
  "isEntryPoint": true,
  "reason": "中文说明"
}
要求：
1. reason 必须使用中文。
2. 必须明确判断 true 或 false。
3. 不要输出 JSON 之外的任何内容。
      `.trim(),
    },
  ];

  try {
    return await requestJson<EntryPointVerification>(messages);
  } catch (error) {
    console.error('Failed to verify entry point:', error);
    return {
      result: {
        isEntryPoint: false,
        reason: '解析 AI 响应失败',
      },
      rawRequest: { messages },
      rawResponse: error,
    };
  }
}

export async function identifySubFunctions(
  functionName: string,
  filePath: string,
  fileContent: string,
  projectContext: {
    summary: string;
    primaryLanguage: string;
    fileList: string[];
  },
): Promise<{ result: SubFunction[]; rawRequest: unknown; rawResponse: unknown }> {
  const messages: AiChatMessage[] = [
    {
      role: 'system',
      content: '你是一名资深软件架构师。请严格输出 JSON 数组，不要输出额外解释。',
    },
    {
      role: 'user',
      content: `
请分析以下代码片段，识别其中调用的关键子函数。

项目背景：
- 项目摘要：${projectContext.summary}
- 主要语言：${projectContext.primaryLanguage}
- 文件列表（前 100 个）：${projectContext.fileList.slice(0, 100).join(', ')}

当前函数：${functionName}
所在文件：${filePath}
代码内容：
\`\`\`
${fileContent}
\`\`\`

请只返回 JSON 数组，每一项格式如下：
{
  "name": "函数名",
  "definitionFile": "可能定义它的文件路径或库名",
  "description": "中文说明",
  "drillDownRecommendation": -1,
  "isLibrary": false
}

规则：
1. 最多返回 15 个关键子函数。
2. 系统函数、常见内置函数、无关紧要的简单调用可以忽略。
3. 如果是库函数或框架函数，isLibrary 设为 true，drillDownRecommendation 必须为 -1。
4. drillDownRecommendation 只能是 -1、0、1。
5. description 必须使用中文。
6. 不要输出 JSON 之外的任何内容。
      `.trim(),
    },
  ];

  try {
    return await requestJson<SubFunction[]>(messages);
  } catch (error) {
    console.error('Failed to identify sub-functions:', error);
    return {
      result: [],
      rawRequest: { messages },
      rawResponse: error,
    };
  }
}

export async function analyzeRepository(fileList: string[]): Promise<AnalysisResponse> {
  const messages: AiChatMessage[] = [
    {
      role: 'system',
      content: '你是一名资深软件架构师。请严格输出 JSON，不要输出额外解释。',
    },
    {
      role: 'user',
      content: `
请基于下面的 GitHub 项目文件列表，对项目做结构化分析。

文件列表：
${fileList.join('\n')}

请只返回 JSON，格式如下：
{
  "primaryLanguage": "主要语言",
  "techStack": ["技术栈1", "技术栈2"],
  "entryPoints": [
    {
      "path": "入口文件路径",
      "explanation": "中文说明"
    }
  ],
  "summary": "100 到 200 字的中文摘要"
}

要求：
1. 所有说明文字必须使用中文。
2. entryPoints 至少尽量给出 1 到 3 个候选入口。
3. 不要输出 JSON 之外的任何内容。
      `.trim(),
    },
  ];

  try {
    return await requestJson<RepoAnalysis>(messages);
  } catch (error) {
    console.error('Failed to analyze repository:', error);
    return {
      result: {
        primaryLanguage: '未知',
        techStack: [],
        entryPoints: [],
        summary: '无法解析分析结果',
      },
      rawRequest: { messages },
      rawResponse: error,
    };
  }
}

const MODULE_COLOR_PALETTE = [
  '#2563eb',
  '#0891b2',
  '#16a34a',
  '#ca8a04',
  '#ea580c',
  '#dc2626',
  '#c026d3',
  '#7c3aed',
  '#4f46e5',
  '#0f766e',
];

export async function analyzeFunctionModules(
  nodes: Array<{ name: string; description: string; file: string }>,
  projectContext: {
    summary: string;
    primaryLanguage: string;
    techStack: string[];
  },
): Promise<{ result: FunctionModule[]; rawRequest: unknown; rawResponse: unknown }> {
  const messages: AiChatMessage[] = [
    {
      role: 'system',
      content: '你是一名资深软件架构师。请严格输出 JSON，不要输出额外解释。',
    },
    {
      role: 'user',
      content: `
请基于下面的项目信息和函数节点列表，对函数进行功能模块划分。

项目简介: ${projectContext.summary}
编程语言: ${projectContext.primaryLanguage}
技术栈: ${projectContext.techStack.join('、') || '未识别'}

函数节点列表:
${nodes.map((node) => `- ${node.name} | ${node.file} | ${node.description}`).join('\n')}

请只返回 JSON，格式如下:
{
  "modules": [
    {
      "name": "模块名称",
      "description": "中文模块说明",
      "functionNames": ["函数A", "函数B"]
    }
  ]
}

要求:
1. 模块数量不超过 10 个。
2. 尽量覆盖所有函数节点，每个函数只能归属一个最合适的模块。
3. 模块名称和 description 必须使用中文。
4. functionNames 里只能使用上面给出的函数名原文。
5. 不要输出 JSON 之外的任何内容。
      `.trim(),
    },
  ];

  try {
    const { result, rawRequest, rawResponse } = await requestJson<ModuleAnalysisResult>(messages);
    const modules = (result.modules || []).slice(0, 10).map((module, index) => ({
      id: `module-${index + 1}`,
      name: module.name,
      description: module.description,
      functionNames: Array.from(new Set(module.functionNames || [])),
      color: MODULE_COLOR_PALETTE[index % MODULE_COLOR_PALETTE.length],
    }));

    return {
      result: modules,
      rawRequest,
      rawResponse,
    };
  } catch (error) {
    console.error('Failed to analyze function modules:', error);
    return {
      result: [],
      rawRequest: { messages },
      rawResponse: error,
    };
  }
}
