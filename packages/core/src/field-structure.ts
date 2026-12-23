import { DECIMAL_MAX_PRECISION, canonicalDecimal, compareDecimals } from './decimal.js';
import type { DecimalFieldOptions, FieldMap } from './index.js';
import { validateField } from './validation.js';

/** What makes a decimal field's own options contradictory. Empty = coherent. */
function decimalProblems(options: DecimalFieldOptions): string[] {
  const { scale, precision = DECIMAL_MAX_PRECISION, min, max, currency, defaultValue } = options;
  if (!Number.isInteger(precision) || precision < 1 || precision > DECIMAL_MAX_PRECISION) {
    return [`"precision" must be an integer from 1 to ${DECIMAL_MAX_PRECISION}`];
  }
  if (!Number.isInteger(scale) || scale < 0 || scale > precision) {
    return [`"scale" must be an integer from 0 to the precision (${precision})`];
  }
  const problems: string[] = [];
  for (const [name, bound] of [
    ['min', min],
    ['max', max]
  ] as const) {
    if (bound !== undefined && canonicalDecimal(bound, scale) === null) {
      problems.push(`"${name}" must be a decimal string with at most ${scale} decimals`);
    }
  }
  if (problems.length > 0) return problems;
  if (min !== undefined && max !== undefined && compareDecimals(min, max) > 0) {
    problems.push(`"min" (${min}) is greater than "max" (${max})`);
  }
  if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) {
    problems.push('"currency" must be a three-letter ISO 4217 code such as "EUR"');
  }
  if (defaultValue !== undefined && problems.length === 0) {
    const field = { kind: 'decimal' as const, options };
    for (const error of validateField(field, defaultValue, 'defaultValue')) {
      problems.push(`has an invalid default: ${error.message}`);
    }
  }
  return problems;
}

/**
 * Definition-time checks of field options that no write could honour (spec 121): contradictory decimal
 * limits, two blocks sharing one `blockType`, and a block field that would overwrite the discriminator.
 * Returns human-readable errors, each starting with the field's path; empty means valid.
 */
export function validateFieldStructure(fields: FieldMap, scope = ''): string[] {
  const errors: string[] = [];
  for (const [name, field] of Object.entries(fields)) {
    const path = `${scope}${name}`;
    switch (field.kind) {
      case 'decimal':
        errors.push(...decimalProblems(field.options).map((problem) => `${path}: ${problem}.`));
        break;
      case 'group':
      case 'array':
        errors.push(...validateFieldStructure(field.options.fields, `${path}.`));
        break;
      case 'blocks': {
        const seen = new Set<string>();
        for (const block of field.options.blocks) {
          if (seen.has(block.slug)) {
            errors.push(`${path}: two blocks use the slug "${block.slug}"; each must be unique.`);
          }
          seen.add(block.slug);
          if (Object.hasOwn(block.fields, 'blockType')) {
            errors.push(
              `${path}[${block.slug}].blockType: "blockType" is the row's discriminator; rename the field.`
            );
          }
          errors.push(...validateFieldStructure(block.fields, `${path}[${block.slug}].`));
        }
        break;
      }
    }
  }
  return errors;
}
