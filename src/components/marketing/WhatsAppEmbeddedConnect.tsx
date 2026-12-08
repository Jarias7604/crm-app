import { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Phone,
  Loader2,
  ChevronRight,
  ArrowLeft,
  Settings,
  Smartphone,
  Lock,
  Building2,
  ShieldCheck,
  AlertCircle,
  Link2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../services/supabase';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';

const META_APP_ID = import.meta.env.VITE_META_APP_ID || '1187621119804509';
const META_WA_CONFIG_ID = import.meta.env.VITE_META_WA_CONFIG_ID || '1055343583553557';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

interface PhoneOption { id: string; display_phone_number: string; verified_name: string; status: string; waba_id: string; }
interface Props {
  companyId: string;
  onSuccess: (data: { phone: string; phoneNumberId: string; wabaId: string; token: string }) => void;
  onSwitchManual: () => void;
}

type Step = 'landing' | 'loading' | 'pick' | 'success';

export default function WhatsAppEmbeddedConnect({ companyId, onSuccess, onSwitchManual }: Props) {
  const { i18n } = useTranslation();
  const isEn = i18n.language?.startsWith('en');
  const txt = (es: string, en: string) => (isEn ? en : es);

  const [step, setStep] = useState<Step>('landing');
  const [numbers, setNumbers] = useState<PhoneOption[]>([]);
  const [pendingToken, setPendingToken] = useState('');
  const [connectedPhone, setConnectedPhone] = useState('');
  const [loadingMsg, setLoadingMsg] = useState('Esperando autorización de Meta...');
  const stepRef = useRef<Step>('landing');
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageListenerRef = useRef<((e: MessageEvent) => void) | null>(null);
  const currentRedirectUriRef = useRef<string>('');
  const exchangingRef = useRef<boolean>(false);

  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  useEffect(() => {
    const code = sessionStorage.getItem('wa_oauth_code');
    const state = sessionStorage.getItem('wa_oauth_state');
    if (code && state === companyId && !exchangingRef.current) {
      sessionStorage.removeItem('wa_oauth_code');
      sessionStorage.removeItem('wa_oauth_state');
      setStep('loading');
      setLoadingMsg(txt('Procesando tu cuenta de WhatsApp...', 'Processing your WhatsApp account...'));
      handleCodeExchange(code);
    }
  }, [companyId]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (messageListenerRef.current) {
        window.removeEventListener('message', messageListenerRef.current);
      }
    };
  }, []);

  const handleEmbeddedSignup = () => {
    if (!META_WA_CONFIG_ID) {
      toast.error(txt('Falta configuración de Meta. Contacta al administrador.', 'Missing Meta configuration. Contact your administrator.'), { duration: 6000 });
      return;
    }

    exchangingRef.current = false;
    const cleanOrigin = window.location.origin.replace('://www.', '://');
    const callbackUrl = `${cleanOrigin}/integrations/wa/callback`;
    currentRedirectUriRef.current = callbackUrl;

    const params = new URLSearchParams({
      client_id: META_APP_ID,
      config_id: META_WA_CONFIG_ID,
      redirect_uri: callbackUrl,
      response_type: 'code',
      override_default_response_type: 'true',
      state: companyId,
    });
    const oauthUrl = `https://www.facebook.com/dialog/oauth?${params.toString()}`;

    const popup = window.open(
      oauthUrl,
      'wa-meta-oauth',
      'width=640,height=720,scrollbars=yes,resizable=yes,left=200,top=50'
    );

    if (!popup || popup.closed) {
      toast.error(txt('El navegador bloqueó la ventana emergente. Permite popups en este sitio e intenta nuevamente.', 'Browser blocked the popup window. Allow popups for this site and try again.'), { duration: 8000 });
      return;
    }

    setStep('loading');
    setLoadingMsg(txt('Esperando que completes el proceso en la ventana de Facebook...', 'Waiting for you to complete authorization in Facebook...'));

    const handleMessage = (event: MessageEvent) => {
      if (!event.origin.includes('ariascrm.com') && event.origin !== window.location.origin) return;
      if (event.data?.type !== 'WA_OAUTH_CALLBACK') return;

      window.removeEventListener('message', handleMessage);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);

      if (event.data.code) {
        setLoadingMsg(txt('Verificando tu cuenta de WhatsApp con Meta...', 'Verifying your WhatsApp account with Meta...'));
        handleCodeExchange(event.data.code);
      } else {
        toast.error(event.data.error || txt('Conexión cancelada o denegada por Facebook.', 'Connection canceled or denied by Facebook.'));
        setStep('landing');
      }
    };

    messageListenerRef.current = handleMessage;
    window.addEventListener('message', handleMessage);

    const checkClosed = setInterval(() => {
      if (popup.closed) {
        clearInterval(checkClosed);
        setTimeout(() => {
          if (stepRef.current === 'loading' && !exchangingRef.current) {
            window.removeEventListener('message', handleMessage);
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            setStep('landing');
            toast.error(txt('La ventana de Facebook fue cerrada sin completar el proceso.', 'The Facebook window was closed before completing setup.'));
          }
        }, 1500);
      }
    }, 800);

    timeoutRef.current = setTimeout(() => {
      clearInterval(checkClosed);
      window.removeEventListener('message', handleMessage);
      setStep('landing');
      toast.error(txt('Tiempo agotado. Intenta nuevamente.', 'Request timed out. Please try again.'), { duration: 5000 });
    }, 180_000);
  };

  const handleCodeExchange = async (code: string) => {
    if (exchangingRef.current && code !== 'direct_fetch') return;
    exchangingRef.current = true;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const redirectUriToUse = currentRedirectUriRef.current || `${window.location.origin.replace('://www.', '://')}/integrations/wa/callback`;

      const res = await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-embedded-signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token}`,
          'apikey': SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          code,
          company_id: companyId,
          redirect_uri: redirectUriToUse
        }),
      });

      const result = await res.json();
      if (!res.ok || result.error) throw new Error(result.error || txt('Error de conexión con Meta', 'Meta connection error'));

      setPendingToken(result.token || '');
      const fetchedNumbers: PhoneOption[] = result.numbers || [];
      setNumbers(fetchedNumbers);

      if (fetchedNumbers.length === 1) {
        const singleNum = fetchedNumbers[0];
        setConnectedPhone(singleNum.display_phone_number);
        setStep('success');
        onSuccess({
          phone: singleNum.display_phone_number,
          phoneNumberId: singleNum.id,
          wabaId: singleNum.waba_id,
          token: result.token || '',
        });
      } else if (fetchedNumbers.length > 1) {
        setStep('pick');
      } else {
        throw new Error(txt('No se encontraron números de WhatsApp Business en tu cuenta de Meta.', 'No WhatsApp Business numbers were found in your Meta account.'));
      }
    } catch (err: any) {
      toast.error(err.message || txt('Error al validar cuenta de WhatsApp', 'Error validating WhatsApp account'));
      setStep('landing');
    } finally {
      exchangingRef.current = false;
    }
  };

  const handlePickNumber = async (num: PhoneOption) => {
    setStep('loading');
    setLoadingMsg(txt('Guardando número de WhatsApp...', 'Saving WhatsApp number...'));
    try {
      setConnectedPhone(num.display_phone_number);
      setStep('success');
      onSuccess({
        phone: num.display_phone_number,
        phoneNumberId: num.id,
        wabaId: num.waba_id,
        token: pendingToken,
      });
    } catch (err: any) {
      toast.error(err.message);
      setStep('pick');
    }
  };

  // ── LOADING ────────────────────────────────────────────────────────────────
  if (step === 'loading') return (
    <div className="flex flex-col items-center justify-center py-10 gap-4">
      <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center animate-pulse">
        <Smartphone className="w-7 h-7 text-emerald-600" />
      </div>
      <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
      <p className="text-[11px] font-black text-slate-600 uppercase tracking-widest text-center px-4">{loadingMsg}</p>
      <button
        onClick={() => {
          if (timeoutRef.current) clearTimeout(timeoutRef.current);
          if (messageListenerRef.current) window.removeEventListener('message', messageListenerRef.current);
          exchangingRef.current = false;
          setStep('landing');
        }}
        className="text-[11px] text-slate-400 underline hover:text-slate-600 transition-colors mt-1"
      >
        {txt('Cancelar y volver', 'Cancel and go back')}
      </button>
    </div>
  );

  // ── PICK NUMBER ────────────────────────────────────────────────────────────
  if (step === 'pick') return (
    <div className="space-y-4">
      <button onClick={() => setStep('landing')} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 font-bold transition-colors">
        <ArrowLeft className="w-3.5 h-3.5" /> {txt('Volver', 'Back')}
      </button>
      <div className="flex items-center gap-3 pb-2">
        <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
          <Phone className="w-4 h-4 text-white" />
        </div>
        <div>
          <p className="text-sm font-black text-slate-900">{txt('Selecciona tu número de WhatsApp', 'Select your WhatsApp number')}</p>
          <p className="text-[11px] text-slate-400 font-medium">
            {txt(`Se encontraron ${numbers.length} número(s) en tu cuenta Meta`, `${numbers.length} number(s) found in your Meta account`)}
          </p>
        </div>
      </div>
      <div className="space-y-2 max-h-64 overflow-y-auto">
        {numbers.map(num => (
          <button
            key={num.id}
            onClick={() => handlePickNumber(num)}
            className="w-full flex items-center justify-between p-4 rounded-2xl border-2 border-slate-100 hover:border-emerald-500 hover:bg-emerald-50/40 transition-all text-left group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center">
                <Phone className="w-5 h-5 text-emerald-700" />
              </div>
              <div>
                <p className="text-sm font-black text-slate-900">{num.display_phone_number}</p>
                <p className="text-[11px] text-slate-500 font-semibold">{num.verified_name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${num.status === 'CONNECTED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                {num.status === 'CONNECTED' ? txt('Activo', 'Active') : num.status}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600 transition-colors" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  // ── SUCCESS ────────────────────────────────────────────────────────────────
  if (step === 'success') return (
    <div className="text-center space-y-5 py-6">
      <div className="relative w-16 h-16 mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8 text-emerald-600" />
        </div>
        <div className="absolute -top-1.5 -right-1.5 w-6 h-6 bg-white border border-emerald-200 rounded-full flex items-center justify-center shadow-sm">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
        </div>
      </div>
      <div>
        <h3 className="text-lg font-black text-slate-900">{txt('WhatsApp Conectado', 'WhatsApp Connected')}</h3>
        <p className="text-sm text-slate-500 font-medium mt-1">
          <span className="font-black text-emerald-700">{connectedPhone}</span>{' '}
          {txt('ya recibe leads en este workspace.', 'is now capturing leads in this workspace.')}
        </p>
      </div>
      <div className="flex items-center justify-center gap-2 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3">
        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">
          {txt('Activo y Recibiendo Mensajes', 'Active & Receiving Messages')}
        </span>
      </div>
    </div>
  );

  // ── LANDING ────────────────────────────────────────────────────────────────
  const formalSteps = [
    {
      Icon: Lock,
      badgeClass: 'bg-indigo-50 text-[#4449AA] border-indigo-100',
      text: txt('Se abre la ventana oficial de Facebook Meta', 'Opens the official Facebook Meta authorization dialog'),
      helpTitle: txt('Autorización segura OAuth', 'Secure OAuth Authorization'),
      helpText: txt(
        'Arias CRM nunca ve ni guarda tu contraseña de Facebook. Meta entrega un permiso oficial limitado únicamente a WhatsApp Business.',
        'Arias CRM never sees or stores your Facebook password. Meta issues an official token scoped solely to WhatsApp Business.'
      ),
    },
    {
      Icon: Building2,
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      text: txt('Selecciona tu cuenta de WhatsApp Business', 'Select your WhatsApp Business account'),
      helpTitle: txt('Compatible con WhatsApp Coexistence', 'WhatsApp Coexistence Ready'),
      helpText: txt(
        'Puedes vincular un número nuevo de Cloud API o conectar tu línea actual de WhatsApp Business para seguir respondiendo desde tu celular.',
        'You can connect a new Cloud API number or link your existing WhatsApp Business line and keep replying on your phone.'
      ),
    },
    {
      Icon: ShieldCheck,
      badgeClass: 'bg-emerald-50 text-emerald-600 border-emerald-200',
      text: txt('Tu número se registra y suscribe automáticamente', 'Your number registers and subscribes automatically'),
      helpTitle: txt('Cero configuración manual de Webhooks', 'Zero manual Webhook setup'),
      helpText: txt(
        'El CRM guarda tu token cifrado, suscribe el webhook de mensajes y envía cada prospecto nuevo directo al módulo de Leads.',
        'The CRM securely stores your token, subscribes the message webhook, and routes every new prospect straight to Leads.'
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Hero */}
      <div className="bg-gradient-to-br from-emerald-50/80 to-white border border-emerald-200/70 rounded-3xl p-6 text-center space-y-3.5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-200/70 flex items-center justify-center">
          <Smartphone className="w-7 h-7" />
        </div>
        <div>
          <div className="inline-flex items-center justify-center gap-1.5">
            <h3 className="text-base font-black text-slate-900">
              {txt('Conecta WhatsApp Business', 'Connect WhatsApp Business')}
            </h3>
            <SecurityHelpTip
              align="center"
              title={txt('Conexión Oficial 1-Clic de Meta', 'Official Meta 1-Click Connection')}
              text={txt(
                'Es el método oficial recomendado por Meta para empresas. En menos de 2 minutos conectas tu número sin copiar tokens ni configurar servidores.',
                'Meta’s official recommended setup for businesses. Link your number in under 2 minutes without copying tokens or configuring webhooks.'
              )}
              bullets={[
                txt('0% riesgo de bloqueo por parte de WhatsApp.', '0% risk of WhatsApp account bans.'),
                txt('Captura el nombre exacto del anuncio de Facebook Ads.', 'Captures exact Facebook Ads campaign attribution.'),
              ]}
            />
          </div>
          <p className="text-xs text-slate-500 font-medium mt-1 max-w-sm mx-auto leading-relaxed">
            {txt(
              'Vincula tu número oficial de Facebook / Meta para recibir prospectos en Leads automáticamente sin perder tu línea comercial.',
              'Link your official Facebook / Meta number to automatically capture prospects into Leads without disrupting your business line.'
            )}
          </p>
        </div>

        {/* Connect Button */}
        {META_WA_CONFIG_ID ? (
          <div className="pt-1.5">
            <button
              type="button"
              onClick={handleEmbeddedSignup}
              className="w-full h-12 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-200/70 transition-all hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer"
            >
              <Link2 className="w-4 h-4" />
              {txt('Conectar con Meta — 1 Clic', 'Connect with Meta — 1 Click')}
            </button>
          </div>
        ) : (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-left space-y-1.5">
            <p className="text-[11px] font-black text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              {txt('Configuración Requerida', 'Configuration Required')}
            </p>
            <p className="text-[11px] text-amber-700 font-medium">
              {txt('Falta ', 'Missing ')}
              <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">VITE_META_WA_CONFIG_ID</code>
              {txt(' en las variables de entorno.', ' in environment variables.')}
            </p>
          </div>
        )}
      </div>

      {/* Formal Vector Steps */}
      <div className="space-y-2.5">
        {formalSteps.map((s, i) => {
          const StepIcon = s.Icon;
          return (
            <div key={i} className="flex items-center justify-between gap-3 px-2 py-1.5 rounded-xl bg-slate-50/70 border border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${s.badgeClass}`}>
                  <StepIcon className="w-4 h-4" />
                </div>
                <p className="text-xs text-slate-600 font-semibold leading-snug">{s.text}</p>
              </div>
              <SecurityHelpTip align="right" title={s.helpTitle} text={s.helpText} />
            </div>
          );
        })}
      </div>

      {/* Divider + Manual fallback */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200/80" /></div>
        <div className="relative flex justify-center">
          <span className="bg-white px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">
            {txt('O también puedes', 'Or alternatively')}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onSwitchManual}
        className="w-full h-10 rounded-xl border border-slate-200 text-slate-500 font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-2 hover:border-slate-300 hover:text-slate-700 hover:bg-slate-50 transition-all cursor-pointer"
      >
        <Settings className="w-3.5 h-3.5" />
        {txt('Configuración Manual Avanzada (Ingresar Token)', 'Advanced Manual Setup (Enter Token)')}
      </button>
    </div>
  );
}
