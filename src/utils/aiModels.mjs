// 主行程與設定頁共用。既有安裝只靠模型和端點還原模式，不改寫已儲存的選擇。
export const OPENAI = 'https://api.openai.com/v1';
export const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai';
export const OLLAMA = 'http://localhost:11434/v1';
export const DEEPSEEK = 'https://api.deepseek.com';

export function dictationMode(text) {
  const trimmed = text.trim();
  return trimmed.length > 150 || trimmed.split(/\s+/).length > 30 ? 'optimize_long' : 'optimize';
}

export const AI_MODES = {
  fast: { name: 'GPT-6 Luna', model: 'gpt-6-luna', url: OPENAI },
  balanced: { name: 'GPT-6.1 Terra', model: 'gpt-6.1-terra', url: OPENAI },
  quality: { name: 'GPT-6.2 Sol', model: 'gpt-6.2-sol', url: OPENAI },
  economy: { name: 'Gemini 3.5 Flash-Lite', model: 'gemini-3.5-flash-lite', url: GEMINI },
  local: { name: 'Ollama', model: 'qwen2.5', url: OLLAMA },
  custom: { name: 'OpenAI-compatible' },
};

export function baseUrl(url) {
  return url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
}

export function isOllama(url) {
  return [OLLAMA, 'http://127.0.0.1:11434/v1', 'http://[::1]:11434/v1'].includes(baseUrl(url));
}

export function loadAISettings(saved = {}) {
  const url = baseUrl(saved.ai_base_url || OPENAI);
  const model = saved.ai_model?.trim() || AI_MODES.balanced.model;
  const mode = isOllama(url) ? 'local' : Object.keys(AI_MODES).find(id =>
    AI_MODES[id].url === url && AI_MODES[id].model === model
  ) || 'custom';
  return {
    aiMode: mode,
    ai_base_url: url,
    ai_model: model,
    ai_api_key: mode === 'local' ? '' : saved.ai_api_key || '',
  };
}

// 編輯自訂端點時也要清除舊金鑰，不能只防下拉選單切換供應商。
export function changeEndpoint(current, url) {
  const keepKey = baseUrl(url) === baseUrl(current.ai_base_url) && !isOllama(url);
  return { ai_base_url: url, ai_api_key: keepKey ? current.ai_api_key : '' };
}

export function selectMode(current, id) {
  if (id === 'custom') return { aiMode: id };
  const { model, url } = AI_MODES[id];
  return { aiMode: id, ai_model: model, ...changeEndpoint(current, url) };
}

export function validAIConfig({ ai_base_url, ai_api_key, ai_model }) {
  try {
    const url = new URL(ai_base_url);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      !url.search && !url.hash && !!ai_model?.trim() && (isOllama(ai_base_url) || !!ai_api_key?.trim());
  } catch {
    return false;
  }
}
