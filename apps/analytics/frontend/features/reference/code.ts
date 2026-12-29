/** A question, as a program sends it. */
export interface Call {
  method: string
  /** With the values that are in its path. */
  url: string
  asked: [name: string, value: string][]
  body?: unknown
  /** The server wants a key. */
  hasKey: boolean
  /** Something comes back. */
  hasAnswer: boolean
}

const KEY: [string, string] = ['X-API-Key', 'YOUR_KEY']
const JSON_BODY: [string, string] = ['Content-Type', 'application/json']

const withQuestion = ({ url, asked }: Call) =>
  asked.length ? `${url}?${new URLSearchParams(asked)}` : url

const headersOf = ({ hasKey, body }: Call) => [
  ...(hasKey ? [KEY] : []),
  ...(body === undefined ? [] : [JSON_BODY]),
]

const inShell = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`

function curl(call: Call): string {
  const { method, url, asked, body } = call
  const isQuestion = method === 'GET'
  return [
    isQuestion
      ? `curl ${asked.length ? '-G ' : ''}${inShell(url)}`
      : `curl -X ${method} ${inShell(withQuestion(call))}`,
    ...headersOf(call).map(([name, value]) => `-H ${inShell(`${name}: ${value}`)}`),
    ...(isQuestion
      ? asked.map(([name, value]) => `--data-urlencode ${inShell(`${name}=${value}`)}`)
      : []),
    ...(body === undefined ? [] : [`-d ${inShell(JSON.stringify(body, null, 2))}`]),
  ].join(' \\\n  ')
}

/** Between the quotes that the text does not have. */
const quoted = (text: string, quote: string) => {
  const other = quote === '"' ? "'" : '"'
  if (text.includes(quote) && !text.includes(other) && !/[\\\n]/.test(text))
    return `${other}${text}${other}`
  const inside = JSON.stringify(text).slice(1, -1)
  return quote === '"' ? `"${inside}"` : `'${inside.replace(/\\"/g, '"').replace(/'/g, "\\'")}'`
}

interface Language {
  quote: string
  tab: string
  /** `true`, `false` and `null`, in its words. */
  words: Record<string, string>
  nameOf: (name: string) => string
}

const PYTHON: Language = {
  quote: '"',
  tab: '    ',
  words: { true: 'True', false: 'False', null: 'None' },
  nameOf: (name) => quoted(name, '"'),
}
const JAVASCRIPT: Language = {
  quote: "'",
  tab: '  ',
  words: {},
  nameOf: (name) => (/^\w+$/.test(name) ? name : quoted(name, "'")),
}

/** A value, as the language writes it. */
function literal(value: unknown, language: Language, depth: number): string {
  const { quote, tab, words, nameOf } = language
  if (typeof value === 'string') return quoted(value, quote)
  if (typeof value !== 'object' || value === null) return words[String(value)] ?? String(value)
  const isList = Array.isArray(value)
  const inside = Object.entries(value).map(
    ([name, one]) =>
      tab.repeat(depth + 1) +
      (isList ? '' : `${nameOf(name)}: `) +
      `${literal(one, language, depth + 1)},\n`
  )
  const [open, close] = isList ? '[]' : '{}'
  return inside.length ? `${open}\n${inside.join('')}${tab.repeat(depth)}${close}` : open + close
}

function python(call: Call): string {
  const { method, url, asked, body, hasAnswer } = call
  const write = (value: unknown) => literal(value, PYTHON, 1)
  const headers = headersOf({ ...call, body: undefined }) // `json` says what the body is
  const lines = [
    write(url),
    ...(asked.length ? [`params=${write(Object.fromEntries(asked))}`] : []),
    ...(headers.length ? [`headers=${write(Object.fromEntries(headers))}`] : []),
    ...(body === undefined ? [] : [`json=${write(body)}`]),
  ]
  const send = `requests.${method.toLowerCase()}`
  return [
    'import requests',
    '',
    lines.length > 1
      ? `answer = ${send}(\n${lines.map((line) => `    ${line},\n`).join('')})`
      : `answer = ${send}(${lines[0]})`,
    `print(answer.${hasAnswer ? 'json()' : 'status_code'})`,
  ].join('\n')
}

function javascript(call: Call): string {
  const { method, url, asked, body, hasAnswer } = call
  const write = (value: unknown, depth = 0) => literal(value, JAVASCRIPT, depth)
  const headers = headersOf(call)
  const options = [
    ...(method === 'GET' ? [] : [`method: ${write(method)}`]),
    ...(headers.length ? [`headers: ${write(Object.fromEntries(headers), 1)}`] : []),
    ...(body === undefined ? [] : [`body: JSON.stringify(${write(body, 1)})`]),
  ]
  const address = asked.length ? `\`${url}?\${asked}\`` : write(url)
  const sent = options.length ? `, {\n${options.map((line) => `  ${line},\n`).join('')}}` : ''
  return [
    ...(asked.length
      ? [`const asked = new URLSearchParams(${write(Object.fromEntries(asked))})`]
      : []),
    `const answer = await fetch(${address}${sent})`,
    `console.log(${hasAnswer ? 'await answer.json()' : 'answer.status'})`,
  ].join('\n')
}

/** The same question, in each language. */
export const LANGUAGES = { curl, Python: python, JavaScript: javascript }
export type LanguageName = keyof typeof LANGUAGES
