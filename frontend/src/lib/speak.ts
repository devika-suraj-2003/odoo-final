/** Reads text aloud in Hindi with the phone's own voice. Works offline on most Android phones. */
export function speakHindi(text: string) {
  if (!('speechSynthesis' in window)) return false
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'hi-IN'
  u.rate = 0.9
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith('hi'))
  if (voice) u.voice = voice
  window.speechSynthesis.speak(u)
  return true
}
