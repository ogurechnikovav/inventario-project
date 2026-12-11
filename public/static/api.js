export class ApiErr extends Error {
  constructor(status, code, detail) { super(code); this.status = status; this.code = code; this.detail = detail }
}

async function call(method, url, data) {
  let res
  try {
    res = await fetch(url, { method, headers: data === undefined ? {} : { 'content-type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) })
  } catch { throw new ApiErr(0, 'red') }
  let json = null
  try { json = await res.json() } catch { /* not JSON */ }
  if (!res.ok) throw new ApiErr(res.status, (json && json.error) || 'error_interno', json && json.detail)
  return json
}

export const api = {
  get: url => call('GET', url),
  post: (url, d) => call('POST', url, d ?? {}),
  put: (url, d) => call('PUT', url, d ?? {}),
  del: (url, d) => call('DELETE', url, d ?? {}),
}
