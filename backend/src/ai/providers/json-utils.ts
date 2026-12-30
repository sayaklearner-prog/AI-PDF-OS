export function extractAndParseJson<T>(raw: string): T {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    throw new Error('LLM returned an empty response.');
  }

  // Try direct parse first
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Strip markdown code fences ```json ... ```
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continue
      }
    }

    // Fallback: extract substring from first { to last }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const slice = trimmed.slice(start, end + 1);
      return JSON.parse(slice) as T;
    }

    throw new Error('Invalid JSON format returned from LLM.');
  }
}
