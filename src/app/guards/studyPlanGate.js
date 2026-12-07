/**
 * Metadata and pure decision helper for Backend `[RequireSelfStudy]` routes.
 * Only routes whose primary Backend endpoints carry `[RequireSelfStudy]` belong
 * here; free/credit-on-action routes stay directly accessible to Learners.
 */

import { findFeatureForPath } from '@/features/entitlements/featureAccess.js';

const FEATURE_CATALOG = {
  '/lessons': {
    featureLabel: 'Bài học JLPT',
    description: 'Kho bài giảng từ vựng, ngữ pháp, đọc hiểu và nghe hiểu theo cấp độ JLPT.',
  },
  '/lesson-player': {
    featureLabel: 'Trình phát bài học',
    description: 'Nội dung chi tiết từng bài học, flashcard và bài luyện đi kèm.',
  },
  '/riki/listening': {
    featureLabel: 'Luyện nghe hiểu',
    description: 'Các bài nghe JLPT có audio và bài tập kiểm tra kèm theo.',
  },
  '/riki/reading': {
    featureLabel: 'Luyện đọc hiểu',
    description: 'Đoạn văn đọc hiểu JLPT theo cấp độ và câu hỏi luyện tập.',
  },
  '/riki/essay': {
    featureLabel: 'Luyện viết',
    description: 'Soạn bài viết tiếng Nhật, quét chữ viết tay và nhận chấm điểm, sửa lỗi chi tiết bằng AI.',
  },
  '/sentence-studio': {
    featureLabel: 'Luyện viết câu',
    description: 'Viết câu, đoạn văn tiếng Nhật và nhận góp ý ngữ pháp chi tiết bằng AI.',
  },
  '/speech': {
    featureLabel: 'Luyện nói',
    description: 'Ghi âm tiếng Nhật, nhận diện giọng nói tự động và chấm phát âm, ngữ điệu bằng AI.',
  },
  '/riki/speaking': {
    featureLabel: 'Luyện nói',
    description: 'Ghi âm tiếng Nhật, nhận diện giọng nói tự động và chấm phát âm, ngữ điệu bằng AI.',
  },
};

export function normalizeGuardPath(pathname = '/') {
  return String(pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
}

export function studyFeatureInfo(pathname) {
  const path = normalizeGuardPath(pathname);
  return FEATURE_CATALOG[path] || {
    featureLabel: 'Nội dung tự học',
    description: 'Tính năng này thuộc gói tự học JLPT đang hiệu lực trên RikiPath.',
  };
}

/**
 * Computes the guard state without performing an implicit navigation to `/plans`.
 * @returns {'allow' | 'login' | 'loading' | 'error' | 'plan-required' | 'disabled'}
 */
export function evaluateStudyPlanAccess({
  pathname,
  isPreview = false,
  isAuthenticated = false,
  isLearner = false,
  isPending = false,
  isError = false,
  subscriptionData = null,
  feature = 'active',
}) {
  const path = normalizeGuardPath(pathname);
  if (isPreview || path === '/plans') return 'allow';
  if (!isAuthenticated) return 'login';
  if (!isLearner) return 'allow';
  if (isPending) return 'loading';
  if (isError) return 'error';
  const matched = findFeatureForPath(path, subscriptionData?.features);
  if (matched) {
    if (matched.allowed === true) return 'allow';
    if (String(matched.accessMode || '').toUpperCase() === 'DISABLED') return 'disabled';
    return 'plan-required';
  }
  if (!subscriptionData?.[feature]) return 'plan-required';
  return 'allow';
}
