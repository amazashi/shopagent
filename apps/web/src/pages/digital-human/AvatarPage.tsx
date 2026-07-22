import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AvatarPanel,
  SelectedFooter,
} from '../../components/digital-human/DigitalHumanFormFields';
import { useAssetLibrary } from '@/hooks/useAssetLibrary';
import { TEXT_CHANNEL_PATH } from './textChannelForm';

type AvatarLocationState = {
  returnTo?: string;
  currentVideoId?: string;
  preserved?: Record<string, unknown>;
};

export function AvatarPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state ?? {}) as AvatarLocationState;
  const returnTo = locationState.returnTo ?? TEXT_CHANNEL_PATH;
  const preserved = locationState.preserved ?? {};
  const { items, getById } = useAssetLibrary('avatar');

  const initialSelectedId = useMemo(() => {
    if (locationState.currentVideoId) return locationState.currentVideoId;
    return items.find((item) => item.status === 'ready')?.id ?? 'avatar_2';
  }, [locationState.currentVideoId, items]);

  const [selectedId, setSelectedId] = useState(initialSelectedId);

  useEffect(() => {
    if (items.length > 0 && !items.some((item) => item.id === selectedId)) {
      const firstReady = items.find((item) => item.status === 'ready');
      if (firstReady) setSelectedId(firstReady.id);
    }
  }, [items, selectedId]);

  const returnWithSelection = (id: string) => {
    const avatar = getById(id);
    if (!avatar?.previewUrl) return;

    navigate(returnTo, {
      replace: true,
      state: {
        ...preserved,
        selectedVideo: {
          id: avatar.id,
          name: avatar.name,
          image: avatar.previewUrl,
        },
      },
    });
  };

  const handleSelect = (id: string) => {
    setSelectedId(id);
    returnWithSelection(id);
  };

  const handleConfirm = () => {
    returnWithSelection(selectedId);
  };

  return (
    <div className="ws-dh-picker-page">
      <AvatarPanel selectedAvatarId={selectedId} onSelectAvatar={handleSelect} />
      <SelectedFooter onConfirm={handleConfirm} />
    </div>
  );
}
