import { useRef, useState } from 'react';
import { ImagePlus, School, Trash2, Upload } from 'lucide-react';

interface SchoolLogoUploaderProps {
  value?: string;
  schoolName?: string;
  disabled?: boolean;
  onChange: (nextLogoUrl: string) => void;
  compact?: boolean;
}

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_SOURCE_BYTES = 5 * 1024 * 1024; // 5 MB raw file before resizing
const MAX_DIMENSION = 256;
const MAX_DATA_URL_LENGTH = 500_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    img.src = src;
  });
}

async function resizeSchoolLogo(file: File): Promise<string> {
  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawUrl);

  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Could not determine image dimensions.');
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process the image.');
  }

  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Preserve transparency for PNG logos; fall back to compressed WebP/JPEG if PNG is large
  const preferPng = file.type === 'image/png';
  let result = preferPng
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.86);

  if (result.length > MAX_DATA_URL_LENGTH) {
    result = canvas.toDataURL('image/jpeg', 0.82);
  }
  if (result.length > MAX_DATA_URL_LENGTH) {
    result = canvas.toDataURL('image/jpeg', 0.7);
  }
  if (result.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Processed logo is still too large. Please pick a simpler image.');
  }
  return result;
}

export function isValidSchoolLogoUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:')) {
    return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/]+=*$/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function SchoolLogoThumbnail({
  logoUrl,
  schoolName,
  size = 'md',
  className = '',
}: {
  logoUrl?: string;
  schoolName?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const safeUrl = isValidSchoolLogoUrl(logoUrl) ? logoUrl : '';
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 rounded-md'
      : size === 'lg'
        ? 'h-12 w-12 rounded-lg'
        : 'h-9 w-9 rounded-md';

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt={`${schoolName || 'School'} logo`}
        referrerPolicy="no-referrer"
        className={`${sizeClass} shrink-0 border border-slate-200 bg-white object-contain p-0.5 ${className}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center border border-slate-200 bg-slate-50 text-slate-400 ${className}`}
    >
      <School className={size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
    </div>
  );
}

export function SchoolLogoUploader({
  value,
  schoolName,
  disabled = false,
  onChange,
  compact = false,
}: SchoolLogoUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const safeValue = isValidSchoolLogoUrl(value) ? value : '';

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError('Image must be smaller than 5 MB.');
      return;
    }

    setProcessing(true);
    try {
      const optimized = await resizeSchoolLogo(file);
      onChange(optimized);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process this logo image.');
    } finally {
      setProcessing(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div
      className={`no-print flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white ${
            compact ? 'h-14 w-14' : 'h-16 w-16'
          }`}
        >
          {safeValue ? (
            <img
              src={safeValue}
              alt={`${schoolName || 'School'} logo preview`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain p-1"
            />
          ) : (
            <ImagePlus className="h-6 w-6 text-slate-300" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div>
            <p className="text-xs font-semibold text-slate-900">School Logo</p>
            <p className="text-[11px] text-slate-500">
              PNG, JPG or WebP · automatically resized and shown on marksheets, TC/CC &amp; A3 results.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled || processing}
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
              className="sr-only"
            />
            <button
              type="button"
              disabled={disabled || processing}
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-3 text-xs font-medium text-emerald-900 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {processing ? 'Processing...' : safeValue ? 'Change Logo' : 'Upload Logo'}
            </button>

            {safeValue && !disabled && (
              <button
                type="button"
                disabled={processing}
                onClick={() => {
                  setError(null);
                  onChange('');
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-[11px] font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
