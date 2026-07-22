let sequence = 0;

export function nextSnowflakeId(): bigint {
  const ts = BigInt(Date.now());
  sequence = (sequence + 1) % 1000;
  return ts * 1000n + BigInt(sequence);
}

export function bigintToString(value: bigint): string {
  return value.toString();
}
