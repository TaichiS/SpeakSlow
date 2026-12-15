import React, { useState } from "react";
import { Eye, EyeOff, Loader2, Save, TestTube } from "lucide-react";
import { toast } from "sonner";
import {
  AI_MODES, OPENAI, GEMINI, DEEPSEEK, changeEndpoint, isOllama, selectMode, validAIConfig,
} from "../utils/aiModels.mjs";

// 舊版選項和其他相容服務仍可在自訂模式選用。
const providers = [
  { name: "OpenAI", url: OPENAI, models: ["gpt-4o-mini", "gpt-4o"] },
  { name: "Gemini", url: GEMINI, models: ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash-lite"] },
  { name: "DeepSeek", url: DEEPSEEK, models: ["deepseek-flash", "deepseek-v4-pro"] },
];
const inputStyle = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white";
const labelStyle = "block text-sm font-medium mb-1";
const hintStyle = "text-xs leading-5 text-gray-500 dark:text-gray-400";

export default function AISettings({ settings, setSettings, onToggle, t }) {
  const [showKey, setShowKey] = useState(false);
  const [pending, setPending] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const { aiMode, ai_base_url, ai_model, ai_api_key, enable_ai_optimization } = settings;
  const local = isOllama(ai_base_url);
  const config = { ai_base_url, ai_model, ai_api_key: local ? '' : ai_api_key };
  const valid = validAIConfig(config);
  const update = patch => {
    setTestResult(null);
    if ('ai_base_url' in patch) setShowKey(false);
    setSettings(prev => ({ ...prev, ...patch }));
  };

  const submit = async action => {
    if (!valid || pending) return;
    setPending(action);
    try {
      if (action === 'test') {
        setTestResult(null);
        setTestResult(await window.electronAPI.checkAIStatus(config));
      } else {
        await window.electronAPI.saveAIConfig(config);
        toast.success(t('settings.saveSuccess'));
      }
    } catch {
      toast.error(t(action === 'test' ? 'settings.testFailed' : 'settings.saveFailed'));
    } finally {
      setPending(null);
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6 text-gray-900 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">{t('settings.aiConfig')}</h2>
        <label className="flex items-center gap-2 text-sm">
          {t('settings.enableAI')}
          <button type="button" role="switch" aria-checked={enable_ai_optimization}
            aria-label={t('settings.enableAI')} onClick={() => onToggle(!enable_ai_optimization)}
            className={`inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors ${enable_ai_optimization ? 'bg-blue-600' : 'bg-gray-400'}`}>
            <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${enable_ai_optimization ? 'translate-x-4' : ''}`} />
          </button>
        </label>
      </div>
      <p className={`mt-1 ${hintStyle}`}>{t('settings.aiConfigDesc')}</p>
      <fieldset disabled={!!pending} className="mt-5 space-y-4">
        <fieldset>
          <legend className={labelStyle}>{t('settings.aiModel')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(AI_MODES).map(([id, preset]) => (
              <label key={id} className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer focus-within:ring-2 focus-within:ring-blue-500 ${aiMode === id
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50'
                : 'border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700'}`}>
                <input type="radio" name="ai-mode" value={id} checked={aiMode === id}
                  className="accent-blue-600" onChange={() => update(selectMode(settings, id))} />
                <span>
                  <span className="block text-sm font-medium">{t('settings.aiModes.' + id)}</span>
                  <span className={hintStyle}>{id === 'custom' ? t('settings.compatibleApi') : preset.name}</span>
                </span>
              </label>
            ))}
          </div>
          <p className={`mt-2 ${hintStyle}`}>{t('settings.aiHints.' + aiMode)}</p>
        </fieldset>

        {aiMode === 'custom' && (
          <div className="space-y-3">
            <select aria-label={t('settings.predefinedModel')} value="" className={inputStyle}
              onChange={event => {
                const model = event.target.value;
                const provider = providers.find(item => item.models.includes(model));
                if (provider) update({ ...changeEndpoint(settings, provider.url), ai_model: model });
              }}>
              <option value="" disabled>{t('settings.predefinedModel')}</option>
              {providers.map(({ name, models }) => (
                <optgroup key={name} label={name}>
                  {models.map(model => <option key={model} value={model}>{model}</option>)}
                </optgroup>
              ))}
            </select>
            <label className="block">
              <span className={labelStyle}>{t('settings.baseUrl')}</span>
              <input type="url" className={inputStyle} value={ai_base_url} placeholder={OPENAI}
                onChange={event => update(changeEndpoint(settings, event.target.value))} />
            </label>
          </div>
        )}
        {(aiMode === 'custom' || aiMode === 'local') && (
          <label className="block">
            <span className={labelStyle}>{t('settings.customModel')}</span>
            <input className={inputStyle} value={ai_model} list={local ? 'ollama-models' : undefined}
              onChange={event => update({ ai_model: event.target.value })} />
            {local && <datalist id="ollama-models">
              {['qwen2.5', 'qwen2.5:3b', 'llama3.2'].map(name => <option key={name} value={name} />)}
            </datalist>}
          </label>
        )}

        {!local && (
          <div>
            <label htmlFor="ai-api-key" className={labelStyle}>{t('settings.apiKey')}</label>
            <div className="relative">
              <input id="ai-api-key" type={showKey ? 'text' : 'password'} value={ai_api_key}
                autoComplete="off" className={`${inputStyle} pr-10`} placeholder={t('settings.apiKeyPlaceholder')}
                onChange={event => update({ ai_api_key: event.target.value })} />
              <button type="button" aria-label={t('settings.showKey')} aria-pressed={showKey}
                onClick={() => setShowKey(!showKey)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">
                {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <p className={`mt-1 ${hintStyle} break-all`}>{t('settings.apiKeyDesc', { url: ai_base_url })}</p>
            <button type="button" className="text-xs text-blue-600 hover:underline dark:text-blue-400"
              onClick={() => window.electronAPI?.openExternal?.('https://jeffrey0117.github.io/SpeakSlow/#/guide')}>
              {t('settings.aiSetupHelp')} →
            </button>
          </div>
        )}
        {testResult && (
          <div role="status" className={`break-words rounded-lg p-3 text-sm ${testResult.available
            ? 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300'
            : 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300'}`}>
            {testResult.available
              ? t('settings.testSuccess') + ' · ' + testResult.model
              : testResult.error || t('settings.testFailed')}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-gray-700">
          <button type="button" onClick={() => submit('test')} disabled={!valid || !!pending}
            className="flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:hover:bg-gray-700">
            {pending === 'test' ? <Loader2 size={16} className="animate-spin" /> : <TestTube size={16} />}
            {t(pending === 'test' ? 'settings.testing' : 'settings.testConfig')}
          </button>
          <button type="button" onClick={() => submit('save')} disabled={!valid || !!pending}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-50">
            {pending === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {t(pending === 'save' ? 'settings.saving' : 'settings.saveSettings')}
          </button>
        </div>
        <p className={hintStyle}>{t(valid ? 'settings.testConfigDesc' : 'settings.configIncompleteDesc')}</p>
      </fieldset>
    </section>
  );
}
