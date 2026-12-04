import AppShell from './AppShell.jsx';
import { useAuth } from '@/app/auth/authContext.js';

/** ContentAuthor area — thin wrapper kept for existing pages; layout lives in AppShell. */
export default function ContentAuthorShell({ children, breadcrumb, searchValue, onSearchChange, searchPlaceholder }) {
  const { hasAnyRole } = useAuth();
  return (
    <AppShell
      roleKey={hasAnyRole(['Admin']) ? 'Admin' : 'ContentAuthor'}
      breadcrumb={breadcrumb}
      searchValue={searchValue}
      onSearchChange={onSearchChange}
      searchPlaceholder={searchPlaceholder}
    >
      {children}
    </AppShell>
  );
}
