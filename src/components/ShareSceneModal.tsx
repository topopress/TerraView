import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Globe, Link2, Package, X } from 'lucide-react';
import {
  WEB_SHARE_PRESETS,
  buildShareableViewerLink,
  detectRestrictedCloudHost,
  type WebShareQualityPreset,
} from '../scene/webShareExporter';
import { formatFileSize } from '../geospatial/geoMath';

const VIEWER_URL_STORAGE_KEY = 'terraview.viewerBaseUrl';

interface ShareSceneModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  rawSourceBytes: number;
  visibleLayerCount: number;
  totalLayerCount: number;
  isExporting: boolean;
  exportStatus: string;
  lastExportSummary: { fileName: string; sizeBytes: number } | null;
  onExportWebShare: (preset: WebShareQualityPreset, visibleOnly: boolean) => void;
  onTestLoadSceneUrl: (url: string) => void;
}

function getDefaultViewerUrl(): string {
  try {
    const saved = window.localStorage.getItem(VIEWER_URL_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return '';
}

export function ShareSceneModal({
  open,
  onClose,
  projectName,
  rawSourceBytes,
  visibleLayerCount,
  totalLayerCount,
  isExporting,
  exportStatus,
  lastExportSummary,
  onExportWebShare,
  onTestLoadSceneUrl,
}: ShareSceneModalProps) {
  const [preset, setPreset] = useState<WebShareQualityPreset>('balanced');
  const [visibleOnly, setVisibleOnly] = useState(true);
  const [viewerUrl, setViewerUrl] = useState<string>(getDefaultViewerUrl);
  const [hostedFileUrl, setHostedFileUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isExporting, onClose]);

  const handleViewerUrlChange = (val: string) => {
    setViewerUrl(val);
    try {
      window.localStorage.setItem(VIEWER_URL_STORAGE_KEY, val);
    } catch {
      // Ignore storage errors
    }
  };

  const generatedLink = useMemo(
    () => buildShareableViewerLink(viewerUrl, hostedFileUrl),
    [viewerUrl, hostedFileUrl],
  );
  const restrictedHost = useMemo(
    () => detectRestrictedCloudHost(hostedFileUrl),
    [hostedFileUrl],
  );

  const handleCopyLink = async () => {
    if (!generatedLink) return;
    try {
      await navigator.clipboard.writeText(generatedLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback select
    }
  };

  if (!open) return null;

  const savingsPct =
    lastExportSummary && rawSourceBytes > 0
      ? Math.max(0, Math.round((1 - lastExportSummary.sizeBytes / rawSourceBytes) * 100))
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget && !isExporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-scene-title"
        className="w-full max-w-xl rounded-xl border border-slate-700/80 bg-[#101620] text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#0d121a]">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-sky-400" />
            <h2 id="share-scene-title" className="text-sm font-semibold text-white">
              Package &amp; Share 3D Scene
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Close share dialog"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-5 max-h-[82vh] overflow-y-auto terra-scroll">
          {/* Step 1: Export Web-Optimized Share Package */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[11px] font-semibold flex items-center justify-center">
                  1
                </span>
                <h3 className="text-xs font-semibold text-slate-100">
                  Export Web-Optimized Share Package (.tvw)
                </h3>
              </div>
              {rawSourceBytes > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  Current raw data: {formatFileSize(rawSourceBytes)}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Bakes large DEMs, draped orthophotos, and 3D meshes into compact binary geometry with
              compressed textures while keeping KML overlays, geometry, profiles, CRS, and camera views.
            </p>

            {/* Quality Preset Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['fast', 'balanced', 'high'] as WebShareQualityPreset[]).map((key) => {
                const spec = WEB_SHARE_PRESETS[key];
                const active = preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    disabled={isExporting}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-400/70 text-white'
                        : 'bg-[#151c28] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">{spec.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                      {spec.maxTextureSize}px · JPEG {Math.round(spec.jpegQuality * 100)}%
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={visibleOnly}
                  onChange={(e) => setVisibleOnly(e.target.checked)}
                  disabled={isExporting}
                  className="accent-sky-400 cursor-pointer"
                />
                <span>
                  Only visible layers ({visibleLayerCount} of {totalLayerCount})
                </span>
              </label>

              <button
                type="button"
                onClick={() => onExportWebShare(preset, visibleOnly)}
                disabled={isExporting || totalLayerCount === 0}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" />
                <span>
                  {isExporting ? exportStatus || 'Optimizing...' : 'Export Web Share (.tvw)'}
                </span>
              </button>
            </div>

            {lastExportSummary && (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-between gap-2">
                <span className="truncate">
                  Exported <strong className="font-mono">{lastExportSummary.fileName}</strong> (
                  {formatFileSize(lastExportSummary.sizeBytes)})
                </span>
                {savingsPct !== null && savingsPct > 0 && (
                  <span className="font-mono text-[11px] text-emerald-300 shrink-0">
                    {savingsPct}% smaller
                  </span>
                )}
              </div>
            )}
          </section>

          <hr className="border-slate-800" />

          {/* Step 2: Generate Shareable Browser Link */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold flex items-center justify-center">
                2
              </span>
              <h3 className="text-xs font-semibold text-slate-100">
                Create No-Install Browser Share Link
              </h3>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Upload the exported <span className="font-mono text-slate-300">.tvw</span> file to a
              direct-download host (such as <strong className="text-slate-200">Dropbox</strong>,{' '}
              <strong className="text-slate-200">GitHub Pages / Releases</strong>,{' '}
              <strong className="text-slate-200">Cloudflare R2</strong>, or your web server) and
              paste its URL below. Recipients open the link directly in any browser with no install.
            </p>

            <div className="flex flex-col gap-2.5">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-400 font-medium">
                  TerraView Web Viewer URL (e.g. your free GitHub Pages URL)
                </span>
                <input
                  type="url"
                  value={viewerUrl}
                  onChange={(e) => handleViewerUrlChange(e.target.value)}
                  placeholder="https://your-username.github.io/TerraView/"
                  className="px-3 py-1.5 rounded-lg bg-[#0c1017] border border-slate-700 focus:border-sky-500/70 outline-none text-xs text-slate-100 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-slate-400 font-medium">
                  Hosted <span className="font-mono">.tvw</span> File URL (Dropbox &amp; GitHub links auto-convert)
                </span>
                <input
                  type="url"
                  value={hostedFileUrl}
                  onChange={(e) => setHostedFileUrl(e.target.value)}
                  placeholder={`https://www.dropbox.com/scl/fi/.../${projectName.replace(/\s+/g, '_')}_WebShare.tvw?dl=0`}
                  className="px-3 py-1.5 rounded-lg bg-[#0c1017] border border-slate-700 focus:border-sky-500/70 outline-none text-xs text-slate-100 font-mono"
                />
              </label>

              {restrictedHost && (
                <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 leading-snug">
                  <strong>{restrictedHost === 'google-drive' ? 'Google Drive' : 'OneDrive'}</strong>{' '}
                  blocks direct browser streaming (CORS), so recipients opening this link will see a
                  1-click <strong>Download &amp; Open</strong> prompt instead of auto-loading. For
                  automatic 1-click loading, host the <span className="font-mono">.tvw</span> file
                  on <strong>Dropbox</strong>, <strong>GitHub Releases</strong>, or{' '}
                  <strong>Cloudflare R2</strong>.
                </div>
              )}
            </div>

            {generatedLink && (
              <div className="flex flex-col gap-2 p-3 rounded-lg bg-[#0c1017] border border-slate-700/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-sky-300 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Ready-to-Send Viewer Link</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onTestLoadSceneUrl(hostedFileUrl);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-800 text-slate-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Test Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copied!' : 'Copy Link'}</span>
                    </button>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-300 break-all select-all leading-snug">
                  {generatedLink}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span>Anyone opening this link views the full 3D scene immediately in their browser.</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
