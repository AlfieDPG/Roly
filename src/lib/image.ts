/**
 * Reduce una imagen y la devuelve como texto (data URL) para guardarla dentro del propio
 * documento de Firestore. Así no hace falta Firebase Storage, que exige el plan de pago.
 * Firestore admite 1 MB por documento; con 640 px en JPEG suele quedar en 60-150 KB.
 */
export async function imageToDataUrl(file: File, maxSize = 640): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Ese archivo no es una imagen')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#1b1714'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  for (const quality of [0.85, 0.7, 0.55]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length < 700_000) return url
  }
  throw new Error('La imagen es demasiado grande incluso reducida')
}
