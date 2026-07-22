import { MockImageProvider } from './mock-image.provider';
import { OpenAiImageProvider } from './openai-image.provider';
import { DashScopeVideoProvider } from './dashscope-video.provider';
import { VolcSeedanceProvider } from './volc-seedance.provider';
import { ApilioVeoProvider } from './apilio-veo.provider';
import { DashScopeWanImageProvider } from './dashscope-wan-image.provider';
import { VolcSeedreamProvider } from './volc-seedream.provider';
import { SoundViewProvider } from './soundview.provider';
import { HiflyProvider } from './hifly.provider';
import type { AiProviderAdapter } from './types';

/**
 * Single-step task providers.
 * Real: OpenAI-compatible image (gpt-image);
 *       DashScope video (Wan / HappyHorse);
 *       Volc Seedance; Apilio Veo.
 * Else: mock.
 */
export class ProviderRegistry {
  private readonly mock = new MockImageProvider();
  private readonly openai = new OpenAiImageProvider();
  private readonly dashscopeVideo = new DashScopeVideoProvider();
  private readonly volcSeedance = new VolcSeedanceProvider();
  private readonly apilioVeo = new ApilioVeoProvider();
  private readonly dashscopeWanImage = new DashScopeWanImageProvider();
  private readonly volcSeedream = new VolcSeedreamProvider();
  private readonly soundview = new SoundViewProvider();
  private readonly hifly = new HiflyProvider();

  resolve(
    providerName: string,
    modelCode: string,
    providerModelCode?: string,
  ): AiProviderAdapter {
    void providerModelCode;
    return this.resolveForModel({
      provider: providerName,
      modelCode,
      providerModelCode: providerModelCode ?? modelCode,
    });
  }

  resolveForModel(model: {
    provider: string;
    modelCode: string;
    providerModelCode: string;
  }): AiProviderAdapter {
    const mode = process.env.PROVIDER_DEFAULT ?? 'auto';

    if (mode === 'mock') {
      return this.mock;
    }

    if (mode === 'openai') {
      if (!this.openai.isConfigured()) {
        throw new Error('PROVIDER_DEFAULT=openai but image API credentials are missing');
      }
      return this.openai;
    }

    const provider = model.provider.toLowerCase();
    const code = model.modelCode.toLowerCase();

    if (this.soundview.supportsModel(model.modelCode, model.provider)) {
      if (this.soundview.isConfigured()) return this.soundview;
      throw new Error(`SoundView credentials are missing for ${model.modelCode}`);
    }

    if (this.hifly.supportsModel(model.modelCode, model.provider)) {
      if (this.hifly.isConfigured()) return this.hifly;
      throw new Error(`HiFly credentials are missing for ${model.modelCode}`);
    }

    // Images — route before the broad Wan/Volc video matchers.
    if (this.dashscopeWanImage.supportsModel(model.modelCode, model.provider)) {
      if (this.dashscopeWanImage.isConfigured()) return this.dashscopeWanImage;
      console.warn(`[provider] DASHSCOPE_API_KEY missing for ${model.modelCode}, mock fallback`);
      return this.mock;
    }

    if (this.volcSeedream.supportsModel(model.modelCode, model.provider)) {
      if (this.volcSeedream.isConfigured()) return this.volcSeedream;
      console.warn(`[provider] VOLCENGINE_API_KEY missing for ${model.modelCode}, mock fallback`);
      return this.mock;
    }

    // Video — DashScope Wan / HappyHorse
    if (this.dashscopeVideo.supportsModel(model.modelCode, model.provider)) {
      if (this.dashscopeVideo.isConfigured()) {
        return this.dashscopeVideo;
      }
      console.warn(
        `[provider] DashScope video key missing for ${model.modelCode}, mock fallback`,
      );
      return this.mock;
    }

    // Video — Volc Seedance
    if (this.volcSeedance.supportsModel(model.modelCode, model.provider)) {
      if (this.volcSeedance.isConfigured()) {
        return this.volcSeedance;
      }
      console.warn(
        `[provider] VOLCENGINE_API_KEY missing for ${model.modelCode}, mock fallback`,
      );
      return this.mock;
    }

    // Video — Apilio Veo
    if (this.apilioVeo.supportsModel(model.modelCode, model.provider)) {
      if (this.apilioVeo.isConfigured()) {
        return this.apilioVeo;
      }
      console.warn(
        `[provider] APILIO_API_KEY missing for ${model.modelCode}, mock fallback`,
      );
      return this.mock;
    }

    const looksLikeOpenAiImage =
      provider === 'openai' ||
      provider === 'openai_hk' ||
      code.includes('gpt-image') ||
      (provider === 'apilio' && code.includes('gpt-image'));

    if (looksLikeOpenAiImage && this.openai.isConfigured()) {
      return this.openai;
    }

    if (looksLikeOpenAiImage && !this.openai.isConfigured()) {
      console.warn(`[provider] image keys missing for ${model.modelCode}, mock fallback`);
    } else {
      console.warn(
        `[provider] ${model.provider}/${model.modelCode} has no worker adapter yet → mock`,
      );
    }

    return this.mock;
  }

  defaultProvider(): AiProviderAdapter {
    const mode = process.env.PROVIDER_DEFAULT ?? 'auto';
    if (mode === 'mock') return this.mock;
    if (this.openai.isConfigured()) return this.openai;
    return this.mock;
  }
}
