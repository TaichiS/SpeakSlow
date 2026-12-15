import { useState, useCallback } from 'react';
import { useTranslation } from '../i18n';
import { dictationMode } from '../utils/aiModels.mjs';

/**
 * 文本处理Hook
 * 使用可配置的AI模型进行文本处理
 */
export const useTextProcessing = () => {
  const { t } = useTranslation();
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState(null);

  // 处理并保存转录的函数
  const handleTranscription = useCallback(async (transcriptionData, useAI) => {
    const { raw_text, duration, file_size } = transcriptionData;

    if (!raw_text || raw_text.trim().length === 0) {
      setError(t('errors.emptyTranscriptionText'));
      return null;
    }

    setIsProcessing(true);
    setError(null);

    let processed_text = null;
    let finalData = { ...transcriptionData, text: raw_text };

    if (useAI) {
      try {
        const actualMode = dictationMode(raw_text);
        if (window.electronAPI && window.electronAPI.log) {
          window.electronAPI.log('info', '开始AI文本优化:', {
            inputChars: raw_text.length,
            mode: actualMode,
          });
        }
        
        const result = await window.electronAPI.processText(raw_text, actualMode);

        if (result && result.success) {
          processed_text = result.text;
          finalData.processed_text = processed_text;
          // 如果AI优化后的文本与原始文本不同，则将优化后的文本作为主文本
          if (processed_text && processed_text.trim() !== raw_text.trim()) {
            finalData.text = processed_text;
          }
          if (window.electronAPI && window.electronAPI.log) {
            window.electronAPI.log('info', 'AI文本优化成功', { outputChars: processed_text.length });
          }
        } else {
          if (window.electronAPI && window.electronAPI.log) {
            window.electronAPI.log('error', 'AI文本优化失败:', result);
          }
          setError(result?.error || t('errors.aiOptimizeFailed'));
        }
      } catch (err) {
        const errorMessage = err.message || t('errors.aiUnknownError');
        setError(errorMessage);
        if (window.electronAPI && window.electronAPI.log) {
          window.electronAPI.log('error', 'AI文本优化捕获到错误:', err);
        }
      }
    }

    try {
      if (window.electronAPI) {
        if (window.electronAPI && window.electronAPI.log) {
          window.electronAPI.log('info', '准备保存转录数据:', { chars: finalData.text.length });
        }
        const savedResult = await window.electronAPI.saveTranscription(finalData);
        if (window.electronAPI && window.electronAPI.log) {
          window.electronAPI.log('info', '转录数据保存成功:', savedResult);
        }
        return { ...finalData, id: savedResult.lastInsertRowid };
      }
    } catch (err) {
      const errorMessage = err.message || t('errors.saveUnknownError');
      setError(errorMessage);
      if (window.electronAPI && window.electronAPI.log) {
        window.electronAPI.log('error', '保存转录数据失败:', err);
      }
      return null;
    } finally {
      setIsProcessing(false);
    }
  }, [t]);

  return {
    handleTranscription,
    isProcessing,
    error
  };
};
