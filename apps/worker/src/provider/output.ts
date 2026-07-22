export async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildTaskOutput(taskId: bigint, previewUrl: string, assetId?: string) {
  const id = assetId ?? `asset_result_${taskId.toString()}`;
  return {
    assetIds: [id],
    previewUrl,
  };
}
