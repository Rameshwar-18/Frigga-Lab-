import { verifyRelease } from './verify-release.js'

// # Check a deployed origin without reading .env or creating a real account.
try {
  await verifyRelease(process.argv[2])
  console.log('Web client, API, database readiness and signed-out access passed.')
  console.log('Verify the worker separately by observing two scheduled checks.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
