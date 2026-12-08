import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
    const { i18n } = useTranslation();
    const isEnglish = i18n.language?.toLowerCase().startsWith('en');

    const setLang = (lang: 'es' | 'en') => {
        if ((lang === 'en') === isEnglish) return;
        localStorage.setItem('i18nextLng', lang);
        i18n.changeLanguage(lang);
    };

    if (compact) {
        return (
            <button
                type="button"
                onClick={() => setLang(isEnglish ? 'es' : 'en')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#4449AA]/40 text-[11px] font-black text-slate-700 hover:text-[#4449AA] transition-all shadow-2xs"
                title={isEnglish ? 'Switch to Spanish (ES)' : 'Cambiar a Inglés (EN)'}
            >
                <Globe className="w-3.5 h-3.5 text-[#4449AA]" />
                <span>{isEnglish ? 'EN' : 'ES'}</span>
            </button>
        );
    }

    return (
        <div
            className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 shadow-2xs"
            role="group"
            aria-label="Language selector"
            data-i18n-ignore="true"
        >
            <button
                type="button"
                onClick={() => setLang('es')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wider transition-all ${
                    !isEnglish
                        ? 'bg-[#4449AA] text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                }`}
            >
                ES
            </button>
            <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wider transition-all ${
                    isEnglish
                        ? 'bg-[#4449AA] text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                }`}
            >
                EN
            </button>
        </div>
    );
}
