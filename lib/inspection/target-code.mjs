const arithmetic = { '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '%': 'MOD' };
const comparisons = new Set(['<', '>', '<=', '>=', '==', '!=']);
const logical = { '&&': 'AND', '||': 'OR' };

export function generateTargetCode(instructions, language) {
  const lines = ['; Register-Based Target Code', '; Language: ' + language.toUpperCase(), '', 'PROGRAM_START', ''];
  const strings = new Set();
  let registerCount = 0;

  function isString(value) {
    return value.startsWith('"') || strings.has(value);
  }

  function emitBinary({ target, left, operator, right }) {
    const register = 'R' + ++registerCount;
    if (operator === '+' && (isString(left) || isString(right))) {
      lines.push('CONCAT ' + [register, left, right].join(', '));
      strings.add(target);
    } else if (arithmetic[operator]) {
      lines.push('LOAD ' + register + ', ' + left);
      lines.push(arithmetic[operator] + ' ' + register + ', ' + right);
    } else if (comparisons.has(operator)) {
      lines.push('COMPARE ' + [register, left, operator, right].join(', '));
    } else if (logical[operator]) {
      lines.push(logical[operator] + ' ' + [register, left, right].join(', '));
    } else {
      throw new Error('Unsupported operator: ' + operator);
    }
    lines.push('STORE ' + target + ', ' + register);
  }

  for (const instruction of instructions) {
    switch (instruction.kind) {
      case 'copy': {
        const register = 'R' + ++registerCount;
        lines.push('LOAD ' + register + ', ' + instruction.value);
        lines.push('STORE ' + instruction.target + ', ' + register);
        if (isString(instruction.value)) strings.add(instruction.target);
        break;
      }
      case 'binary':
        emitBinary(instruction);
        break;
      case 'input':
        lines.push('INPUT ' + instruction.name);
        break;
      case 'output':
        lines.push(('OUTPUT ' + instruction.values.join(', ')).trimEnd());
        break;
      case 'label':
        lines.push('LABEL ' + instruction.name);
        break;
      case 'jump':
        lines.push('JUMP ' + instruction.target);
        break;
      case 'jumpIfFalse':
        lines.push('JUMP_IF_FALSE ' + instruction.condition + ', ' + instruction.target);
        break;
    }
    lines.push('');
  }

  lines.push('PROGRAM_END');
  return lines.join('\n');
}
