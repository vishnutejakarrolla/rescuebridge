export type SupportedVoiceLanguageCode = 'en' | 'hi' | 'te' | 'pa';

export interface VoiceLanguageOption {
  code: SupportedVoiceLanguageCode;
  name: string;
  nativeLabel: string;
  bcp47: string;
}

export const SUPPORTED_VOICE_LANGUAGES: VoiceLanguageOption[] = [
  {
    code: 'en',
    name: 'English',
    nativeLabel: 'English',
    bcp47: 'en-IN',
  },
  {
    code: 'hi',
    name: 'Hindi',
    nativeLabel: 'हिन्दी (Hindi)',
    bcp47: 'hi-IN',
  },
  {
    code: 'te',
    name: 'Telugu',
    nativeLabel: 'తెలుగు (Telugu)',
    bcp47: 'te-IN',
  },
  {
    code: 'pa',
    name: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ (Punjabi)',
    bcp47: 'pa-IN',
  },
];

export function getVoiceLanguageMeta(
  code?: string | null
): VoiceLanguageOption {
  return (
    SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === code) ??
    SUPPORTED_VOICE_LANGUAGES[0]
  );
}
