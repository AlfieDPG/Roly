const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** Id aleatorio de 20 caracteres, como los de Firestore, sin necesitar Firebase. */
export function newId(): string {
  const buf = new Uint8Array(20)
  crypto.getRandomValues(buf)
  return Array.from(buf, (n) => CHARS[n % CHARS.length]).join('')
}
