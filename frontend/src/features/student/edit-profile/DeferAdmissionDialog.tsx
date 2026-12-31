import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { apiClient } from '../../../api/client';
import { errorText } from '../../../lib/useData';
import styles from '../../../components/feedback/FormDialog.module.css';

const TARGET_MIN = 25 * 1024;
const TARGET_MAX = 30 * 1024;
const MAX_SOURCE = 20 * 1024 * 1024;
const MIN_QUALITY = 0.6;
const MAX_SIDES = [2400, 2000, 1700, 1400, 1200, 1000, 850, 700, 550, 450];

const readBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('Could not read the letter'));
  reader.readAsDataURL(file);
});

const loadImage = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open that image.')); };
  image.src = url;
});

const encodeJpeg = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve, reject) => {
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not prepare the image.')), 'image/jpeg', quality);
});

// Padding a JPEG with comment segments keeps the picture untouched while meeting
// the 25KB floor for very clean scans that compress below it.
const padJpeg = async (blob: Blob, floor: number) => {
  const need = floor - blob.size;
  if (need <= 0) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let left = need;
  while (left > 0) {
    const payload = left <= 4 ? 1 : Math.min(left - 4, 65531);
    const segment = new Uint8Array(4 + payload);
    segment[0] = 0xff; segment[1] = 0xfe;
    segment[2] = (payload + 2) >> 8; segment[3] = (payload + 2) & 0xff;
    parts.push(segment);
    left -= segment.length;
  }
  parts.push(bytes.subarray(2));
  return new Blob(parts as BlobPart[], { type: 'image/jpeg' });
};

async function compressLetter(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('Attach the signed letter as an image (JPG, PNG or WebP).');
  if (file.size > MAX_SOURCE) throw new Error('Choose an image smaller than 20MB.');
  const image = await loadImage(file);
  let fallback: { blob: Blob; quality: number; width: number; height: number } | null = null;
  for (const maxSide of MAX_SIDES) {
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot prepare the image.');
    context.fillStyle = '#fff'; context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);

    let low = 0.2, high = 0.94, best: Blob | null = null, bestQuality = 0;
    for (let i = 0; i < 8; i++) {
      const quality = (low + high) / 2;
      const candidate = await encodeJpeg(canvas, quality);
      if (candidate.size <= TARGET_MAX) { best = candidate; bestQuality = quality; low = quality; }
      else high = quality;
    }
    if (!best) continue;
    const current = { blob: best, quality: bestQuality, width, height };
    if (current.quality >= MIN_QUALITY) return { file: new File([await padJpeg(best, TARGET_MIN)], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }), width, height };
    if (!fallback || current.quality > fallback.quality || (current.quality === fallback.quality && current.width > fallback.width)) fallback = current;
  }
  if (!fallback) throw new Error('Could not fit the letter into 25–30KB. Try a clearer, closer photo.');
  return { file: new File([await padJpeg(fallback.blob, TARGET_MIN)], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }), width: fallback.width, height: fallback.height };
}

export function DeferAdmissionDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [note, setNote] = useState('');
  const [letter, setLetter] = useState<File>();
  const [letterInfo, setLetterInfo] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    window.setTimeout(() => noteRef.current?.focus(), 0);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [onClose]);

  const pick = async (file: File | undefined, input: HTMLInputElement) => {
    setError('');
    if (!file) { setLetter(undefined); setLetterInfo(''); return; }
    if (!file.type.startsWith('image/')) {
      setLetter(undefined); setLetterInfo(''); setError('Attach the signed letter as an image (JPG, PNG or WebP).'); input.value = ''; return;
    }
    setPreparing(true); setLetter(undefined); setLetterInfo('');
    try {
      const result = await compressLetter(file);
      setLetter(result.file);
      setLetterInfo(`${(result.file.size / 1024).toFixed(0)} KB · ${result.width}×${result.height}px`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare the letter image.');
    } finally {
      setPreparing(false); input.value = '';
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || preparing) return;
    if (note.trim().length < 10) { setError('Explain why you are deferring in at least 10 characters.'); return; }
    if (!letter) { setError('Attach the signed letter of deferment.'); return; }
    setSaving(true); setError('');
    try {
      await apiClient.request('requests', { method: 'POST', body: {
        type: 'DEFER_ADMISSION', note: note.trim(), letterBase64: await readBase64(letter), letterName: letter.name,
      } });
      onCreated();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(<div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="defer-admission-title">
      <div className={styles.head}>
        <div>
          <span className={styles.eyebrow}>Student profile</span>
          <h2 id="defer-admission-title">Request deferred admission</h2>
          <p className={styles.meta}>Ask NACOS to deactivate your account until you return, without moving you to another level.</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">×</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form className={styles.form} onSubmit={submit}>
        <p className={styles.notice}>Attach a clear photo or scan of the signed letter. The image is prepared in your browser to 25–30KB so the text stays readable. You must also submit the signed copy to NACOS before an admin can approve this request. Your account stays active until approval; after approval it is deactivated and your current level is kept.</p>
        <label className={`${styles.field} ${styles.fieldWide}`}><span>Why are you deferring?</span><textarea ref={noteRef} required minLength={10} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Give a short reason for the deferment" /></label>
        <label className={styles.fileField}><span>Signed letter of deferment</span><input type="file" accept="image/jpeg,image/png,image/webp,image/*" onChange={(e) => { const input = e.currentTarget; void pick(e.target.files?.[0], input); }} /><small className={styles.fileName}>{preparing ? 'Preparing image…' : letterInfo || 'JPG, PNG or WebP. It is compressed to 25–30KB.'}</small></label>
        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.save} disabled={saving || preparing}>{saving ? 'Sending…' : preparing ? 'Preparing image…' : 'Send deferment request'}</button>
        </div>
      </form>
    </div>
  </div>, document.body);
}
