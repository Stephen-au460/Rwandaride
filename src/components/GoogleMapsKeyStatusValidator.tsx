import React, { useState } from "react";
import { 
  Key, 
  CheckCircle2, 
  AlertTriangle, 
  AlertCircle,
  HelpCircle, 
  ExternalLink, 
  X, 
  ChevronDown, 
  ChevronUp, 
  Copy,
  Check,
  Compass,
  Settings
} from "lucide-react";

interface GoogleMapsKeyStatusValidatorProps {
  googleMapsPlatformKey: string;
  sessionMapsKey: string;
  setSessionMapsKey: (key: string) => void;
  googleMapAuthFailed: boolean;
  googleMapAuthError: string;
  useGoogleMap: boolean;
  setUseGoogleMap: (use: boolean) => void;
}

export function GoogleMapsKeyStatusValidator({
  googleMapsPlatformKey,
  sessionMapsKey,
  setSessionMapsKey,
  googleMapAuthFailed,
  googleMapAuthError,
  useGoogleMap,
  setUseGoogleMap,
}: GoogleMapsKeyStatusValidatorProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [tempKeyInput, setTempKeyInput] = useState(sessionMapsKey);
  const [localInputError, setLocalInputError] = useState("");

  React.useEffect(() => {
    setTempKeyInput(sessionMapsKey);
  }, [sessionMapsKey]);

  const activeKey = (googleMapsPlatformKey || sessionMapsKey).trim();
  const isPermanentConfigured = Boolean(googleMapsPlatformKey) && 
    googleMapsPlatformKey !== "YOUR_API_KEY" && 
    googleMapsPlatformKey.startsWith("AIzaSy") && 
    googleMapsPlatformKey.length >= 35;

  const isSessionConfigured = Boolean(sessionMapsKey) && 
    sessionMapsKey !== "YOUR_API_KEY" && 
    sessionMapsKey.startsWith("AIzaSy") && 
    sessionMapsKey.length >= 35;

  const isConfigured = isPermanentConfigured || isSessionConfigured;

  // Mask function for safety
  const getMaskedKey = (key: string) => {
    if (!key) return "None";
    if (key.length <= 10) return key;
    return `${key.substring(0, 6)}...${key.substring(key.length - 4)}`;
  };

  const handleApplySessionKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tempKeyInput.trim();
    if (!trimmed) {
      setSessionMapsKey("");
      setLocalInputError("");
      return;
    }

    if (!trimmed.startsWith("AIzaSy")) {
      setLocalInputError("Invalid Key: Standard Google Maps Keys start with 'AIzaSy'.");
      return;
    }

    if (trimmed.length < 35) {
      setLocalInputError("Invalid Key: Keys must be at least 35 characters long.");
      return;
    }

    setSessionMapsKey(trimmed);
    setLocalInputError("");
  };

  const handleClearSessionKey = () => {
    setTempKeyInput("");
    setSessionMapsKey("");
    setLocalInputError("");
  };

  const copySecretNameToClipboard = () => {
    navigator.clipboard.writeText("GOOGLE_MAPS_PLATFORM_KEY");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div id="google-maps-key-validator" className="border border-slate-200 bg-white rounded-xl shadow-sm overflow-hidden mb-4 transition-all duration-300">
      {/* Header Panel */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between p-3.5 bg-slate-50 border-b border-slate-105 select-none cursor-pointer hover:bg-slate-100/60 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <Key className={`h-4 w-4 ${isConfigured && !googleMapAuthFailed ? "text-emerald-500" : googleMapAuthFailed ? "text-rose-500" : "text-amber-500"}`} />
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
                Google Maps API Credentials Checker
              </h3>
              {isConfigured && !googleMapAuthFailed && (
                <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-[8px] font-black uppercase px-1.5 py-0.5 rounded leading-none">
                  Verified Format
                </span>
              )}
              {googleMapAuthFailed && (
                <span className="bg-rose-50 border border-rose-200 text-rose-700 text-[8px] font-black uppercase px-1.5 py-0.5 rounded leading-none animate-pulse">
                  Auth Failed
                </span>
              )}
              {!isConfigured && (
                <span className="bg-amber-50 border border-amber-200 text-amber-700 text-[8px] font-black uppercase px-1.5 py-0.5 rounded leading-none">
                  Action Required
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5">
              {isConfigured && !googleMapAuthFailed 
                ? "API key format matches requirements. Interactive maps active." 
                : googleMapAuthFailed 
                ? "The Google Maps Platform refused authentication. InvalidKeyMapError."
                : "A Google Maps API Key is required to render advanced geolocation layers."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!useGoogleMap && isConfigured && (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                setUseGoogleMap(true);
              }}
              className="text-[9px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold uppercase py-1 px-2 rounded border border-indigo-200"
            >
              Activate Map View
            </button>
          )}
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </div>

      {/* Expandable Body */}
      {isOpen && (
        <div className="p-4 space-y-4">
          
          {/* Diagnostic Status Box */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            
            {/* Connection Check */}
            <div className={`p-3 border rounded-xl flex items-start gap-2.5 ${
              isConfigured && !googleMapAuthFailed 
                ? "bg-emerald-50/45 border-emerald-150 text-emerald-900" 
                : googleMapAuthFailed 
                ? "bg-rose-50/45 border-rose-150 text-rose-905" 
                : "bg-amber-50/45 border-amber-150 text-amber-900"
            }`}>
              {isConfigured && !googleMapAuthFailed ? (
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-500 shrink-0 mt-0.5" />
              ) : googleMapAuthFailed ? (
                <AlertCircle className="h-4.5 w-4.5 text-rose-500 shrink-0 mt-0.5 animate-pulse" />
              ) : (
                <AlertTriangle className="h-4.5 w-4.5 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <span className="block text-[10px] uppercase font-bold text-slate-500 tracking-wider">Status Check</span>
                <span className="text-xs font-bold leading-tight">
                  {isConfigured && !googleMapAuthFailed 
                    ? "Active & Armed" 
                    : googleMapAuthFailed 
                    ? "Invalid Key Error" 
                    : "Missing Keys"}
                </span>
                <p className="text-[10px] text-slate-500 font-normal leading-relaxed mt-1">
                  {isConfigured && !googleMapAuthFailed 
                    ? "Dynamic tracking layer loaded." 
                    : googleMapAuthFailed 
                    ? "API key was rejected in browser console." 
                    : "SVG Map Fallback running dynamically."}
                </p>
              </div>
            </div>

            {/* Configured Source */}
            <div className="p-3 border border-slate-150 bg-slate-50/30 rounded-xl flex items-start gap-2.5">
              <Compass className="h-4.5 w-4.5 text-slate-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 flex-1 min-w-0">
                <span className="block text-[10px] uppercase font-bold text-slate-500 tracking-wider">Active Credentials</span>
                <span className="text-xs font-mono font-bold block truncate text-slate-700">
                  {activeKey ? getMaskedKey(activeKey) : "None (Using SVG fallbacks)"}
                </span>
                <span className="text-[9.5px] text-slate-400 font-normal block">
                  Source: {isPermanentConfigured 
                    ? "Permanent Project Secret" 
                    : isSessionConfigured 
                    ? "Session Override" 
                    : "No Key Source"}
                </span>
              </div>
            </div>

            {/* Validation Criteria */}
            <div className="p-3 border border-slate-150 bg-slate-50/30 rounded-xl flex items-start gap-2.5">
              <Settings className="h-4.5 w-4.5 text-slate-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-[10px] uppercase font-bold text-slate-500 tracking-wider">Structural Diagnostic</span>
                <div className="flex flex-col gap-0.5 mt-1 text-[9.5px]">
                  <div className="flex items-center gap-1.5 font-medium text-slate-600">
                    <span className={`h-1.5 w-1.5 rounded-full ${activeKey.startsWith("AIzaSy") ? "bg-emerald-500" : "bg-slate-300"}`} />
                    StartsWith 'AIzaSy' {activeKey.startsWith("AIzaSy") ? "✓" : "✗"}
                  </div>
                  <div className="flex items-center gap-1.5 font-medium text-slate-600">
                    <span className={`h-1.5 w-1.5 rounded-full ${activeKey.length >= 35 ? "bg-emerald-500" : "bg-slate-300"}`} />
                    Length &gt;= 35 chars ({activeKey.length}/35)
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Validation Error/Failure Notice */}
          {googleMapAuthFailed && (
            <div className="p-3 bg-red-50 border border-red-150 rounded-lg text-red-850 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-red-600 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wide">InvalidKeyMapError Detected</p>
                <p className="text-[11px] font-sans leading-relaxed text-red-700">
                  The loaded key was refused dynamically by the Google Maps Platform console. 
                  Most common causes include: the key has typing errors, has restricted API access (does not allow the <strong>Maps JavaScript API</strong>), or lacks billing authorization.
                </p>
                <div className="pt-2">
                  <a 
                    href="https://console.cloud.google.com/google/maps-apis/credentials" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white font-bold text-[9px] uppercase px-2 py-1 rounded transition-all"
                  >
                    Check Google Cloud Credentials <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Interactive Set up Instructions Pane */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            
            {/* OPTION A: Quick tab overlay */}
            <div className="p-3.5 border border-slate-150 bg-slate-50/20 rounded-xl space-y-3">
              <div>
                <h4 className="font-bold text-xs uppercase tracking-tight text-slate-800 flex items-center gap-1.5">
                  <span className="flex items-center justify-center bg-slate-200 text-slate-700 h-4 w-4 text-[9px] font-bold rounded-full">A</span>
                  Quick Session Key Override
                </h4>
                <p className="text-[10px] text-slate-450 mt-1 leading-relaxed">
                  Best for quick testing in this browser instance. The key is stored in your local state and is cleared when reloading the page.
                </p>
              </div>

              <form onSubmit={handleApplySessionKey} className="space-y-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-wider text-slate-500 font-bold">
                    Paste Temporary API Key
                  </label>
                  <div className="flex gap-1.5">
                    <input 
                      type="password"
                      placeholder="AIzaSy..."
                      value={tempKeyInput}
                      onChange={(e) => {
                        setTempKeyInput(e.target.value);
                        setLocalInputError("");
                      }}
                      className="flex-1 bg-white border border-slate-200 hover:border-slate-300 focus:border-indigo-500 rounded px-2.5 py-1 text-[11px] font-mono text-slate-800 transition-colors focus:outline-none"
                    />
                    <button 
                      type="submit"
                      className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-white font-bold tracking-wider text-[10px] rounded transition-colors uppercase cursor-pointer shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                  {localInputError && (
                    <p className="text-[9.5px] text-red-650 font-medium">{localInputError}</p>
                  )}
                </div>

                {sessionMapsKey && (
                  <div className="flex items-center justify-between bg-emerald-50 text-emerald-800 p-2 border border-emerald-150 rounded text-[10.5px]">
                    <span className="font-medium truncate max-w-[180px]">Active Session Key: {getMaskedKey(sessionMapsKey)}</span>
                    <button 
                      type="button"
                      onClick={handleClearSessionKey}
                      className="text-emerald-700 hover:text-emerald-950 font-bold uppercase text-[9px]"
                    >
                      Clear Key
                    </button>
                  </div>
                )}
              </form>
            </div>

            {/* OPTION B: Permanent Secrets Instructions */}
            <div className="p-3.5 border border-slate-150 bg-slate-50/20 rounded-xl space-y-2.5">
              <div>
                <h4 className="font-bold text-xs uppercase tracking-tight text-slate-800 flex items-center gap-1.5">
                  <span className="flex items-center justify-center bg-indigo-100 text-indigo-700 h-4 w-4 text-[9px] font-bold rounded-full">B</span>
                  Permanent Project Secret Setup
                </h4>
                <p className="text-[10px] text-slate-450 mt-1 leading-relaxed">
                  Best for permanent sharing and team previews. Set the environment variable securely inside the AI Studio Workspace platform.
                </p>
              </div>

              <div className="space-y-2">
                <div className="bg-slate-900 border border-slate-800 text-slate-200 rounded-lg p-2.5 font-sans space-y-1.5 text-[10px] relative overflow-hidden">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-1.5 mb-1 text-[9.5px] font-semibold text-slate-400">
                    <span>SECRETS SYSTEM BINDING</span>
                    <button 
                      type="button"
                      onClick={copySecretNameToClipboard}
                      className="text-indigo-400 hover:text-indigo-300 font-bold uppercase transition-all flex items-center gap-1 text-[9px]"
                    >
                      {copied ? (
                        <>Copied <Check className="h-2.5 w-2.5" /></>
                      ) : (
                        <>Copy Variable Name <Copy className="h-2.5 w-2.5" /></>
                      )}
                    </button>
                  </div>
                  <ul className="list-decimal list-inside space-y-1 text-slate-320">
                    <li>Get an API key from Google Maps Platform Console.</li>
                    <li>Click the <strong className="text-white font-bold">⚙️ Settings</strong> (gear icon, top-right panel toolbar).</li>
                    <li>Navigate to the <span className="text-white">Secrets</span> sub-tab.</li>
                    <li>Add the name: <code className="bg-slate-950 text-emerald-400 font-mono px-1 py-0.5 rounded text-[9.5px]">GOOGLE_MAPS_PLATFORM_KEY</code></li>
                    <li>Paste your key, save it, and wait for the workspace automatic rebuild.</li>
                  </ul>
                </div>
              </div>
            </div>

          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <HelpCircle className="h-3 w-3" />
              Interactive SVGs serve as automatic fallback models if no key exists.
            </span>
            <a 
              href="https://console.cloud.google.com/google/maps-apis/start?utm_campaign=gmp-code-assist-ais" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-indigo-600 hover:text-indigo-800 font-semibold inline-flex items-center gap-1"
            >
              Get API Key Guide <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>

        </div>
      )}
    </div>
  );
}
