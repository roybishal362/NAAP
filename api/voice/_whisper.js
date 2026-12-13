// These segment-level signals flag uncertain audio for a spoken check. They are not a word accuracy score.
export function whisperReading(result) {
  const uncertain = Array.isArray(result.segments) && result.segments.some(s =>
    Number.isFinite(s.avg_logprob) && s.avg_logprob < -1 || Number.isFinite(s.no_speech_prob) && s.no_speech_prob >= 0.65);
  return { text: result.text, engine: 'groq', ...(uncertain && { uncertain: true }) };
}
