const getApiBases = () => {
  const rawApi = (import.meta.env?.VITE_API_URL || '/api').replace(/\/+$/, '');
  const apiRoot = rawApi.replace(/\/api$/, '');
  return { apiBase: rawApi, apiRoot };
};

export const resolveMediaUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const url = rawUrl.trim();
  if (!url) return '';

  if (url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }

  // Match drive.google.com/file/d/<ID>/...
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch && fileMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
  }

  // Match drive.google.com/open?id=<ID> or drive.google.com/uc?id=<ID> (or &id=<ID>)
  if (url.includes('drive.google.com/')) {
    const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idMatch && idMatch[1]) {
      return `https://lh3.googleusercontent.com/d/${idMatch[1]}`;
    }
  }

  const { apiBase, apiRoot } = getApiBases();

  if (url.startsWith('/api/files/raw')) {
    return apiRoot ? `${apiRoot}${url}` : url;
  }

  if (url.startsWith('/uploads/')) {
    const rel = url.replace(/^\/uploads\//, '');
    return `${apiBase}/files/raw?path=${encodeURIComponent(rel)}`;
  }

  if ((url.startsWith('shop_') || url.startsWith('shops/')) && !url.startsWith('http')) {
    return `${apiBase}/files/raw?path=${encodeURIComponent(url)}`;
  }

  return url;
};

export const resolveImageUrl = resolveMediaUrl;
