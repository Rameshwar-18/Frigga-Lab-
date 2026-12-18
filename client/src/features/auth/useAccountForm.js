import { useState } from 'react'
import { authRequest, errorMessage } from '../../app/api.js'

// # Submit one form at a time and distinguish expired sessions from incorrect input
export function useAccountForm(onUser) {
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState(null)
  const [fields, setFields] = useState({})

  function clearFeedback() {
    setNotice(null)
    setFields({})
  }

  async function submit(path, method, body, successMessage) {
    setPending(true)
    clearFeedback()
    try {
      const user = await authRequest(path, method, body)
      onUser(user)
      if (successMessage) setNotice({ message: successMessage })
      return true
    } catch (error) {
      if (error.code === 'SIGN_IN_REQUIRED') onUser(null)
      else if (error.code === 'EMAIL_TAKEN') setFields({ email: error.message })
      else if (error.code === 'INVALID_PASSWORD') setFields({ currentPassword: error.message })
      else if (error.fields && Object.keys(error.fields).length) setFields(error.fields)
      else setNotice({ error: true, message: errorMessage(error) })
      return false
    } finally {
      setPending(false)
    }
  }

  return { pending, notice, fields, submit, clearFeedback }
}
