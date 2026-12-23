/** Takes one value of `random` (0 to 1, without 1) for each item but one, from the last item to the second. */
export const shuffle = <T>(items: readonly T[], random: () => number): T[] => {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
};
