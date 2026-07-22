import { useCallback, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
  GenerateActionBar,
  TextAreaField,
  VideoPreview,
} from '../../components/ecommerce/EcommerceFormFields';
import type { SelectedAudio, SelectedVideo } from '../../components/digital-human/DigitalHumanFormFields';
import {
  AudioUploadField,
  SubtitlesField,
  VideoSelectField,
  VoiceSelectField,
} from '../../components/digital-human/DigitalHumanFormFields';
import { DigitalHumanShell } from '../../components/digital-human/DigitalHumanShell';
import { QuoteBreakdown } from '@/features/billing/QuoteBreakdown';
import { getAuthErrorMessage } from '@/features/auth/AuthProvider';
import { useGenerationForm } from '@/hooks/useGenerationForm';
import {
  useClearFeatureParameters,
  usePersistentFeatureState,
} from '@/hooks/useFeatureParameters';
import { useI18n } from '../../i18n/context';
import { useAssetLibrary } from '@/hooks/useAssetLibrary';
import type { TextChannelFormState } from './textChannelForm';
import { TEXT_CHANNEL_PATH } from './textChannelForm';
import type { VoiceDrivenFormState } from './voiceDrivenForm';
import { VOICE_DRIVEN_PATH } from './voiceDrivenForm';
import type { HiflySubtitleParams } from '@/features/digital-human/subtitle-settings';

export function TextChannelPage() {
  const parameterScopeCode = 'digital_human_text';
  const { locale } = useI18n();
  const location = useLocation();
  const locationState = (location.state ?? {}) as TextChannelFormState;
  const [selectedVoice, setSelectedVoice] = usePersistentFeatureState(
    parameterScopeCode,
    'selectedVoice',
    locationState.selectedVoice ?? 'Default Style',
  );
  const [selectedVoiceId, setSelectedVoiceId] = usePersistentFeatureState<string | null>(
    parameterScopeCode,
    'selectedVoiceId',
    locationState.selectedVoiceId ?? null,
  );
  const [selectedVideo, setSelectedVideo] = usePersistentFeatureState<SelectedVideo | null>(
    parameterScopeCode,
    'selectedVideo',
    locationState.selectedVideo ?? null,
  );
  const [script, setScript] = usePersistentFeatureState(parameterScopeCode, 'script', '');
  const [subtitlesEnabled, setSubtitlesEnabled] = usePersistentFeatureState(
    parameterScopeCode,
    'subtitles',
    false,
  );
  const [subtitleFont] = usePersistentFeatureState<string | null>(
    parameterScopeCode,
    'subtitleFont',
    null,
  );
  const [subtitleSize] = usePersistentFeatureState<string | null>(
    parameterScopeCode,
    'subtitleSize',
    null,
  );
  const [subtitleFontColor] = usePersistentFeatureState<string | null>(
    parameterScopeCode,
    'subtitleFontColor',
    null,
  );
  const [subtitleStrokeColor] = usePersistentFeatureState<string | null>(
    parameterScopeCode,
    'subtitleStrokeColor',
    null,
  );
  const [subtitleProviderParams, setSubtitleProviderParams] =
    usePersistentFeatureState<HiflySubtitleParams | null>(
      parameterScopeCode,
      'subtitleProviderParams',
      locationState.subtitleProviderParams ?? null,
    );
  const clearParameters = useClearFeatureParameters(parameterScopeCode);
  const { items: voiceAssets } = useAssetLibrary('voice');
  const selectedVoiceAsset = voiceAssets.find(
    (item) => item.id === selectedVoiceId || item.name === selectedVoice,
  );

  useEffect(() => {
    if (selectedVoiceId) return;
    const firstProviderVoice = voiceAssets.find(
      (item) => item.scope === 'public' && item.status === 'ready',
    );
    if (!firstProviderVoice) return;
    setSelectedVoiceId(firstProviderVoice.id);
    setSelectedVoice(firstProviderVoice.name);
  }, [selectedVoiceId, setSelectedVoice, setSelectedVoiceId, voiceAssets]);

  useEffect(() => {
    if (locationState.selectedVoice !== undefined) {
      setSelectedVoice(locationState.selectedVoice);
    }
    if (locationState.selectedVoiceId !== undefined) {
      setSelectedVoiceId(locationState.selectedVoiceId);
    }
    if (locationState.selectedVideo) {
      setSelectedVideo(locationState.selectedVideo);
    }
    if (locationState.subtitleProviderParams !== undefined) {
      setSubtitleProviderParams(locationState.subtitleProviderParams);
    }
  }, [
    locationState.selectedVoice,
    locationState.selectedVoiceId,
    locationState.selectedVideo,
    locationState.subtitleProviderParams,
    setSelectedVoice,
    setSelectedVoiceId,
    setSelectedVideo,
    setSubtitleProviderParams,
  ]);

  const preserved = { selectedVoice, selectedVoiceId, selectedVideo };

  const buildQuotePayload = useCallback(() => {
    if (!script.trim() || !selectedVideo || !selectedVoiceId) return null;
    return { duration: 30, resolution: '1080P', featureMultiplier: 1 };
  }, [script, selectedVideo, selectedVoiceId]);

  const buildInput = useCallback(
    () => ({
      script: script.trim(),
      avatarId: selectedVideo?.id,
      voice: selectedVoice,
      voiceId: selectedVoiceId ?? undefined,
      subtitlesEnabled,
      subtitleStyle: subtitlesEnabled
        ? {
            font: subtitleFont ?? undefined,
            size: subtitleSize ?? undefined,
            fontColor: subtitleFontColor ?? undefined,
            strokeColor: subtitleStrokeColor ?? undefined,
            position: subtitleProviderParams
              ? {
                  x: subtitleProviderParams.st_pos_x,
                  y: subtitleProviderParams.st_pos_y,
                }
              : undefined,
            width: subtitleProviderParams?.st_width,
            height: subtitleProviderParams?.st_height,
          }
        : undefined,
      hiflySubtitle:
        subtitlesEnabled && subtitleProviderParams ? subtitleProviderParams : undefined,
    }),
    [
      script,
      selectedVideo,
      selectedVoice,
      selectedVoiceId,
      subtitlesEnabled,
      subtitleFont,
      subtitleSize,
      subtitleFontColor,
      subtitleStrokeColor,
      subtitleProviderParams,
    ],
  );

  const generation = useGenerationForm({
    featureCode: 'digital_human',
    parameterScopeCode,
    defaultModelCode: 'hifly-digital-human',
    buildQuotePayload,
    buildInput,
  });

  const displayError = generation.error
    ? getAuthErrorMessage(new Error(generation.error), locale)
    : null;

  const footer = useMemo(
    () => (
      <div className="ws-ev-footer-stack">
        <QuoteBreakdown quote={generation.quote} loading={generation.quoting} locale={locale} />
        <GenerateActionBar
          models={generation.models}
          modelCode={generation.modelCode}
          onModelChange={generation.setModelCode}
          modelsLoading={generation.modelsLoading}
          points={generation.quote?.credits ?? 68}
          onGenerate={() => void generation.generate()}
          generating={generation.generating}
          disabled={
            !generation.canGenerate ||
            !script.trim() ||
            !selectedVideo ||
            !selectedVoiceId
          }
          onClear={() => {
            clearParameters();
            generation.reset();
          }}
          error={displayError}
        />
      </div>
    ),
    [
      generation,
      locale,
      script,
      selectedVideo,
      selectedVoiceId,
      clearParameters,
      displayError,
    ],
  );

  return (
    <DigitalHumanShell
      featureCode={parameterScopeCode}
      preview={
        <VideoPreview
          task={generation.activeTask}
          loading={generation.generating}
          mediaType="video"
        />
      }
      actions={footer}
    >
      <VideoSelectField
        value={selectedVideo}
        preserved={preserved}
        returnTo={TEXT_CHANNEL_PATH}
        onClear={() => setSelectedVideo(null)}
      />
      <VoiceSelectField
        value={selectedVoice}
        voiceId={selectedVoiceId}
        previewUrl={selectedVoiceAsset?.previewUrl}
        preserved={preserved}
        returnTo={TEXT_CHANNEL_PATH}
      />
      <TextAreaField
        label="Enter Script"
        required
        placeholder="Please enter"
        showClear
        value={script}
        onChange={setScript}
      />
      <SubtitlesField
        enabled={subtitlesEnabled}
        onEnabledChange={setSubtitlesEnabled}
        selectedVideo={selectedVideo}
        returnTo={TEXT_CHANNEL_PATH}
      />
    </DigitalHumanShell>
  );
}

export function VoiceDrivenPage() {
  const parameterScopeCode = 'digital_human_voice';
  const { locale } = useI18n();
  const location = useLocation();
  const locationState = (location.state ?? {}) as VoiceDrivenFormState;
  const [selectedVideo, setSelectedVideo] = usePersistentFeatureState<SelectedVideo | null>(
    parameterScopeCode,
    'selectedVideo',
    locationState.selectedVideo ?? null,
  );
  const [selectedAudio, setSelectedAudio] = usePersistentFeatureState<SelectedAudio | null>(
    parameterScopeCode,
    'selectedAudio',
    locationState.selectedAudio ?? null,
  );
  const clearParameters = useClearFeatureParameters(parameterScopeCode);

  useEffect(() => {
    if (locationState.selectedVideo) {
      setSelectedVideo(locationState.selectedVideo);
    }
    if (locationState.selectedAudio !== undefined) {
      setSelectedAudio(locationState.selectedAudio);
    }
  }, [locationState.selectedVideo, locationState.selectedAudio, setSelectedVideo, setSelectedAudio]);

  useEffect(() => {
    return () => {
      if (selectedAudio?.url.startsWith('blob:')) {
        URL.revokeObjectURL(selectedAudio.url);
      }
    };
  }, [selectedAudio]);

  const preserved = { selectedVideo, selectedAudio };

  const buildQuotePayload = useCallback(() => {
    if (!selectedVideo || !selectedAudio?.assetId) return null;
    return { duration: 30, resolution: '1080P', featureMultiplier: 1 };
  }, [selectedVideo, selectedAudio]);

  const buildInput = useCallback(
    () => ({
      avatarId: selectedVideo?.id,
      audioAssetId: selectedAudio?.assetId,
    }),
    [selectedVideo, selectedAudio],
  );

  const generation = useGenerationForm({
    featureCode: 'digital_human',
    parameterScopeCode,
    defaultModelCode: 'hifly-digital-human',
    buildQuotePayload,
    buildInput,
  });

  const handleClear = useCallback(() => {
    if (selectedAudio?.url.startsWith('blob:')) {
      URL.revokeObjectURL(selectedAudio.url);
    }
    setSelectedVideo(null);
    setSelectedAudio(null);
    clearParameters();
    generation.reset();
  }, [selectedAudio, generation, clearParameters, setSelectedAudio, setSelectedVideo]);

  const handleAudioChange = (audio: SelectedAudio) => {
    if (selectedAudio?.url.startsWith('blob:')) {
      URL.revokeObjectURL(selectedAudio.url);
    }
    setSelectedAudio(audio);
  };

  const handleAudioClear = () => {
    if (selectedAudio?.url.startsWith('blob:')) {
      URL.revokeObjectURL(selectedAudio.url);
    }
    setSelectedAudio(null);
  };

  const displayError = generation.error
    ? getAuthErrorMessage(new Error(generation.error), locale)
    : null;

  const footer = useMemo(
    () => (
      <div className="ws-ev-footer-stack">
        <QuoteBreakdown quote={generation.quote} loading={generation.quoting} locale={locale} />
        <GenerateActionBar
          models={generation.models}
          modelCode={generation.modelCode}
          onModelChange={generation.setModelCode}
          modelsLoading={generation.modelsLoading}
          points={generation.quote?.credits ?? 68}
          onGenerate={() => void generation.generate()}
          generating={generation.generating}
          disabled={!generation.canGenerate || !selectedVideo || !selectedAudio?.assetId}
          onClear={handleClear}
          error={displayError}
        />
      </div>
    ),
    [generation, locale, selectedVideo, selectedAudio, handleClear, displayError],
  );

  return (
    <DigitalHumanShell
      featureCode={parameterScopeCode}
      preview={
        <VideoPreview
          task={generation.activeTask}
          loading={generation.generating}
          mediaType="video"
        />
      }
      actions={footer}
    >
      <VideoSelectField
        value={selectedVideo}
        preserved={preserved}
        returnTo={VOICE_DRIVEN_PATH}
        onClear={() => setSelectedVideo(null)}
      />
      <AudioUploadField
        value={selectedAudio}
        onChange={handleAudioChange}
        onClear={handleAudioClear}
      />
    </DigitalHumanShell>
  );
}
