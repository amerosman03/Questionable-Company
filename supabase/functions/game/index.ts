import { handle } from '../_shared/server.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const url = Deno.env.get('SUPABASE_URL')!
const admin = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

// Verify with Supabase Auth on every invocation. Never trust an ID in the body.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  const reply = (body: unknown, status = 200) => Response.json(body, { headers, status })
  const authorization = req.headers.get('Authorization')
  if (req.method !== 'POST' || !authorization?.startsWith('Bearer '))
    return reply({ error: 'Sign in first' }, 401)
  try {
    const auth = await fetch(url + '/auth/v1/user', {
      headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY')!, authorization },
    })
    if (!auth.ok) return reply({ error: 'Sign in again' }, 401)
    const user = await auth.json()
    if (!user.id) return reply({ error: 'Sign in again' }, 401)
    const body = await req.text()
    if (body.length > 4096) return reply({ error: 'Request too large' }, 413)
    const result = await handle(user.id, JSON.parse(body), async (name, args) => {
      const response = await fetch(url + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: {
          apikey: admin,
          authorization: 'Bearer ' + admin,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
      })
      if (!response.ok) {
        console.error(name, response.status)
        throw Error('Database unavailable')
      }
      return response.json()
    })
    return reply(result)
  } catch (err) {
    return reply(
      {
        error: err instanceof Error && err.constructor === Error ? err.message : 'Invalid request',
      },
      400,
    )
  }
})
