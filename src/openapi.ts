import { formats, parameters } from './schema'

export const imageParameters = Object.entries(parameters).map(([name, definition]) => ({
  name,
  in: 'query' as const,
  description: definition.description,
  schema: name === 'format' ? { type: 'string', enum: Object.keys(formats), default: 'og' }
    : name === 'scale' ? { type: 'number', minimum: 0.1, maximum: 3, multipleOf: 0.01, default: 1 }
      : { type: 'string', maxLength: 'maxLength' in definition ? definition.maxLength : undefined },
}))

const identifier = ['owner', 'repo'].map(name => ({
  name, in: 'path', required: true, schema: { type: 'string' },
}))
const image = { description: 'Generated PNG', content: { 'image/png': { schema: { type: 'string', format: 'binary' } } } }
const problem = {
  description: 'Request or rendering error',
  content: { 'application/json': { schema: {
    type: 'object', required: ['error'], properties: { error: { type: 'string' } },
  } } },
}
const metadataFields = ['owner', 'title', 'description', 'url']
const metadata = {
  description: 'Public repository metadata',
  content: { 'application/json': { schema: {
    type: 'object', required: metadataFields,
    properties: Object.fromEntries(metadataFields.map(name => [name, { type: 'string' }])),
  } } },
}
const errors = Object.fromEntries([400, 404, 405, 414, 429, 500, 502, 503, 504].map(code => [code, problem]))
export const openapi = {
  openapi: '3.1.0',
  info: { title: 'Repo OG Generator', version: 'current' },
  servers: [{ url: 'https://og.amansanoj.com' }],
  paths: {
    '/{owner}/{repo}': { get: { summary: 'Render a repository', parameters: [...identifier, ...imageParameters], responses: { 200: image, ...errors } } },
    '/manual': { get: {
      summary: 'Render supplied text',
      parameters: imageParameters.map(field => ({ ...field, required: field.name === 'title' })),
      responses: { 200: image, ...errors },
    } },
    '/api/meta/{owner}/{repo}': { get: { summary: 'Get public metadata', parameters: identifier, responses: { 200: metadata, ...errors } } },
    '/api/config': { get: { summary: 'Get format dimensions and parameters', responses: { 200: {
      description: 'Configuration JSON', content: { 'application/json': { schema: { type: 'object' } } },
    } } } },
  },
}
