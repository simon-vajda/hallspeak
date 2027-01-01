import { Link } from '@tanstack/react-router';
import { INLINE_ACTION } from '@/components/admin/inline-action';

export function AiSettingsLink() {
  return (
    <Link to="/admin/ai-settings" className={INLINE_ACTION}>
      Open AI settings
    </Link>
  );
}
