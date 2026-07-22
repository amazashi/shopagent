import type { SelectedAudio, SelectedVideo } from '../../components/digital-human/DigitalHumanFormFields';

export type VoiceDrivenFormState = {
  selectedVideo?: SelectedVideo | null;
  selectedAudio?: SelectedAudio | null;
};

export const VOICE_DRIVEN_PATH = '/digital-human/voice-driven';
