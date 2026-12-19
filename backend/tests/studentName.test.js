import { describe, it, expect } from 'vitest';
import { formatFullName, titleCaseName } from '../src/models/Student.js';

describe('showing student names in title case', () => {
  it('turns a name written in capitals (as class lists are) into title case', () => {
    expect(titleCaseName('DELA CRUZ')).toBe('Dela Cruz');
    expect(titleCaseName('JUAN PAULO')).toBe('Juan Paulo');
    expect(titleCaseName('MA. THERESA')).toBe('Ma. Theresa');
    expect(titleCaseName('ANNE-MARIE')).toBe('Anne-Marie');
    expect(titleCaseName("O'BRIEN")).toBe("O'Brien");
    expect(titleCaseName('PEÑAFLOR')).toBe('Peñaflor');
    expect(titleCaseName('reyes')).toBe('Reyes');
  });

  it('keeps suffixes readable and leaves a name typed with mixed case as it is', () => {
    expect(titleCaseName('JOSE III')).toBe('Jose III');
    expect(titleCaseName('RAMON JR.')).toBe('Ramon Jr.');
    expect(titleCaseName('McArthur')).toBe('McArthur');
    expect(titleCaseName('de la Cruz')).toBe('de la Cruz');
    expect(titleCaseName(null)).toBeNull();
  });

  it('is used for the full name shown everywhere', () => {
    expect(formatFullName({ lastName: 'DELA CRUZ', firstName: 'JUAN PAULO', middleName: 'SANTOS' })).toBe('Dela Cruz, Juan Paulo S.');
    expect(formatFullName({ lastName: 'Bautista', firstName: 'Ana' })).toBe('Bautista, Ana');
  });
});
