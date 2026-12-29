const MAX = 30 * 1024;
/** Shrinks a teller photo to a JPEG of at most 30KB (aiming for 25–30KB), trying the sharpest settings first. */
export async function compressPhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  for (const side of [1400, 1200, 1000, 850, 700]) {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.filter = 'grayscale(1)';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
      if (blob && blob.size <= MAX) return blob;
    }
  }
  throw new Error('This photo is too detailed. Take a closer picture of the teller.');
}
export const toBase64 = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result).split(',')[1]); reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});
