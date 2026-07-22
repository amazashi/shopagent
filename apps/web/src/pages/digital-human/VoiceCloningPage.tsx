import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  SelectedFooter,
  VoiceCloningPanel,
} from '../../components/digital-human/DigitalHumanFormFields';
import { useAssetLibrary } from '@/hooks/useAssetLibrary';
import { useVoicePresets } from '@/hooks/useVoicePresets';
import type { TextChannelFormState } from './textChannelForm';
import { TEXT_CHANNEL_PATH } from './textChannelForm';

type VoiceCloningLocationState = TextChannelFormState & {
  returnTo?: string;
  currentVoice?: string;
  currentVoiceId?: string | null;
  preserved?: TextChannelFormState;
};

export function VoiceCloningPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state ?? {}) as VoiceCloningLocationState;
  const returnTo = locationState.returnTo ?? TEXT_CHANNEL_PATH;
  const preserved = locationState.preserved ?? {
    selectedVoice: locationState.selectedVoice,
    selectedVoiceId: locationState.selectedVoiceId,
    selectedVideo: locationState.selectedVideo,
  };
  const { items } = useAssetLibrary('voice');
  const { items: presets, getNameById, resolveIdByName } = useVoicePresets();

  const resolveVoiceId = useCallback(
    (name: string | undefined) => {
      if (!name) return null;
      const presetId = resolveIdByName(name);
      if (presetId) return presetId;
      return items.find((item) => item.name === name)?.id ?? null;
    },
    [items, resolveIdByName],
  );

  const initialSelectedId = useMemo(
    () => locationState.currentVoiceId ?? resolveVoiceId(locationState.currentVoice) ?? presets[0]?.id ?? 'preset-default',
    [locationState.currentVoiceId, locationState.currentVoice, presets, resolveVoiceId],
  );
  const [selectedId, setSelectedId] = useState(initialSelectedId);

  useEffect(() => {
    if (locationState.currentVoiceId) {
      setSelectedId(locationState.currentVoiceId);
      return;
    }
    const resolved = resolveVoiceId(locationState.currentVoice);
    if (resolved) setSelectedId(resolved);
  }, [locationState.currentVoiceId, locationState.currentVoice, resolveVoiceId]);

  const handleConfirm = () => {
    const presetName = getNameById(selectedId);
    const libraryName = items.find((item) => item.id === selectedId)?.name;
    navigate(returnTo, {
      replace: true,
      state: {
        ...preserved,
        selectedVoice: libraryName ?? presetName ?? presets[0]?.name ?? '',
        selectedVoiceId: selectedId,
      },
    });
  };

  return (
    <div className="ws-dh-picker-page">
      <VoiceCloningPanel selectedVoiceId={selectedId} onSelectVoice={setSelectedId} />
      <SelectedFooter onConfirm={handleConfirm} />
    </div>
  );
}
