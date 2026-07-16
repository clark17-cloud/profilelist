import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const publicDir = join(root, 'public')
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' }

function send(response, status, body, type = 'text/plain') {
  response.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` })
  response.end(body)
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {})
      } catch (error) {
        reject(error)
      }
    })
    request.on('error', reject)
  })
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`)

  if (url.pathname === '/api/people') {
    if (request.method === 'POST') {
      try {
        const body = await readJsonBody(request)
        const people = JSON.parse(await readFile(join(root, 'data', 'people.json'), 'utf8'))

        if (body.bulk && Array.isArray(body.bulk)) {
          const importedPeople = body.bulk.map((person, index) => ({
            id: people.length + index + 1,
            name: person.name || '',
            email: person.email || '',
            number: person.number || '',
            address: person.address || '',
            photo: person.photo || '/images/placeholder.svg',
          }))
          const updatedPeople = [...people, ...importedPeople]
          await writeFile(join(root, 'data', 'people.json'), JSON.stringify(updatedPeople, null, 2))
          return send(response, 201, JSON.stringify({ people: updatedPeople }), 'application/json')
        }

        const newPerson = {
          id: people.length ? Math.max(...people.map((person) => person.id)) + 1 : 1,
          name: body.name || '',
          email: body.email || '',
          number: body.number || '',
          address: body.address || '',
          photo: body.photo || '/images/placeholder.svg',
        }
        people.push(newPerson)
        await writeFile(join(root, 'data', 'people.json'), JSON.stringify(people, null, 2))
        return send(response, 201, JSON.stringify(newPerson), 'application/json')
      } catch {
        return send(response, 400, 'Invalid request body')
      }
    }

    const people = JSON.parse(await readFile(join(root, 'data', 'people.json'), 'utf8'))
    const search = url.searchParams.get('search')?.trim().toLowerCase() || ''
    const matches = people.filter((person) => person.name.toLowerCase().includes(search))
    return send(response, 200, JSON.stringify(matches), 'application/json')
  }

  if (url.pathname.startsWith('/api/people/')) {
    const personId = Number(url.pathname.split('/').pop())
    if (request.method === 'PUT') {
      try {
        const body = await readJsonBody(request)
        const people = JSON.parse(await readFile(join(root, 'data', 'people.json'), 'utf8'))
        const index = people.findIndex((person) => person.id === personId)
        if (index === -1) return send(response, 404, 'Person not found')

        const updatedPerson = {
          ...people[index],
          ...body,
          id: personId,
        }
        people[index] = updatedPerson
        await writeFile(join(root, 'data', 'people.json'), JSON.stringify(people, null, 2))
        return send(response, 200, JSON.stringify(updatedPerson), 'application/json')
      } catch (error) {
        return send(response, 400, 'Invalid request body')
      }
    }
  }

  const requested = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  const filePath = normalize(join(publicDir, requested))
  if (!filePath.startsWith(publicDir)) return send(response, 403, 'Forbidden')

  try {
    const file = await readFile(filePath)
    send(response, 200, file, types[extname(filePath)] || 'application/octet-stream')
  } catch {
    send(response, 404, 'Page not found')
  }
})
const port = process.env.PORT || 3001
server.listen(port, () => console.log(`People Directory running at http://localhost:${port}`))
