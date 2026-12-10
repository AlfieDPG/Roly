/**
 * Reduce una imagen y la devuelve como texto (data URL) para guardarla dentro del propio
 * documento de Firestore. Así no hace falta Firebase Storage, que exige el plan de pago.
 * Firestore admite 1 MB por documento: si no cabe, se prueba con menos calidad y menos tamaño.
 */
export async function imageToDataUrl(file: File, maxSize = 640): Promise<{ src: string; width: number; height: number }> {
  if (!file.type.startsWith('image/')) throw new Error('Ese archivo no es una imagen')
  const bitmap = await createImageBitmap(file)
  try {
    for (const factor of [1, 0.75, 0.55, 0.4]) {
      const scale = Math.min(1, (maxSize * factor) / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#1b1714'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.85, 0.72, 0.6]) {
        const src = canvas.toDataURL('image/jpeg', quality)
        if (src.length < 750_000) return { src, width: canvas.width, height: canvas.height }
      }
    }
  } finally {
    bitmap.close()
  }
  throw new Error('La imagen es demasiado grande incluso reducida')
}

/** Abre el selector de archivos del sistema y devuelve la imagen elegida, ya reducida. */
export function pickImage(maxSize: number): Promise<{ src: string; width: number; height: number } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => {
      const f = input.files?.[0]
      if (!f) return resolve(null)
      imageToDataUrl(f, maxSize).then(resolve, reject)
    }
    input.click()
  })
}
