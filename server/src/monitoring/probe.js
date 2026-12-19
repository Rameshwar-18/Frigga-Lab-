import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import { performance } from 'node:perf_hooks'
import ipaddr from 'ipaddr.js'

export const timeoutMs = 5000

// # Permit only globally routed addresses. Reject the entire DNS answer if any
// address is private or special, including IPv4 embedded in IPv6.
export function isPublicAddress(address) {
  if (!isIP(address) || address.includes('%')) return false
  const ip = ipaddr.parse(address)
  if (ip.range() !== 'unicast') return false
  if (ip.kind() === 'ipv4') return address !== '168.63.129.16'
  return ip.match(ipaddr.parse('2000::'), 3)
}

function networkError(code) {
  if (code === 'DNS_BLOCKED') return 'BLOCKED'
  if (['ENOTFOUND', 'EAI_AGAIN', 'ENODATA'].includes(code)) return 'DNS'
  if (['ETIMEDOUT', 'ABORT_ERR'].includes(code)) return 'TIMEOUT'
  if (/TLS|SSL|CERT|ISSUER|SELF_SIGNED|VERIFY/.test(code)) return 'TLS'
  if (/^HPE_/.test(code)) return 'INVALID_RESPONSE'
  if (/^E(CONN|HOST|NET|PIPE|PROTO|ADDRNOTAVAIL)/.test(code)) return 'NETWORK'
  return 'INTERNAL'
}

// # Supply one vetted address to the socket without a second DNS lookup.
// Passing the original URL to https.get preserves the hostname and TLS checks.
function checkedLookup(resolve) {
  return (hostname, _options, done) => {
    resolve(hostname, { all: true }).then((answers) => {
      if (!answers.length) return done(Object.assign(new Error(), { code: 'ENOTFOUND' }))
      if (answers.some(({ address }) => !isPublicAddress(address))) {
        return done(Object.assign(new Error(), { code: 'DNS_BLOCKED' }))
      }
      const { address, family } = answers[0]
      done(null, address, family)
    }, done)
  }
}

// # Only the two exact development health URLs may use loopback HTTP.
function localEndpoint(config, target) {
  if (config.NODE_ENV !== 'development') return false
  const base = `http://127.0.0.1:${config.PORT}/api/v1/health`
  return (
    (target.id === 'local-api' && target.url === base) ||
    (target.id === 'local-database' && target.url === base + '/ready')
  )
}

export function createProbe(config, { resolve = lookup, deadline = timeoutMs } = {}) {
  return async function probe(target) {
    const url = new URL(target.url)
    const local = localEndpoint(config, target)
    const host = url.hostname.replace(/^\[|\]$/g, '')
    // Node skips DNS lookup for literal IPs, so validate them here too.
    if (
      !local &&
      (url.protocol !== 'https:' ||
        url.port ||
        url.username ||
        url.password ||
        (isIP(host) && !isPublicAddress(host)))
    ) {
      return { outcome: 'missed', errorCode: 'BLOCKED' }
    }

    // # One absolute deadline covers DNS, connection, TLS and response headers.
    // No cookies, credentials, redirects or body data are carried between checks.
    const start = performance.now()
    try {
      const httpStatus = await new Promise((accept, reject) => {
        const transport = local ? http : https
        const request = transport.get(
          url,
          {
            agent: false,
            autoSelectFamily: false,
            lookup: checkedLookup(resolve),
            rejectUnauthorized: true,
            maxHeaderSize: 16 * 1024,
            signal: AbortSignal.timeout(deadline),
          },
          (response) => {
            accept(response.statusCode)
            response.destroy()
          },
        )
        // A 101 response uses a separate event. Close the socket immediately
        // so an unexpected protocol switch cannot hold a worker slot open.
        request.once('upgrade', (response, socket) => {
          socket.destroy()
          accept(response.statusCode)
        })
        request.once('error', reject)
      })
      const latencyMs = Math.round(performance.now() - start)
      const success = httpStatus >= 200 && httpStatus < 300
      return {
        outcome: success ? 'success' : 'failure',
        httpStatus,
        latencyMs,
        errorCode: success ? null : 'HTTP',
      }
    } catch (error) {
      const errorCode = networkError(error.code)
      const missed = ['BLOCKED', 'INTERNAL'].includes(errorCode)
      return { outcome: missed ? 'missed' : 'failure', errorCode }
    }
  }
}
