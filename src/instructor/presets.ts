/**
 * Services Brain can talk to without any setup beyond a key. They all accept the same
 * kind of request, so only the address and the model's name differ. Model names change
 * often: the learner always sees the name and can change it.
 */
export interface ModelPreset {
  id: string;
  label: string;
  apiUrl: string;
  /** A model that worked when this was written. */
  model?: string;
  /** What such a name looks like, when there is no good default. */
  example?: string;
}

export const PRESETS: ModelPreset[] = [
  { id: 'zai-coding', label: 'Z.ai, GLM Coding Plan', apiUrl: 'https://api.z.ai/api/coding/paas/v4', model: 'glm-5.4' },
  { id: 'zai', label: 'Z.ai, pay as you go', apiUrl: 'https://api.z.ai/api/paas/v4', model: 'glm-5.3' },
  { id: 'deepseek', label: 'DeepSeek', apiUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'openai', label: 'OpenAI', apiUrl: 'https://api.openai.com/v1', example: 'gpt-4.1-mini' },
  { id: 'openrouter', label: 'OpenRouter: many services through one key', apiUrl: 'https://openrouter.ai/api/v1', example: 'deepseek/deepseek-chat' },
  { id: 'ollama', label: 'Ollama: a model running on this computer', apiUrl: 'http://127.0.0.1:11434/v1', example: 'qwen2.5-coder:7b' },
  { id: 'other', label: 'Another service that speaks the same format', apiUrl: '', example: '' },
];
