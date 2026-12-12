const APP_NAME = 'emoticon pet';
const APP_ID = 'com.kkeist.emoticonpet';

const DEFAULT_PROVIDER_ID = 'lmstudio';

const DEFAULT_SETTINGS = {
  lang: 'zh',
  providerId: DEFAULT_PROVIDER_ID,
  profiles: {
    lmstudio: {
      url: 'http://127.0.0.1:1234/v1',
      apiKey: '',
      model: ''
    }
  },
  temperature: 0.82,
  maxTokens: 85,
  disableThinking: true,
  compressEnabled: true,
  compressThreshold: 24,
  compressKeepRecent: 10,
  senseActiveWindow: true,
  senseScreenOcr: false,
  autoOcrOnChat: false,
  shortcutDir: '',
  theme: 'bw-light',
  openCharIds: []
};

const WINDOW_DEFAULTS = {
  manager: { width: 960, height: 680, minWidth: 760, minHeight: 540 },
  pet: { width: 440, height: 140 }
};

module.exports = {
  APP_NAME,
  APP_ID,
  DEFAULT_PROVIDER_ID,
  DEFAULT_SETTINGS,
  WINDOW_DEFAULTS
};
