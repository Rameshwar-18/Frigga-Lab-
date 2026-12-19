// # Only check the requested HTTPS origin. Never follow redirects or load
// third-party URLs from a response, even if the host serves a different site.
export async function verifyRelease(input, request = fetch) {
  const url = URL.canParse(input) && new URL(input)
  if (!url || url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw new Error('Usage: npm run verify:live -- https://your-host.example')
  }

  async function read(path, type, status = 200) {
    const response = await request(url.origin + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      cache: 'no-store',
    })
    if (response.status !== status) throw new Error(path + ' returned HTTP ' + response.status)
    if (!type.test(response.headers.get('content-type') || ''))
      throw new Error('Unexpected content type for ' + path)
    return response
  }

  // # A proxy can return a successful HTML fallback for a missing asset or API.
  // Verify the built entry point and both of its referenced bundles.
  const html = await (await read('/dashboard', /^text\/html\b/i)).text()
  if (!html.includes('id="root"')) throw new Error('Missing React root on /dashboard.')
  for (const [pattern, type] of [
    [/src="(\/assets\/[\w.-]+\.js)"/, /^(text|application)\/javascript\b/i],
    [/href="(\/assets\/[\w.-]+\.css)"/, /^text\/css\b/i],
  ]) {
    const path = html.match(pattern)?.[1]
    if (!path) throw new Error('Missing client bundle reference on /dashboard.')
    const bundle = await read(path, type)
    if (!(await bundle.text()).trim()) throw new Error('Empty bundle at ' + path)
  }

  async function api(path, expected) {
    const response = await read('/api/v1/' + path, /^application\/json\b/i, expected)
    const policies = response.headers
      .get('cache-control')
      ?.toLowerCase()
      .split(/\s*,\s*/)
    if (!policies?.includes('no-store')) throw new Error('Missing no-store header for ' + path)
    // # Keep unexpected response bodies out of deployment logs.
    return response.json().catch(() => {
      throw new Error('Invalid JSON for ' + path)
    })
  }
  const health = await api('health', 200)
  if (health.service !== 'pulsewatch-api' || health.status !== 'ok')
    throw new Error('Unexpected PulseWatch health response.')
  const ready = await api('health/ready', 200)
  if (ready.status !== 'ready' || ready.database !== 'connected')
    throw new Error('MongoDB is unavailable.')
  const privatePage = await api('monitors', 401)
  if (privatePage.error?.code !== 'SIGN_IN_REQUIRED')
    throw new Error('Unexpected signed-out response.')
}
