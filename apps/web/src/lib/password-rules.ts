import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_NUMBER_PATTERN,
} from '@hallspeak/contract/patterns';

export interface PasswordRule {
  id: 'length' | 'number';
  label: string;
  satisfied: boolean;
}

/**
 * The lines the checklist draws, in the order it draws them. Read from the contract's
 * constants, which the server's own schema reads too, so the checklist cannot promise a
 * password the API will refuse.
 */
export function evaluatePassword(password: string): PasswordRule[] {
  return [
    {
      id: 'length',
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      satisfied: password.length >= PASSWORD_MIN_LENGTH,
    },
    { id: 'number', label: 'One number', satisfied: PASSWORD_NUMBER_PATTERN.test(password) },
  ];
}

export function canFinishSetup(password: string, confirmation: string): boolean {
  return (
    password.length <= PASSWORD_MAX_LENGTH &&
    password === confirmation &&
    evaluatePassword(password).every((rule) => rule.satisfied)
  );
}
