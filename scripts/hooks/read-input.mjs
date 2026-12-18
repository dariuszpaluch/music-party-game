/** Reads the JSON that Claude Code sends to a hook on stdin. */
export const readInput = async () => {
  const chunks = [];

  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8').trim() || '{}');
};
