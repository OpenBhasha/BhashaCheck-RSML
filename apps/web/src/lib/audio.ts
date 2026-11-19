export async function downloadAudio(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Audio download failed with ${response.status}`);
  return response.blob();
}
