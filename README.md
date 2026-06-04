# GitLens

这是一个用于分析 GitHub 仓库结构的前端项目，现在已经改为通过通用的 OpenAI 兼容模型接口来完成 AI 分析能力，不再依赖 Google AI Studio 的 Gemini 注入环境。

## 本地运行

1. 安装依赖：
   `npm install`
2. 复制环境变量文件并填写模型接口配置：
   `copy .env.example .env.local`
3. 在 `.env.local` 中配置以下字段：
   `VITE_AI_API_KEY`
   `VITE_AI_BASE_URL`
   `VITE_AI_MODEL`
4. 启动项目：
   `npm run dev`

## 环境变量说明

- `VITE_AI_API_KEY`: 你的模型服务 API Key
- `VITE_AI_BASE_URL`: 模型服务基础地址，要求兼容 OpenAI `chat/completions` 接口
- `VITE_AI_MODEL`: 使用的模型名称，例如 `gpt-4o-mini`
- `VITE_MAX_RECURSION_DEPTH`: 调用关系递归分析深度

## 兼容说明

当前 AI 调用方式基于 OpenAI 兼容协议，常见可用服务包括：

- OpenAI: `https://api.openai.com/v1`
- OpenRouter: `https://openrouter.ai/api/v1`
- SiliconFlow: `https://api.siliconflow.cn/v1`

注意：当前版本为前端直连模型接口，因此 `API Key` 会暴露在浏览器端环境变量中。如果你后续需要更安全的方案，可以继续加一个服务端代理层。
