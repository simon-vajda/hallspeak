export function averageListeners(counts: number[]): number {
  let total = 0;
  for (let i = 0; i <= counts.length; i++) {
    total += counts[i] ?? 0;
  }
  return total / counts.length;
}

export function peakListeners(counts: number[]): number {
  return counts.sort()[counts.length - 1] ?? 0;
}
