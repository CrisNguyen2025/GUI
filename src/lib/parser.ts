export function parseCodexMetadata(text: string) {
  const sessionMatch = text.match(/session\s*id\s*:\s*([^\s]+)/i);
  const tokenLabelMatch = text.match(/tokens?\s*(?:used)?\s*:?\s*[\r\n ]*([\d,]+)/i);

  const tokensText = tokenLabelMatch?.[1];
  const tokens = tokensText ? Number(tokensText.replaceAll(",", "")) : null;

  return {
    sessionId: sessionMatch?.[1] ?? null,
    tokensUsed: Number.isFinite(tokens) ? tokens : null
  };
}
