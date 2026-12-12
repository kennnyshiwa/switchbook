import { z } from 'zod'

// Zod 4 changed its default issue messages. API clients and forms see these
// messages, so keep the zod 3 wording for any issue without its own message.
const joinValues = (values: readonly unknown[], separator = ' | ') =>
  values.map(value => (typeof value === 'string' ? `'${value}'` : String(value))).join(separator)

function parsedType(input: unknown): string {
  switch (typeof input) {
    case 'number':
      return Number.isNaN(input) ? 'nan' : 'number'
    case 'object':
      if (input === null) return 'null'
      if (Array.isArray(input)) return 'array'
      if (input instanceof Date) return 'date'
      if (input instanceof Map) return 'map'
      if (input instanceof Set) return 'set'
      if (typeof (input as { then?: unknown }).then === 'function' && typeof (input as { catch?: unknown }).catch === 'function') return 'promise'
      return 'object'
    default:
      return typeof input
  }
}

function sizeMessage(issue: { origin?: string; inclusive?: boolean; exact?: boolean }, value: number | bigint, big: boolean) {
  const origin = issue.origin === 'int' ? 'number' : issue.origin
  if (origin === 'array') return `Array must contain ${issue.exact ? 'exactly' : big ? (issue.inclusive ? 'at most' : 'less than') : (issue.inclusive ? 'at least' : 'more than')} ${value} element(s)`
  if (origin === 'string') return `String must contain ${issue.exact ? 'exactly' : big ? (issue.inclusive ? 'at most' : 'under') : (issue.inclusive ? 'at least' : 'over')} ${value} character(s)`
  if (origin === 'number' || (origin === 'bigint' && !big)) return big
    ? `Number must be ${issue.exact ? 'exactly' : issue.inclusive ? 'less than or equal to' : 'less than'} ${value}`
    : `Number must be ${issue.exact ? 'exactly equal to ' : issue.inclusive ? 'greater than or equal to ' : 'greater than '}${value}`
  if (origin === 'bigint') return `BigInt must be ${issue.exact ? 'exactly' : issue.inclusive ? 'less than or equal to' : 'less than'} ${value}`
  if (origin === 'date') return big
    ? `Date must be ${issue.exact ? 'exactly' : issue.inclusive ? 'smaller than or equal to' : 'smaller than'} ${new Date(Number(value))}`
    : `Date must be ${issue.exact ? 'exactly equal to ' : issue.inclusive ? 'greater than or equal to ' : 'greater than '}${new Date(Number(value))}`
  return 'Invalid input'
}

export const zod3Message: z.core.$ZodErrorMap = issue => {
  switch (issue.code) {
    case 'invalid_type': {
      if (issue.input === undefined) return 'Required'
      if (issue.expected === 'int') return `Expected integer, received ${typeof issue.input === 'number' ? 'float' : parsedType(issue.input)}`
      if (issue.expected === 'number' && typeof issue.input === 'number' && !Number.isNaN(issue.input)) return 'Number must be finite'
      const expected = issue.expected === 'record' ? 'object' : issue.expected === 'tuple' ? 'array' : issue.expected
      return `Expected ${expected}, received ${parsedType(issue.input)}`
    }
    case 'invalid_value': {
      const type = (issue.inst?._zod.def as { type?: string } | undefined)?.type
      if (type === 'enum') {
        if (issue.input === undefined) return 'Required'
        return typeof issue.input === 'string'
          ? `Invalid enum value. Expected ${joinValues(issue.values)}, received '${issue.input}'`
          : `Expected ${joinValues(issue.values)}, received ${parsedType(issue.input)}`
      }
      if (type === 'literal' && issue.values.length === 1) return `Invalid literal value, expected ${JSON.stringify(issue.values[0])}`
      return 'Invalid input'
    }
    case 'unrecognized_keys':
      return `Unrecognized key(s) in object: ${joinValues(issue.keys, ', ')}`
    case 'invalid_union':
      if (issue.errors.length === 0 && Array.isArray(issue.options)) return `Invalid discriminator value. Expected ${joinValues(issue.options)}`
      return 'Invalid input'
    case 'invalid_format':
      if (issue.format === 'regex') return 'Invalid'
      if (issue.format === 'starts_with') return `Invalid input: must start with "${(issue as { prefix?: string }).prefix}"`
      if (issue.format === 'ends_with') return `Invalid input: must end with "${(issue as { suffix?: string }).suffix}"`
      if (issue.format === 'includes') return `Invalid input: must include "${(issue as { includes?: string }).includes}"`
      return `Invalid ${issue.format}`
    case 'too_small':
      return sizeMessage(issue, issue.minimum, false)
    case 'too_big':
      return sizeMessage(issue, issue.maximum, true)
    case 'not_multiple_of':
      return `Number must be a multiple of ${issue.divisor}`
    case 'custom':
      return 'Invalid input'
    default:
      return undefined
  }
}

z.config({ customError: zod3Message })

// Zod 3 checks, kept so the accepted values and stored strings do not change.
// Zod 4's url() trims its output, its cuid() pattern is stricter and its
// datetime() rejects times without seconds.
export const ZOD3_CUID = /^c[^\s-]{8,}$/i
// UTC only, seconds optional, any fraction.
export const ZOD3_DATETIME = /^((\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\d|3[01])|(0[469]|11)-(0[1-9]|[12]\d|30)|(02)-(0[1-9]|1\d|2[0-8])))T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?Z$/
export function isParsableUrl(value: string) {
  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

export { z }
