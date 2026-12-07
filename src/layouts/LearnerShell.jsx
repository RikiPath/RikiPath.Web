import { lazy, Suspense } from 'react';
import AppShell from './AppShell.jsx';
import { FloatingLabelScopeProvider } from '@/components/ui';
import { FloatingWidgetProvider } from '@/features/floating-widgets';
import { SmartNotebookProvider } from '@/features/notebook/context/SmartNotebookContext.jsx';
import FloatingNotebookWidget from '@/features/notebook/components/FloatingNotebookWidget.jsx';
import LearnerSelectionCaptureLayer from '@/features/notebook/components/LearnerSelectionCaptureLayer.jsx';

// Learning Moments: one app-level celebration coordinator (lazy: loads only for learner pages).
const LearningMomentsManager = lazy(() => import('@/features/learning-moments/LearningMomentsManager.jsx'));
// Announces the outcome of an AI roadmap generation the learner minimised (idle otherwise).
const LearningPathGenerationWatcher = lazy(() => import('@/features/learning-path/components/LearningPathGenerationWatcher.jsx'));

/** Learner area — mounts Smart Notebook dock on a shared draggable collision-aware dock layer. */
export default function LearnerShell({
  children,
  breadcrumb,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  forceSidebarCollapsed = false,
  lockDesktopScroll = false,
  hideFloatingNotebook = false,
}) {
  return (
    <SmartNotebookProvider roleKey="Learner">
      <FloatingWidgetProvider>
        <FloatingLabelScopeProvider enabled>
          <AppShell
            roleKey="Learner"
            breadcrumb={breadcrumb}
            searchValue={searchValue}
            onSearchChange={onSearchChange}
            searchPlaceholder={searchPlaceholder}
            forceSidebarCollapsed={forceSidebarCollapsed}
            lockDesktopScroll={lockDesktopScroll}
          >
            {children}
          </AppShell>
          <LearnerSelectionCaptureLayer />
          <FloatingNotebookWidget hideLauncher={hideFloatingNotebook} />
        </FloatingLabelScopeProvider>
        <Suspense fallback={null}>
          <LearningMomentsManager />
          <LearningPathGenerationWatcher />
        </Suspense>
      </FloatingWidgetProvider>
    </SmartNotebookProvider>
  );
}
