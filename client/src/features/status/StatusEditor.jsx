import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Copy, ExternalLink, Eye, Globe2 } from 'lucide-react'
import { apiRequest, errorMessage } from '../../app/api.js'
import { StatusReport } from './PublicPage.jsx'
import './editor.css'

export function StatusEditor({ onUser }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    apiRequest('status-page', { signal: controller.signal })
      .then(setData)
      .catch((err) => {
        if (controller.signal.aborted) return
        if (err.code === 'SIGN_IN_REQUIRED') onUser(null)
        else setError(errorMessage(err))
      })
    return () => controller.abort()
  }, [onUser])
  return (
    <main className="monitors page-editor">
      <title>Status page · PulseWatch</title>
      {data ? (
        <Editor initial={data.page} monitors={data.monitors} onUser={onUser} />
      ) : error ? (
        <div role="alert">
          {error}
          <button onClick={() => window.location.reload()}>Reload</button>
        </div>
      ) : (
        <p role="status">Loading page settings…</p>
      )}
    </main>
  )
}

// # The share link always reflects the saved page, never partially edited settings.
function Editor({ initial, monitors, onUser }) {
  const [saved, setSaved] = useState(initial)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [components, setComponents] = useState(initial?.components ?? [])
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  const live = saved?.published
  const url = live ? window.location.origin + '/status/' + saved.slug : null
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link copied.')
    } catch {
      setNotice('Select the public address above and copy it manually.')
    }
  }
  function toggle(id, checked) {
    // # Opt in explicitly. Private monitor names are never copied into public labels.
    setComponents((rows) =>
      checked
        ? [...rows, { monitorId: id, publicLabel: '' }]
        : rows.filter((c) => c.monitorId !== id),
    )
  }
  async function submit(action) {
    setBusy(true)
    setProblem('')
    setNotice('')
    const body = { title, slug, components, published: action === 'publish' }
    try {
      if (action === 'preview') {
        setPreview(await apiRequest('status-page/preview', { method: 'POST', body }))
        window.scrollTo(0, 0)
        return
      }
      const hide = action === 'hide'
      const { page } = await apiRequest('status-page', {
        method: hide ? 'PATCH' : 'PUT',
        revision: saved?.revision ?? 0,
        body: hide ? { published: false } : body,
      })
      setSaved(page)
      if (!hide) {
        setComponents(page.components)
        setTitle(page.title)
        setSlug(page.slug)
      }
      setNotice(
        hide
          ? 'Page unpublished. Your edits remain in this form.'
          : page.published
            ? 'Your status page is live.'
            : 'Draft saved. Only you can see it.',
      )
    } catch (err) {
      if (err.code === 'SIGN_IN_REQUIRED') onUser(null)
      else
        setProblem(
          err.code === 'INVALID_INPUT'
            ? 'Check the title, address and public labels. Use plain text without URLs or email addresses.'
            : errorMessage(err),
        )
    } finally {
      setBusy(false)
    }
  }

  if (preview)
    return (
      <>
        <button className="preview-back" onClick={() => setPreview(null)}>
          <ArrowLeft size={17} />
          Back to editor
        </button>
        <p className="preview-caption">
          Private preview · This snapshot includes only the selected services.
        </p>
        <StatusReport report={preview} />
      </>
    )
  return (
    <>
      <div className="monitor-heading">
        <div>
          <h1>Status page</h1>
          <p>Choose what visitors can see without signing in.</p>
        </div>
        <span className={'publish-badge ' + (live ? 'live' : '')}>
          <Globe2 size={15} />
          {live ? 'Published' : 'Private draft'}
        </span>
      </div>
      {live && (
        <section className="monitor-panel share-link" aria-label="Published page">
          <a href={url} target="_blank" rel="noreferrer">
            {url}
            <ExternalLink size={16} />
          </a>
          <button onClick={copy}>
            <Copy size={16} />
            Copy link
          </button>
          <button disabled={busy} onClick={() => submit('hide')}>
            Unpublish
          </button>
        </section>
      )}
      <div aria-live="polite">{notice && <p className="editor-notice">{notice}</p>}</div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit(event.nativeEvent.submitter?.value || 'preview')
        }}
      >
        <fieldset disabled={busy}>
          <section className="monitor-panel page-identity">
            <h2>Page details</h2>
            <div>
              <label>
                Page title
                <input
                  required
                  maxLength={60}
                  value={title}
                  placeholder="Acme service status"
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label>
                Public address
                <span className="slug-input">
                  <span>/status/</span>
                  <input
                    required
                    aria-label="Public address"
                    minLength={3}
                    maxLength={48}
                    pattern="[a-z0-9]+(-[a-z0-9]+)*"
                    title="Use 3–48 lowercase letters, digits and single hyphens."
                    placeholder="acme"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                  />
                </span>
              </label>
            </div>
            <p>
              Use 3–48 lowercase letters, numbers and single hyphens for the address.{' '}
              {live &&
                slug !== saved.slug &&
                'Publishing a new address will replace your current link.'}
            </p>
          </section>
          <section className="monitor-panel">
            <div className="panel-heading">
              <div>
                <h2>Public services</h2>
                <p>
                  Give each selected monitor a public label. Anyone with the link can see its
                  status, check success and recent incidents.
                </p>
              </div>
            </div>
            {!monitors.length && (
              <p className="list-message">
                <Link to="/monitors">Add a monitor</Link> to publish a status page.
              </p>
            )}
            {monitors.map((m) => {
              const selection = components.find((c) => c.monitorId === m.id)
              return (
                <div className="page-choice" key={m.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!selection}
                      onChange={(e) => toggle(m.id, e.target.checked)}
                    />
                    <span>
                      {m.name}
                      <small>Private monitor name</small>
                    </span>
                  </label>
                  {selection && (
                    <label>
                      Public label
                      <input
                        required
                        maxLength={60}
                        aria-label={'Public label for ' + m.name}
                        placeholder="Payments"
                        value={selection.publicLabel}
                        onChange={(e) =>
                          setComponents((rows) =>
                            rows.map((c) =>
                              c === selection ? { ...c, publicLabel: e.target.value } : c,
                            ),
                          )
                        }
                      />
                    </label>
                  )}
                </div>
              )
            })}
          </section>
          {problem && (
            <p role="alert">
              {problem}{' '}
              <button type="button" onClick={() => window.location.reload()}>
                Reload settings
              </button>
            </p>
          )}
          <div className="page-actions">
            <button type="submit" value="preview" disabled={!components.length}>
              <Eye size={16} />
              Preview
            </button>
            {!live && (
              <button type="submit" value="draft">
                Save draft
              </button>
            )}
            <button className="primary" type="submit" value="publish" disabled={!components.length}>
              {live ? 'Publish changes' : 'Publish page'}
            </button>
          </div>
        </fieldset>
      </form>
    </>
  )
}
