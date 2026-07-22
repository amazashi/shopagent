import type { SelectedVideo } from '../../components/digital-human/DigitalHumanFormFields';
import type { HiflySubtitleParams } from '@/features/digital-human/subtitle-settings';

export type TextChannelFormState = {
  selectedVoice?: string;
  selectedVoiceId?: string | null;
  selectedVideo?: SelectedVideo | null;
  subtitleProviderParams?: HiflySubtitleParams | null;
};

export const TEXT_CHANNEL_PATH = '/digital-human/text-channel';
