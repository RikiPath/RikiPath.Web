import { Navigate, useSearchParams } from 'react-router-dom';

export default function CmsLessonDetail() {
  const [params] = useSearchParams();
  const editId = params.get('editId') || params.get('id');
  const target = editId ? `/lesson-cms?editId=${encodeURIComponent(editId)}` : '/lesson-cms';
  return <Navigate to={target} replace />;
}
