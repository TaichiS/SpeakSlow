const { ipcMain } = require("electron");
const { loadAISettings, validAIConfig } = require("../../utils/aiModels.mjs");

module.exports = function register(ctx) {
  ipcMain.handle("save-ai-config", (_event, config) => {
    if (!validAIConfig(config)) throw new Error("AI 設定不完整");
    ctx.databaseManager.saveAIConfig(loadAISettings(config));
    return { success: true };
  });

  // AI文本处理（實作在 aiTextProcessor.js）
  ipcMain.handle("process-text", async (event, text, mode = 'optimize') => {
    return await ctx.aiProcessor.processTextWithAI(text, mode);
  });

  ipcMain.handle("check-ai-status", async (event, testConfig = null) => {
    return await ctx.aiProcessor.checkAIStatus(testConfig);
  });
};
