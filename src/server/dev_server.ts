const PORT = Number(Deno.env.get('PORT') ?? 8787);
const PUBLIC_DIR = new URL('../../public/', import.meta.url);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function getMime(path: string): string {
  const dot = path.lastIndexOf('.');
  if (dot < 0) return 'application/octet-stream';
  return MIME_TYPES[path.slice(dot)] ?? 'application/octet-stream';
}

console.log(`BattleRhythm server listening on http://localhost:${PORT}`);

Deno.serve({ port: PORT }, async (req) => {
  const url = new URL(req.url);
  let relPath = decodeURIComponent(url.pathname);
  if (relPath === '/' || relPath === '') relPath = '/index.html';
  // Prevent directory traversal
  const cleanRel = relPath.replace(/^\/+/, '').replace(/\.\./g, '');
  const fileUrl = new URL(cleanRel, PUBLIC_DIR);

  try {
    const data = await Deno.readFile(fileUrl);
    return new Response(data, {
      status: 200,
      headers: {
        'content-type': getMime(cleanRel),
        'cache-control': 'no-store',
      },
    });
  } catch {
    return new Response('Not Found', { status: 404 });
  }
});
