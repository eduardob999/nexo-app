import type { TextareaHTMLAttributes } from 'react';
import { useField } from './field';

/** A text box saved when he leaves it, following the saved text until he types (see useField). */
export function LeaveBox({ keep, saved, onSave, ...rest }: { keep: string; saved: string; onSave: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'defaultValue' | 'onChange' | 'onBlur'>) {
  const box = useField(keep, saved, onSave);
  return <textarea {...rest} value={box.value} onChange={(e) => box.change(e.target.value)} onBlur={box.blur} />;
}
