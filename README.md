# GitLens

GitLens 是一个面向 GitHub 仓库的代码结构分析与可视化工具。输入仓库地址后，应用会拉取文件树，调用 OpenAI 兼容模型分析项目结构、入口文件、函数调用链，并生成可持久化的项目分析工程文件。

## 功能特性

- GitHub 仓库文件树浏览
- AI 项目摘要、编程语言和技术栈识别
- 候选入口文件分析与主入口验证
- 函数调用链递归分析和全景图可视化
- 函数节点功能模块划分与模块高亮
- Agent 工作日志记录，展示工作流状态
- 项目分析工程文件自动生成并保存到 `localStorage`
- 首页历史分析记录，支持一键恢复历史结果

## 技术栈

- React 19
- TypeScript
- Vite
- Tailwind CSS
- D3
- lucide-react
- react-resizable-panels
- OpenAI-compatible Chat Completions API

## 本地运行

安装依赖：

```bash
npm install
```

复制环境变量文件：

```bash
copy .env.example .env.local
```

在 `.env.local` 中填写模型服务配置：

```env
VITE_AI_API_KEY="YOUR_API_KEY"
VITE_AI_BASE_URL="https://api.openai.com/v1"
VITE_AI_MODEL="gpt-4o-mini"
VITE_MAX_RECURSION_DEPTH=2
```

启动开发服务：

```bash
npm run dev
```

执行类型检查：

```bash
npm run lint
```

构建生产版本：

```bash
npm run build
```

## 环境变量

| 变量名 | 说明 |
| --- | --- |
| `VITE_AI_API_KEY` | 模型服务 API Key |
| `VITE_AI_BASE_URL` | OpenAI 兼容接口地址，例如 `https://api.openai.com/v1` |
| `VITE_AI_MODEL` | 使用的模型名称 |
| `VITE_MAX_RECURSION_DEPTH` | 函数调用链递归分析深度 |

## OpenAI 兼容服务

当前 AI 调用基于 OpenAI Chat Completions 兼容协议，常见可用服务包括：

- OpenAI: `https://api.openai.com/v1`
- OpenRouter: `https://openrouter.ai/api/v1`
- SiliconFlow: `https://api.siliconflow.cn/v1`

## 安全说明

当前版本是前端直连模型接口，`VITE_AI_API_KEY` 会出现在浏览器端构建产物中。请只在本地开发或可信环境中使用。生产环境建议增加后端代理层，由服务端保存 API Key 并转发模型请求。

`.env.local` 已通过 `.gitignore` 忽略，不要把真实 API Key 提交到 GitHub。

## 上传 GitHub 前检查

```bash
npm run lint
npm run build
git status --short
```

确认 `.env.local`、`node_modules/`、`dist/` 没有进入提交后，再推送到远程仓库。
