// jsonShape.ts
// What a JSON value breaks of a JSON schema, fault by fault with its place, for the words of a schema the capture prompt uses: types, required and unknown fields, fixed values and lists of them, lengths, bounds, patterns asked or forbidden, references; a value nested deeper than the host reads is refused before the reading follows it down (task 13.30).

/** A JSON schema, or a part of one. */
type Shape = Readonly<Record<string, unknown>>;

/** A fault: its kind (a text of the interface by kind), its place (`map.steps[2].label`), the values its text shows; a list of them is joined by the language that shows it. */
export interface ShapeFault {
  readonly kind: string;
  readonly path: string;
  readonly values: Readonly<Record<string, string | number | readonly string[]>>;
}

/** The faults kept: a text that is not an answer at all would list thousands of them. */
const FAULTS_MAX = 200;

/** The objects and lists a value nests one in another at most: the bound of the host when it reads a file. The reading goes down by calls, which a deeper value would exhaust. */
export const JSON_DEPTH_MAX = 256;

/** The parts of a schema followed to find the length a text may have: far more than the prompt nests. */
const PARTS_MAX = 8;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The place of a field of an object, of an element of a list. */
export const fieldPath = (path: string, name: string): string => (path === '' ? name : `${path}.${name}`);
const itemPath = (path: string, index: number): string => `${path}[${String(index)}]`;

interface Walk {
  readonly definitions: Shape;
  readonly add: (kind: string, path: string, values?: ShapeFault['values']) => void;
}

const patterns = new Map<string, RegExp>();

/** A pattern of the schema, read by code points as a JSON schema reads it. */
function matches(pattern: string, text: string): boolean {
  let read = patterns.get(pattern);
  if (read === undefined) {
    read = new RegExp(pattern, 'u');
    patterns.set(pattern, read);
  }
  return read.test(text);
}

/** The length of a text in code points, as a JSON schema counts it, without a copy of the text. */
function codePoints(text: string): number {
  let pairs = 0;
  for (let index = 0; index < text.length - 1; index += 1) {
    const unit = text.charCodeAt(index);
    const next = text.charCodeAt(index + 1);
    if (unit >= 0xd800 && unit <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      pairs += 1;
      index += 1;
    }
  }
  return text.length - pairs;
}

/** The part a reference of the schema names; undefined when the schema has none of that name. */
function referred(walk: Walk, shape: Shape): Shape | undefined {
  const part = typeof shape.$ref === 'string' ? walk.definitions[shape.$ref.replace('#/$defs/', '')] : undefined;
  return isRecord(part) ? part : undefined;
}

/** The shortest length a schema asks of a text, through its reference and its parts; Infinity when it asks none. */
function lengthMax(walk: Walk, shape: Shape, parts = 0): number {
  let max = typeof shape.maxLength === 'number' ? shape.maxLength : Infinity;
  if (parts >= PARTS_MAX) return max;
  const part = referred(walk, shape);
  if (part !== undefined) max = Math.min(max, lengthMax(walk, part, parts + 1));
  if (Array.isArray(shape.allOf)) {
    for (const other of shape.allOf) if (isRecord(other)) max = Math.min(max, lengthMax(walk, other, parts + 1));
  }
  return max;
}

/** The fault of a value that is not of the type asked; null when it is, or when no type is asked. */
function typeFault(value: unknown, type: unknown): string | null {
  switch (type) {
    case 'object': return isRecord(value) ? null : 'not_object';
    case 'array': return Array.isArray(value) ? null : 'not_list';
    case 'string': return typeof value === 'string' ? null : 'not_text';
    case 'number': return typeof value === 'number' && Number.isFinite(value) ? null : 'not_number';
    case 'integer': return Number.isInteger(value) ? null : 'not_integer';
    default: return null;
  }
}

/** A text within its length (`check` refuses a longer one before any pattern reads it). */
function checkText(walk: Walk, text: string, shape: Shape, path: string): void {
  if (typeof shape.minLength === 'number' && codePoints(text) < shape.minLength) walk.add('blank', path);
  // The only pattern the prompt asks of a free text is a character that is not a blank.
  if (typeof shape.pattern === 'string' && !matches(shape.pattern, text)) walk.add(shape.pattern === '\\S' ? 'blank' : 'pattern', path);
  const refused = isRecord(shape.not) ? shape.not.pattern : undefined;
  // Two patterns are forbidden: a sign `<` stuck to what would open a tag, and the characters nobody sees.
  if (typeof refused === 'string' && matches(refused, text)) walk.add(refused.startsWith('<') ? 'markup' : 'characters', path);
}

function checkNumber(walk: Walk, value: number, shape: Shape, path: string): void {
  const under = typeof shape.minimum === 'number' && value < shape.minimum;
  const over = typeof shape.maximum === 'number' && value > shape.maximum;
  if (under || over) walk.add('range', path);
}

function checkList(walk: Walk, list: readonly unknown[], shape: Shape, path: string, depth: number): void {
  if (typeof shape.minItems === 'number' && list.length < shape.minItems) walk.add('too_few', path, { min: shape.minItems });
  if (typeof shape.maxItems === 'number' && list.length > shape.maxItems) walk.add('too_many', path, { max: shape.maxItems, count: list.length });
  const { items } = shape;
  if (isRecord(items)) list.forEach((item, index) => { check(walk, item, items, itemPath(path, index), depth + 1); });
}

function checkObject(walk: Walk, value: Record<string, unknown>, shape: Shape, path: string, depth: number): void {
  if (Array.isArray(shape.required)) {
    for (const name of shape.required) if (typeof name === 'string' && !Object.hasOwn(value, name)) walk.add('missing', fieldPath(path, name));
  }
  const properties = isRecord(shape.properties) ? shape.properties : {};
  const others = shape.additionalProperties;
  for (const [name, field] of Object.entries(value)) {
    const known = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (isRecord(known)) check(walk, field, known, fieldPath(path, name), depth + 1);
    else if (others === false) walk.add('unknown', fieldPath(path, name));
    else if (isRecord(others)) check(walk, field, others, fieldPath(path, name), depth + 1);
  }
}

/** A value against a part of the schema; `depth` counts the objects and lists the value is in. */
function check(walk: Walk, value: unknown, shape: Shape, path: string, depth: number): void {
  if (depth >= JSON_DEPTH_MAX && typeof value === 'object' && value !== null) {
    // Told once, for the whole value: its place would be a text as long as the value is deep.
    walk.add('too_deep', '', { max: JSON_DEPTH_MAX });
    return;
  }
  if (typeof value === 'string') {
    const max = lengthMax(walk, shape);
    // Its length is known before the text is read: a text over its length is told so, and no pattern reads it.
    const length = value.length > max ? codePoints(value) : 0;
    if (length > max) {
      walk.add('too_long', path, { max, length });
      return;
    }
  }
  const part = referred(walk, shape);
  if (part !== undefined) check(walk, value, part, path, depth);
  if (Array.isArray(shape.allOf)) {
    for (const other of shape.allOf) if (isRecord(other)) check(walk, value, other, path, depth);
  }
  if (Object.hasOwn(shape, 'const') && value !== shape.const) {
    walk.add('value', path, { expected: String(shape.const) });
    return;
  }
  if (Array.isArray(shape.enum) && !shape.enum.includes(value)) {
    walk.add('choice', path, { allowed: shape.enum.map(String) });
    return;
  }
  const wrong = typeFault(value, shape.type);
  if (wrong !== null) {
    walk.add(wrong, path);
    return;
  }
  if (typeof value === 'string') checkText(walk, value, shape, path);
  else if (typeof value === 'number') checkNumber(walk, value, shape, path);
  else if (Array.isArray(value)) checkList(walk, value, shape, path, depth);
  else if (isRecord(value)) checkObject(walk, value, shape, path, depth);
}

/** The faults of a value against a schema, in the order of the value, 200 at most; none when the value follows it. */
export function shapeFaults(value: unknown, schema: Shape): ShapeFault[] {
  const faults: ShapeFault[] = [];
  const walk: Walk = {
    definitions: isRecord(schema.$defs) ? schema.$defs : {},
    add: (kind, path, values = {}) => {
      // The same fault read twice, by a reference and by the part beside it, is told once.
      if (faults.length < FAULTS_MAX && !faults.some((fault) => fault.kind === kind && fault.path === path)) faults.push({ kind, path, values });
    },
  };
  check(walk, value, schema, '', 0);
  return faults;
}
