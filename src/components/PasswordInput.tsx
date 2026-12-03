import { useState, type InputHTMLAttributes } from 'react';
import { IconEye, IconEyeOff } from './Icons';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export function PasswordInput({ className = '', ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-wrap">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={className ? `field-input password-input ${className}` : 'field-input password-input'}
      />
      <button
        type="button"
        className="password-toggle-btn"
        aria-pressed={visible}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible((prev) => !prev)}
      >
        {visible ? <IconEyeOff width="18" height="18" /> : <IconEye width="18" height="18" />}
      </button>
    </div>
  );
}
