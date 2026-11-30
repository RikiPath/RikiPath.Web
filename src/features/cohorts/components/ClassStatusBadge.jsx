import { StatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { resolveContextualClassBadge } from '@/features/scheduling/utils/teachingLifecycleModel.js';

/**
 * Management shows four class states; learner-enrolled shows recruiting/completed
 * and omits the badge while the class is open. Internal/history states stay separate.
 */
export default function ClassStatusBadge({
  lifecycle,
  context = 'management',
  className,
  withDot = true,
}) {
  const display = resolveContextualClassBadge(lifecycle, { context });
  if (!display || !display.label) return null;
  return (
    <StatusBadge
      tone={display.tone}
      label={display.label}
      className={className}
      withDot={withDot}
    />
  );
}
