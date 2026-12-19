import {
  Laptop,
  Mic,
  MicOff,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useLanguage } from '../../hooks/useLanguage';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';

export function DeviceControlPanel() {
  const { t } = useLanguage();
  const {
    browserCapabilities,
    refreshBrowserCapabilities,
    voiceListening,
    lastVoiceTranscript,
    voiceError,
    toggleVoiceListening,
  } = useMusicPlayer();

  return (
    <div className="space-y-6">
      {/* Browser & PWA Device Capabilities */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Laptop className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.music.devicesTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.music.browserCapsTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={refreshBrowserCapabilities}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.music.refreshDevices}</span>
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">{t.music.mediaSessionLabel}</dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {browserCapabilities.mediaSessionSupported
                ? t.music.supportedLabel
                : t.music.unsupportedLabel}
            </dd>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">
              {t.music.keyboardMediaKeysLabel}
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {browserCapabilities.keyboardMediaKeysSupported
                ? t.music.supportedLabel
                : t.music.unsupportedLabel}
            </dd>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">
              {t.music.speechRecognitionLabel}
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {browserCapabilities.speechRecognitionSupported
                ? t.music.supportedLabel
                : t.music.unsupportedLabel}
            </dd>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">
              {t.music.microphonePermissionLabel}
            </dt>
            <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-1 uppercase">
              {browserCapabilities.microphonePermission}
            </dd>
          </div>
        </dl>

        {/* Optional Voice Command Trigger */}
        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.music.voiceControlTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.music.voiceHint}
              </p>
            </div>
            <button
              type="button"
              disabled={!browserCapabilities.speechRecognitionSupported}
              onClick={toggleVoiceListening}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {voiceListening ? (
                <>
                  <MicOff className="w-4 h-4 text-red-600" />
                  <span>{t.music.voiceStop}</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{t.music.voiceStart}</span>
                </>
              )}
            </button>
          </div>
          {lastVoiceTranscript && (
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Recognized: &ldquo;{lastVoiceTranscript}&rdquo;
            </p>
          )}
          {voiceError && (
            <p className="text-xs text-red-600 dark:text-red-400">{voiceError}</p>
          )}
        </div>
      </section>

      {/* Honest Browser Security Boundaries */}
      <section className="p-5 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            {t.music.limitationsTitle}
          </h4>
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            {t.music.limitationsBody}
          </p>
        </div>
      </section>
    </div>
  );
}
