export function isVideoUrl(url?: string) {
  if (!url) return false;
  return /\.(mp4|webm|mov)(?:$|[?#])/i.test(url) || /\/video\//i.test(url);
}

export function downloadMedia(url: string, fileName = 'shopagent-result') {
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.target = '_blank';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
