// Loaded only when a customer chooses an image.
export async function crop(file: File, dialog: HTMLDialogElement) {
  const canvas = dialog.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;
  const slider = dialog.querySelector<HTMLInputElement>('input[type=range]')!;
  let image: ImageBitmap | HTMLImageElement;
  try {
    image = await createImageBitmap(file);
  } catch {
    const src = URL.createObjectURL(file);
    try {
      image = new Image();
      image.src = src;
      await image.decode();
    } finally {
      URL.revokeObjectURL(src);
    }
  }
  if (image.width * image.height > 32_000_000) {
    if ('close' in image) image.close();
    throw Error('size');
  }
  const size = canvas.width;
  const fit = size / Math.min(image.width, image.height);
  let x = 0,
    y = 0,
    previous = 1,
    blob: Blob | undefined;
  slider.value = '1';
  const bound = (value: number, side: number) => Math.sign(value) * Math.min(Math.abs(value), (side - size) / 2);
  function draw() {
    const ratio = Number(slider.value);
    const width = image.width * fit * ratio,
      height = image.height * fit * ratio;
    x = bound((x * ratio) / previous, width);
    y = bound((y * ratio) / previous, height);
    previous = ratio;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(image, (size - width) / 2 + x, (size - height) / 2 + y, width, height);
    blob = undefined;
  }
  draw();
  slider.oninput = draw;
  let px = 0,
    py = 0;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    px = e.clientX;
    py = e.clientY;
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId) || dialog.hasAttribute('aria-busy')) return;
    const scale = size / canvas.clientWidth;
    x += (e.clientX - px) * scale;
    y += (e.clientY - py) * scale;
    px = e.clientX;
    py = e.clientY;
    draw();
  };
  canvas.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow') || dialog.hasAttribute('aria-busy')) return;
    e.preventDefault();
    x += e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
    y += e.key === 'ArrowUp' ? -5 : e.key === 'ArrowDown' ? 5 : 0;
    draw();
  };
  return {
    dispose() {
      if ('close' in image) image.close();
      canvas.onpointermove = canvas.onpointerdown = canvas.onkeydown = slider.oninput = null;
      ctx.clearRect(0, 0, size, size);
    },
    async upload(progress: HTMLProgressElement) {
      blob ??= await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(Error('encoding'))), 'image/webp', 0.93),
      );
      const form = new FormData();
      form.set('file', blob, blob.type === 'image/png' ? 'portrait.png' : 'portrait.webp');
      return new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/account/avatar');
        xhr.responseType = 'json';
        xhr.timeout = 30000;
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) progress.value = (100 * e.loaded) / e.total;
        };
        xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(Object.assign(Error('network'), { status: 0, code: 'network' }));
        xhr.onload = () => {
          if (xhr.status === 200 && xhr.response?.success) return resolve(xhr.response.url);
          const code = String(xhr.response?.error ?? 'unavailable');
          reject(Object.assign(Error(code), { status: xhr.status, code }));
        };
        xhr.send(form);
      });
    },
  };
}
