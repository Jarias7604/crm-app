import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import enJSON from './locales/en.json';
import esJSON from './locales/es.json';

i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources: {
            en: { translation: enJSON },
            es: { translation: esJSON },
        },
        fallbackLng: 'es',
        supportedLngs: ['es', 'en'],
        load: 'languageOnly',
        detection: {
            // Respect explicit user/company selection stored in localStorage;
            // default cleanly to 'es' rather than letting browser OS locale produce mixed UI.
            order: ['localStorage'],
            caches: ['localStorage'],
            lookupLocalStorage: 'i18nextLng',
        },
        interpolation: {
            escapeValue: false,
        },
    });

export default i18n;
