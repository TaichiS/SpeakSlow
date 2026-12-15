const assert = require("node:assert/strict");
const test = require("node:test");
const Database = require("better-sqlite3");
const DatabaseManager = require("../src/helpers/database");
const AITextProcessor = require("../src/helpers/aiTextProcessor");
const { buildPrompts } = require("../src/helpers/aiPrompts");
const {
  AI_MODES, OPENAI, GEMINI, OLLAMA, loadAISettings, changeEndpoint, selectMode, validAIConfig, dictationMode,
} = require("../src/utils/aiModels.mjs");

const original = { ai_base_url: OPENAI, ai_model: "gpt-4o-mini", ai_api_key: "test-only" };

// 所有回覆都在行程內模擬，不連線、不讀取使用者的設定或逐字稿。
function harness(t, config, choice = { message: { content: "測試成功" } }) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url, headers: options.headers, ...JSON.parse(options.body) });
    return { ok: true, json: async () => ({ choices: [choice] }) };
  });
  const processor = new AITextProcessor({ getSetting: key => config[key] }, { info() {}, error() {} });
  return { processor, requests };
}

test("新設定預設 Terra，既有模型和自訂代理端點原樣保留", () => {
  assert.equal(loadAISettings().aiMode, "balanced");
  assert.equal(loadAISettings().ai_model, "gpt-6.1-terra");
  assert.deepEqual(loadAISettings(original), { ...original, aiMode: "custom" });
  const proxy = { ...original, ai_model: "gpt-6-luna", ai_base_url: "https://example.org/v1" };
  assert.deepEqual(loadAISettings(proxy), { ...proxy, aiMode: "custom" });
  assert.equal(loadAISettings({ ...original, ai_model: "gpt-6-luna", ai_base_url: OPENAI + "/" }).aiMode, "fast");
});

test("不同服務間切換或手動編輯網址時不攜帶舊金鑰", () => {
  assert.equal(selectMode(original, "fast").ai_api_key, "test-only");
  assert.equal(selectMode(original, "economy").ai_api_key, "");
  assert.equal(selectMode(original, "local").ai_api_key, "");
  assert.equal(changeEndpoint(original, OPENAI + ".other").ai_api_key, "");
  assert.equal(loadAISettings({ ...original, ai_base_url: OLLAMA }).ai_api_key, "");
  assert.equal(validAIConfig({ ...original, ai_base_url: OLLAMA, ai_api_key: "" }), true);
  for (const url of [OPENAI, OLLAMA + ".example.com", "https://localhost:11434.example.org/v1"]) {
    assert.equal(validAIConfig({ ...original, ai_base_url: url, ai_api_key: "" }), false);
  }
  assert.equal(validAIConfig({ ...original, ai_model: " " }), false);
  assert.equal(validAIConfig({ ...original, ai_base_url: "file:///tmp" }), false);
});

for (const [id, expected] of [["fast","none"], ["balanced","none"], ["quality","low"], ["economy","minimal"]]) {
  test(`${id} 測試與正式潤飾使用相符的端點、推理等級和輸出上限參數`, async t => {
    const preset = AI_MODES[id];
    const config = { ...selectMode(original, id), ai_api_key: "fake-key" };
    const { processor, requests } = harness(t, config);
    assert.equal((await processor.checkAIStatus(config)).available, true);
    assert.equal((await processor.processTextWithAI("週末再確認")).success, true);
    assert.equal(requests.length, 2);
    for (const req of requests) {
      assert.equal(req.model, preset.model);
      assert.equal(req.url, (id === "economy" ? GEMINI : OPENAI) + "/chat/completions");
      assert.equal(req.headers.Authorization, "Bearer fake-key");
      assert.equal(req.reasoning_effort, expected);
      assert.equal(req.temperature, undefined);
      assert.equal(req.stream, false);
      if (id === "economy") assert.ok(req.max_tokens > 0);
      else {
        assert.ok(req.max_completion_tokens > 0);
        assert.equal(req.max_tokens, undefined);
      }
    }
  });
}

test("Ollama 不需要金鑰，測試與潤飾都不送 Authorization", async t => {
  const config = { ...original, ai_base_url: OLLAMA, ai_model: "qwen2.5:3b" };
  const { processor, requests } = harness(t, config);
  assert.equal((await processor.checkAIStatus({ ...config, ai_api_key: "" })).available, true);
  assert.equal((await processor.processTextWithAI("本機測試")).success, true);
  for (const req of requests) {
    assert.equal(req.url, OLLAMA + "/chat/completions");
    assert.equal(req.headers.Authorization, undefined);
    assert.equal(req.model, config.ai_model);
  }
});

test("自訂相容端點不重複附加路徑，保留原模型參數和操作指令", async t => {
  const config = { ...original, ai_base_url: "https://example.org/v1/chat/completions/" };
  const { processor, requests } = harness(t, config);
  await processor.checkAIStatus(config);
  await processor.processTextWithAI("文字", "freeform", "請翻譯選取文字");
  for (const req of requests) {
    assert.equal(req.url, "https://example.org/v1/chat/completions");
    assert.equal(req.reasoning_effort, undefined);
    assert.ok(req.max_tokens > 0);
  }
  assert.equal(requests[1].messages[1].content, "請翻譯選取文字");
});

test("缺金鑰不可把 DeepSeek 環境金鑰送往別家", async t => {
  const old = process.env.DEEPSEEK_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = old;
  });
  process.env.DEEPSEEK_API_KEY = "dummy";
  const { processor, requests } = harness(t, { ...original, ai_api_key: "" });
  assert.equal((await processor.processTextWithAI("文字")).success, false);
  assert.equal((await processor.checkAIStatus()).available, false);
  assert.equal(requests.length, 0);
});

test("截斷的潤飾結果視為失敗，錄音流程可退回原文", async t => {
  const { processor } = harness(t, original, { finish_reason: "length", message: { content: "不完整" } });
  assert.equal((await processor.processTextWithAI("完整句子")).success, false);
  assert.equal((await processor.checkAIStatus()).available, false);
});

test("只有推理而沒有回覆文字時，連線測試不可誤報成功", async t => {
  const { processor } = harness(t, original, { message: { content: "" } });
  assert.equal((await processor.checkAIStatus()).available, false);
});

test("繁中校訂保留中英混用與改口，長篇分段不摘要", () => {
  const text = "週末看著 Vue 3，呃不對，是 Vue 2。";
  const prompts = buildPrompts(text);
  assert.equal(dictationMode(text), "optimize");
  assert.equal(dictationMode(text.repeat(12)), "optimize_long");
  for (const mode of ["optimize", "optimize_long"]) {
    assert.match(prompts[mode], /台灣繁體中文/);
    assert.match(prompts[mode], /改口/);
    assert.match(prompts[mode], /不翻譯/);
    assert.ok(prompts[mode].endsWith(JSON.stringify(text)));
    assert.doesNotMatch(prompts[mode], /週末→周末|著→着/);
  }
  assert.match(prompts.optimize_long, /分段/);
});

test("模型設定在記憶體資料庫一次儲存，中途失敗時全部回復", t => {
  const manager = new DatabaseManager();
  manager.db = new Database(":memory:");
  t.after(() => manager.close());
  manager.createTables();
  manager.saveAIConfig(original);
  manager.db.exec("CREATE TRIGGER fail_key BEFORE INSERT ON settings WHEN NEW.key='ai_api_key' BEGIN SELECT RAISE(ABORT, 'test failure'); END;");
  assert.throws(() => manager.saveAIConfig(selectMode(original, "local")), /test failure/);
  for (const [key, value] of Object.entries(original)) assert.equal(manager.getSetting(key), value);
});
