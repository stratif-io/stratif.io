import { describe, expect, it } from 'vitest'
import { LANGUAGES, type Call } from '../code'

const QUESTION: Call = {
  method: 'GET',
  url: 'http://shop.example/api/analyses/sources',
  asked: [
    ['by', 'country'],
    ['event', "Buyer's cart"],
    ['filters', '{"country":"US"}'],
  ],
  hasKey: false,
  hasAnswer: true,
}
const ORDER: Call = {
  method: 'POST',
  url: 'http://shop.example/api/connections/',
  asked: [],
  body: { name: 'Shop', secure: true, port: null },
  hasKey: true,
  hasAnswer: true,
}

describe('a question to copy', () => {
  it('is written for a shell', () => {
    expect(LANGUAGES.curl(QUESTION)).toBe(
      [
        "curl -G 'http://shop.example/api/analyses/sources' \\",
        "  --data-urlencode 'by=country' \\",
        "  --data-urlencode 'event=Buyer'\\''s cart' \\",
        `  --data-urlencode 'filters={"country":"US"}'`,
      ].join('\n')
    )
  })

  it('is written for Python', () => {
    expect(LANGUAGES.Python(QUESTION)).toBe(
      [
        'import requests',
        '',
        'answer = requests.get(',
        '    "http://shop.example/api/analyses/sources",',
        '    params={',
        '        "by": "country",',
        `        "event": "Buyer's cart",`,
        `        "filters": '{"country":"US"}',`,
        '    },',
        ')',
        'print(answer.json())',
      ].join('\n')
    )
  })

  it('is written for JavaScript', () => {
    expect(LANGUAGES.JavaScript(QUESTION)).toBe(
      [
        'const asked = new URLSearchParams({',
        "  by: 'country',",
        `  event: "Buyer's cart",`,
        `  filters: '{"country":"US"}',`,
        '})',
        'const answer = await fetch(`http://shop.example/api/analyses/sources?${asked}`)',
        'console.log(await answer.json())',
      ].join('\n')
    )
  })

  it('can have both quotes in a value', () => {
    const call: Call = { ...QUESTION, asked: [['event', `The "Buyer's" cart`]] }
    expect(LANGUAGES.Python(call)).toContain(`"event": "The \\"Buyer's\\" cart"`)
    expect(LANGUAGES.JavaScript(call)).toContain(`event: 'The "Buyer\\'s" cart'`)
  })
})

describe('something to send', () => {
  it('has its key and its body, for a shell', () => {
    expect(LANGUAGES.curl(ORDER)).toBe(
      [
        "curl -X POST 'http://shop.example/api/connections/' \\",
        "  -H 'X-API-Key: YOUR_KEY' \\",
        "  -H 'Content-Type: application/json' \\",
        "  -d '{",
        '  "name": "Shop",',
        '  "secure": true,',
        '  "port": null',
        "}'",
      ].join('\n')
    )
  })

  it('has the words of Python', () => {
    expect(LANGUAGES.Python(ORDER)).toContain(
      ['    json={', '        "name": "Shop",', '        "secure": True,'].join('\n')
    )
    expect(LANGUAGES.Python(ORDER)).toContain('        "port": None,\n    },\n)')
  })

  it('has its options in JavaScript', () => {
    expect(LANGUAGES.JavaScript(ORDER)).toBe(
      [
        "const answer = await fetch('http://shop.example/api/connections/', {",
        "  method: 'POST',",
        '  headers: {',
        "    'X-API-Key': 'YOUR_KEY',",
        "    'Content-Type': 'application/json',",
        '  },',
        '  body: JSON.stringify({',
        "    name: 'Shop',",
        '    secure: true,',
        '    port: null,',
        '  }),',
        '})',
        'console.log(await answer.json())',
      ].join('\n')
    )
  })

  it('reads the status when nothing comes back', () => {
    const removed: Call = {
      ...ORDER,
      method: 'DELETE',
      body: undefined,
      hasKey: false,
      hasAnswer: false,
    }
    expect(LANGUAGES.Python(removed)).toBe(
      'import requests\n\nanswer = requests.delete("http://shop.example/api/connections/")\nprint(answer.status_code)'
    )
  })
})
