import type { NoteOf } from '@stratif-io/design-system'
import type { ApiRoute, Reference, Schema } from '@/types'

/** What the server says of its own addresses, read for the page. */
export interface Address {
  method: string
  path: string
  route: ApiRoute
}

/** All of them, in the order of the sections. */
export function addressesOf({ tags, paths }: Reference): Address[] {
  const all = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, route]) => ({
      method: method.toUpperCase(),
      path,
      route,
    }))
  )
  return tags.flatMap(({ name }) => all.filter(({ route }) => route.tags[0] === name))
}

/** Said by the sentence or by the setup of the page, for every question that takes them. */
export const COMMON = ['connection_id', 'start_date', 'end_date', 'filters', 'people']

export const takes = ({ route }: Address, name: string) =>
  route.parameters?.some((parameter) => parameter.name === name) ?? false

/** What a schema is about, when it names another one or can also be nothing. */
function inside(schema: Schema | undefined, reference: Reference): Schema | undefined {
  if (schema?.$ref) return reference.components.schemas[schema.$ref.split('/').at(-1)!]
  const something = schema?.anyOf?.find(({ type }) => type !== 'null')
  return something ? inside(something, reference) : schema
}

/** What each field of a value is, by the way to it. */
export const notesOf =
  (schema: Schema | undefined, reference: Reference): NoteOf =>
  (path) =>
    path.reduce<Schema | undefined>((at, step) => {
      const here = inside(at, reference)
      return step === '[]' ? here?.items : here?.properties?.[step]
    }, schema)?.description

/** The fields that a value can have at its top, and what they are. */
export const fieldsOf = (schema: Schema | undefined, reference: Reference) =>
  Object.entries(inside(schema, reference)?.properties ?? {}).map(([name, { description }]) => ({
    name,
    note: description,
  }))

/** How far a number can go: "1 to 200". */
export function limitsOf(schema: Schema): string | undefined {
  const number = [schema, ...(schema.anyOf ?? [])].find(({ maximum }) => maximum !== undefined)
  return number && `${number.minimum ?? 0} to ${number.maximum}`
}

const EXAMPLES: Record<string, unknown> = { string: '…', integer: 0, number: 0, boolean: true }

/** A value that goes with a schema: the one it gives, or one made from its fields. */
export function exampleOf(schema: Schema | undefined, reference: Reference): unknown {
  if (schema && 'default' in schema) return schema.default
  const here = inside(schema, reference)
  if (!here) return null
  const given = here.examples?.[0]
  if (here.properties) {
    const fields = Object.entries(here.properties)
    // The server gives its examples in alphabetical order.
    const said = fields.filter(([name]) => !given || name in (given as object))
    return Object.fromEntries(
      said.map(([name, one]) => [
        name,
        given ? (given as Record<string, unknown>)[name] : exampleOf(one, reference),
      ])
    )
  }
  if (given !== undefined) return given
  if (here.items) return [exampleOf(here.items, reference)]
  return here.enum?.[0] ?? EXAMPLES[here.type ?? ''] ?? {}
}

/** What an address answers when it works. Nothing at all when it only says that it is done. */
export const answerOf = ({ route }: Address): Schema | undefined =>
  Object.entries(route.responses).find(([status]) => status < '300')?.[1].content?.[
    'application/json'
  ].schema

export const bodyOf = ({ route }: Address): Schema | undefined =>
  route.requestBody?.content?.['application/json'].schema
