const { buildPrompts } = require('./aiPrompts');
const { baseUrl, isOllama, loadAISettings, validAIConfig, DEEPSEEK } = require('../utils/aiModels.mjs');

// 測試和正式潤飾走相同的 API。推理模型的輸出上限也包含推理 token。
function requestOptions(model, testing) {
  if (/^gpt-6(?:[.-]|$)/.test(model)) {
    const noReasoning = /^gpt-6(?:-luna|\.1-terra)(?:-|$)/.test(model);
    return {
      reasoning_effort: noReasoning ? 'none' : 'low',
      max_completion_tokens: noReasoning ? (testing ? 128 : 4096) : (testing ? 1024 : 8192),
    };
  }
  if (model === 'gemini-3.5-flash-lite') {
    return { reasoning_effort: 'minimal', max_tokens: testing ? 512 : 4096 };
  }
  // 舊模型及其他 OpenAI 相容端點保留原本的參數。
  return { temperature: testing ? 0.1 : 0.3, max_tokens: testing ? 50 : 2000 };
}

class AITextProcessor {
  constructor(databaseManager, logger = console) {
    this.databaseManager = databaseManager;
    this.logger = logger;
  }

  _savedConfig() {
    const get = key => this.databaseManager.getSetting(key);
    const saved = { ai_api_key: get('ai_api_key'), ai_base_url: get('ai_base_url'), ai_model: get('ai_model') };
    // 環境變數只供 DeepSeek 本身使用，不能送到其他供應商或本機。
    if (!saved.ai_api_key && process.env.DEEPSEEK_API_KEY &&
        ((!saved.ai_base_url && !saved.ai_model) || baseUrl(saved.ai_base_url || '') === DEEPSEEK)) {
      saved.ai_api_key = process.env.DEEPSEEK_API_KEY;
      saved.ai_base_url = DEEPSEEK;
      saved.ai_model ||= 'deepseek-flash';
    }
    return loadAISettings(saved);
  }

  async _complete(config, messages, testing = false) {
    if (!validAIConfig(config)) throw new Error('請確認 API 網址、模型名稱與金鑰');
    const model = config.ai_model.trim();
    const url = baseUrl(config.ai_base_url);
    const headers = { 'Content-Type': 'application/json' };
    if (!isOllama(url)) headers.Authorization = `Bearer ${config.ai_api_key.trim()}`;

    const response = await fetch(`${url}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages, stream: false, ...requestOptions(model, testing) }),
      signal: AbortSignal.timeout(testing ? 20000 : 60000),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const errors = { 401: 'API 金鑰無效或已過期', 403: 'API 金鑰權限不足', 429: 'API 額度或呼叫頻率超限' };
      throw new Error(errors[response.status] || data?.error?.message || `API error: ${response.status}`);
    }
    const data = await response.json();
    const choice = data.choices?.[0];
    if (choice?.finish_reason === 'length') throw new Error('AI 輸出超過長度限制，未採用截斷的文字');
    const text = choice?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error('AI 未回傳可用文字');
    return { text: text.trim(), usage: data.usage, model };
  }

  _errorMessage(error) {
    if (['TimeoutError', 'AbortError'].includes(error.name)) return 'AI 請求逾時，請檢查連線與模型狀態';
    if (/ENOTFOUND|ECONNREFUSED|fetch failed/i.test(error.message)) return '無法連線到 AI 服務，請檢查網路與 API 端點';
    return error.message || 'AI 文字處理失敗';
  }

  // 只移除模型自行加上的前言與程式碼框。
  _stripAIPreamble(s) {
    let t = (s || '').trim();
    t = t.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
    const lines = t.split('\n');
    if (lines.length > 1) {
      const first = lines[0].trim();
      if (/[：:]\s*$/.test(first) && /(修正|優化|优化|以下|文本|結果|结果|根據|根据|如下|整理|here|following|result)/i.test(first)) {
        t = lines.slice(1).join('\n').trim();
      }
    }
    return t.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
  }

  async processTextWithAI(text, mode = 'optimize', customPrompt = null) {
    try {
      const config = this._savedConfig();
      const prompts = buildPrompts(text);
      const messages = [
        { role: 'system', content: '只輸出處理後的最終文字，省略前言、說明、標題和外層程式碼框。' },
        { role: 'user', content: customPrompt || prompts[mode] || prompts.optimize },
      ];
      this.logger.info('AI 文字處理', { model: config.ai_model, mode, inputChars: text.length });
      const result = await this._complete(config, messages);
      return { success: true, ...result, text: this._stripAIPreamble(result.text) };
    } catch (error) {
      this.logger.error('AI 文字處理失敗', { name: error.name });
      return { success: false, error: this._errorMessage(error) };
    }
  }

  async checkAIStatus(testConfig = null) {
    try {
      const result = await this._complete(testConfig || this._savedConfig(), [
        { role: 'user', content: '請只回覆「測試成功」。' },
      ], true);
      return { available: true, status: 'connected', model: result.model, response: result.text, usage: result.usage };
    } catch (error) {
      return { available: false, error: this._errorMessage(error) };
    }
  }
}

module.exports = AITextProcessor;
