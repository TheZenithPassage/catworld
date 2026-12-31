// The static server has no updater by default. Only the private launcher binds this action.
export function updateControl({ origin, authorize, read, update }) {
  let job;
  let latest;
  return async (req, res) => {
    const end = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    const h = req.headers;
    if (!['GET', 'POST'].includes(req.method)) return end(405);
    if (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin') return end(403);
    if (req.method === 'POST') {
      if (h.origin !== origin || h['x-catworld-action'] !== 'update') return end(403);
      if (h['transfer-encoding'] || Number(h['content-length'] || 0) !== 0) return end(400);
    }
    const token = h['cf-access-jwt-assertion'];
    if (!token || !(await authorize(token).catch(() => false))) return end(403);
    if (req.method === 'GET') return end(200, job ? latest : await read());
    if (!job) {
      latest = { phase: 'checking' };
      job = Promise.resolve()
        .then(() =>
          update((progress) => {
            latest = progress;
          }),
        )
        .then((result) => {
          latest = result ?? { phase: 'failed' };
        })
        .catch(() => {
          latest = { phase: 'failed' };
        })
        .finally(() => {
          job = undefined;
        });
    }
    end(202, latest);
  };
}
